import { BadGatewayException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { MANAGE_ROLES, WRITE_ROLES, type TenantScope } from '../../common/context/tenant-context.js';
import type { Call } from '../../generated/prisma/client.js';
import { ChannelsService } from '../channels/channels.service.js';
import type { CallEvent } from '../channels/adapters/whatsapp-llamadas.js';
import { IdentityService } from '../identity/identity.service.js';
import { sourceOfInbound } from '../identity/person-source.js';
import { InboxService } from '../inbox/inbox.service.js';
import { UsersService } from '../users/users.service.js';
import { destinatarios } from './calls.destinatarios.js';
import { desenlaceDeTerminate, esFinal, estadosPrevios, type EstadoLlamada } from './calls.estados.js';
import { CALLS_QUEUE, ESPERA_DE_AUDIO_MS, ESPERA_DE_LLAMADA_MS, RECIERRE_TRAS_FALLO_MIN_MS, type CallJob } from './calls.types.js';

type Conecta = Extract<CallEvent, { tipo: 'connect' }>;
type Termina = Extract<CallEvent, { tipo: 'terminate' }>;

/** Un aviso que llega con más de este tiempo ya no se puede contestar: se guarda como no atendida sin hacer sonar a nadie. */
const AVISO_VIEJO_MS = 90_000;

const sinOferta = (c: Call) => {
  const { sdpOffer: _oferta, ...publica } = c;
  return publica;
};

/**
 * Llamadas de WhatsApp que entran (plan llamadas-fase-1-entrantes). Lleva el estado de cada llamada, reparte el aviso y habla con Meta
 * por el canal. El audio NO pasa por aquí: va directo entre el navegador de quien contesta y Meta.
 */
@Injectable()
export class CallsService {
  private readonly logger = new Logger(CallsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly identity: IdentityService,
    private readonly users: UsersService,
    private readonly channels: ChannelsService,
    private readonly realtime: RealtimeService,
    @InjectQueue(CALLS_QUEUE) private readonly queue: Queue<CallJob>,
  ) {}

  /** Meta avisa de una llamada que entra. Devuelve `null` si el aviso ya estaba registrado (Meta repite avisos). */
  async registrarEntrante(ev: Conecta, opciones: { reintento?: boolean } = {}): Promise<Call | null> {
    const externalId = ev.callId;
    const existente = await this.prisma.call.findUnique({ where: { accountId_externalId: { accountId: ev.accountId, externalId } } });
    if (existente) {
      // Un aviso repetido de Meta se ignora. Pero si es el REINTENTO de un trabajo que falló después de crear la llamada, falta lo último
      // (avisar y programar el cierre): se completa, y solo mientras la llamada siga sonando.
      if (!opciones.reintento || existente.status !== 'RINGING') return null;
      await this.avisarYProgramar(existente, ev);
      return existente;
    }

    const { personId, created } = await this.identity.resolvePerson(ev.accountId, ev.from.identifiers, { name: ev.from.name, source: sourceOfInbound(ev.from.identifiers) });
    if (ev.from.username) {
      // Solo se muestra: si no se pudo anotar, la llamada entra igual.
      await this.identity.recordUsername(ev.accountId, personId, ev.from.username).catch(() => undefined);
    }
    const fila = await this.inbox.registrarLlamada(ev.accountId, { channelId: ev.channelId, personId, callId: ev.callId, timestamp: ev.timestamp, isNewContact: created });

    const viejo = Date.now() - new Date(ev.timestamp).getTime() > AVISO_VIEJO_MS;
    let call: Call;
    try {
      call = await this.prisma.call.create({
        data: {
          accountId: ev.accountId,
          channelId: ev.channelId,
          conversationId: fila.conversationId,
          personId,
          externalId,
          status: viejo ? 'MISSED' : 'RINGING',
          sdpOffer: viejo ? null : ev.sdpOffer,
          messageId: fila.messageId,
          startedAt: new Date(ev.timestamp),
          ...(viejo ? { endedAt: new Date(), endReason: 'El aviso llegó demasiado tarde para contestarla' } : {}),
        },
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return null; // otro trabajo la registró a la vez
      throw e;
    }

    if (viejo) {
      await this.inbox.actualizarFilaLlamada(ev.accountId, fila.messageId, { estado: 'MISSED' });
      return call;
    }

    await this.avisarYProgramar(call, ev);
    return call;
  }

  /** Hace sonar la llamada a quien corresponde y programa su cierre si nadie la toma. Se puede repetir sin daño (el cierre tiene id fijo). */
  private async avisarYProgramar(call: Call, ev: Conecta): Promise<void> {
    // Primero el cierre: si avisar falla en todos los intentos, la llamada igual se cierra sola (el id fijo lo hace repetible).
    await this.queue.add('vence', { vence: { accountId: ev.accountId, callId: call.id, fase: 'sonando' } }, { delay: Math.max(RECIERRE_TRAS_FALLO_MIN_MS, ESPERA_DE_LLAMADA_MS - (Date.now() - call.startedAt.getTime())), jobId: `vence_${call.id}`, removeOnComplete: true, removeOnFail: 100 });
    const asignada = await this.inbox.asignadaDe(ev.accountId, call.conversationId);
    const miembros = await this.users.miembrosActivos(ev.accountId);
    // Conectado EN ESTA cuenta: una pestaña abierta en otra cuenta no cuenta (el aviso no le llegaría).
    const conEstado = await Promise.all(miembros.map(async (m) => ({ userId: m.userId, rol: m.role, conectado: await this.realtime.estaConectado(m.userId, ev.accountId) })));
    const { aviso } = destinatarios({ asignadaId: asignada, miembros: conEstado });
    const nombre = ev.from.name ?? ev.from.identifiers.find((i) => i.type === 'PHONE')?.value ?? 'WhatsApp';
    for (const userId of aviso) {
      await this.realtime.toUserEnCuenta(userId, ev.accountId, 'call.incoming', { callId: call.id, conversationId: call.conversationId, personId: call.personId, nombre, desde: ev.timestamp });
    }
  }

  /** Programa un cierre por tiempo. Si no se puede programar, solo se anota: no debe tumbar la acción de la persona. */
  private async programarCierre(call: Call, fase: 'sonando' | 'contestando', delay: number, jobId: string): Promise<void> {
    await this.queue.add('vence', { vence: { accountId: call.accountId, callId: call.id, fase } }, { delay, jobId, removeOnComplete: true, removeOnFail: 100 }).catch((e: Error) => this.logger.warn(`No se pudo programar el cierre de una llamada (${e.message})`));
  }

  /** La oferta de audio de Meta: solo para quien puede contestar y mientras la llamada suena (o ya la tomó esa persona). */
  async oferta(scope: TenantScope, id: string): Promise<{ sdp: string }> {
    this.exigirEscritura(scope);
    const call = await this.buscar(scope.accountId, id);
    const mia = call.status === 'ANSWERING' && call.answeredById === scope.userId;
    if ((call.status !== 'RINGING' && !mia) || !call.sdpOffer) throw new ConflictException('La llamada ya no se puede contestar');
    return { sdp: call.sdpOffer };
  }

  /** Paso 1 de contestar: la primera persona se queda con la llamada y Meta recibe su respuesta de audio (pre_accept). */
  async responder(scope: TenantScope, id: string, sdp: string): Promise<void> {
    this.exigirEscritura(scope);
    const call = await this.buscar(scope.accountId, id);
    const { count } = await this.prisma.call.updateMany({ where: { id, accountId: scope.accountId, status: 'RINGING' }, data: { status: 'ANSWERING', answeredById: scope.userId } });
    if (count === 0) {
      if (call.status === 'ANSWERING' && call.answeredById === scope.userId) return;
      throw new ConflictException(esFinal(call.status) ? 'La llamada ya terminó' : 'Otra persona ya tomó la llamada');
    }
    try {
      await this.channels.accionDeLlamada(await this.canalDe(call), 'pre_accept', call.externalId, sdp);
    } catch (e) {
      if ((e as { llamadaTerminada?: boolean }).llamadaTerminada) {
        await this.finalizar(call, { estado: 'MISSED', motivo: 'La llamada ya había terminado' });
        throw new ConflictException('La llamada ya terminó');
      }
      // Meta no aceptó: la llamada vuelve a sonar para que otra persona (o la misma) la tome.
      const { count: liberada } = await this.prisma.call.updateMany({ where: { id, accountId: scope.accountId, status: 'ANSWERING' }, data: { status: 'RINGING', answeredById: null } });
      // Vuelve a sonar: necesita su propio cierre, el de los 75 s pudo haber pasado mientras estaba tomada.
      if (liberada) await this.programarCierre(call, 'sonando', Math.max(RECIERRE_TRAS_FALLO_MIN_MS, ESPERA_DE_LLAMADA_MS - (Date.now() - call.startedAt.getTime())), `vence_${call.id}_r${Date.now()}`);
      throw new BadGatewayException('WhatsApp no aceptó la respuesta de la llamada. Intenta de nuevo.');
    }
    // Si el audio nunca se conecta (cierra el navegador, falla el micrófono), la llamada no se queda tomada para siempre.
    await this.programarCierre(call, 'contestando', ESPERA_DE_AUDIO_MS, `vence_c_${call.id}`);
    this.realtime.toAccount(scope.accountId, 'call.updated', { callId: call.id, conversationId: call.conversationId, estado: 'ANSWERING', answeredById: scope.userId });
  }

  /** Paso 2: el audio del navegador ya está conectado; se confirma a Meta (accept) con el mismo audio. */
  async confirmarAudio(scope: TenantScope, id: string, sdp: string): Promise<void> {
    this.exigirEscritura(scope);
    const call = await this.buscar(scope.accountId, id);
    if (call.status !== 'ANSWERING' || call.answeredById !== scope.userId) throw new ConflictException('Esta llamada no está esperando que se conecte tu audio');
    try {
      await this.channels.accionDeLlamada(await this.canalDe(call), 'accept', call.externalId, sdp);
    } catch (e) {
      if ((e as { llamadaTerminada?: boolean }).llamadaTerminada) {
        await this.finalizar(call, { estado: 'MISSED', motivo: 'La llamada ya había terminado' });
        throw new ConflictException('La llamada ya terminó');
      }
      throw new BadGatewayException('WhatsApp no confirmó la llamada. Intenta de nuevo.');
    }
    const conectadaEn = new Date();
    const { count } = await this.prisma.call.updateMany({ where: { id, accountId: scope.accountId, status: 'ANSWERING', answeredById: scope.userId }, data: { status: 'ACCEPTED', answeredAt: conectadaEn } });
    if (count === 0) return;
    if (call.messageId) await this.inbox.actualizarFilaLlamada(scope.accountId, call.messageId, { estado: 'ACCEPTED' });
    this.realtime.toAccount(scope.accountId, 'call.updated', { callId: call.id, conversationId: call.conversationId, estado: 'ACCEPTED', answeredById: scope.userId });
  }

  async rechazar(scope: TenantScope, id: string): Promise<void> {
    this.exigirEscritura(scope);
    const call = await this.buscar(scope.accountId, id);
    const { count } = await this.prisma.call.updateMany({ where: { id, accountId: scope.accountId, status: 'RINGING' }, data: { status: 'REJECTED', endedAt: new Date(), sdpOffer: null, answeredById: scope.userId } });
    if (count === 0) throw new ConflictException(esFinal(call.status) ? 'La llamada ya terminó' : 'Otra persona ya tomó la llamada');
    try {
      await this.channels.accionDeLlamada(await this.canalDe(call), 'reject', call.externalId);
    } catch (e) {
      // El CRM ya la dio por rechazada; si Meta no se enteró, igual la termina por falta de respuesta.
      this.logger.warn(`No se pudo avisar a WhatsApp del rechazo de una llamada (${(e as Error).message})`);
    }
    await this.avisarCambio(call, 'REJECTED');
  }

  /** Cuelga quien la contestó (o la gerencia). */
  async colgar(scope: TenantScope, id: string): Promise<void> {
    this.exigirEscritura(scope);
    const call = await this.buscar(scope.accountId, id);
    if (call.status !== 'ANSWERING' && call.status !== 'ACCEPTED') {
      if (esFinal(call.status)) return;
      throw new ConflictException('La llamada todavía no se ha contestado');
    }
    if (call.answeredById !== scope.userId && !MANAGE_ROLES.includes(scope.role)) throw new ForbiddenException('Solo quien contestó la llamada puede colgarla');
    try {
      await this.channels.accionDeLlamada(await this.canalDe(call), 'terminate', call.externalId);
    } catch (e) {
      if (!(e as { llamadaTerminada?: boolean }).llamadaTerminada) throw new BadGatewayException('WhatsApp no pudo cortar la llamada. Intenta de nuevo.');
    }
    const ahora = new Date();
    const conectada = call.status === 'ACCEPTED' && call.answeredAt;
    await this.finalizar(call, conectada ? { estado: 'ENDED', duracionSeg: Math.max(1, Math.round((ahora.getTime() - call.answeredAt!.getTime()) / 1000)) } : { estado: 'MISSED' });
  }

  /** Meta avisa que la llamada terminó. */
  /** Devuelve `false` si la llamada aún no se conoce: el aviso de «terminó» puede llegar antes que el de «entró», y quien lo llama lo reintenta. */
  async cerrarPorAviso(ev: Termina): Promise<boolean> {
    const call = await this.prisma.call.findUnique({ where: { accountId_externalId: { accountId: ev.accountId, externalId: ev.callId } } });
    if (!call) {
      return false;
    }
    if (esFinal(call.status)) return true;
    const desenlace = desenlaceDeTerminate({ estadoActual: call.status, status: ev.status, durationSec: ev.durationSec, errorMessage: ev.errorMessage, conectadaEn: call.answeredAt });
    await this.finalizar(call, desenlace);
    return true;
  }

  /**
   * Cierre por tiempo. Fase «sonando» (75 s): si nadie la tomó, queda no atendida. Fase «contestando» (60 s tras tomarla):
   * si el audio nunca se conectó, se corta en Meta y queda no atendida. Cada fase solo toca llamadas en su estado.
   */
  async vence(accountId: string, callId: string, fase: 'sonando' | 'contestando' = 'sonando'): Promise<void> {
    const call = await this.prisma.call.findFirst({ where: { id: callId, accountId } });
    if (!call) return;
    if (fase === 'sonando') {
      if (call.status !== 'RINGING') return;
      // Solo desde «sonando»: si alguien la tomó justo ahora, no se le quita.
      await this.finalizar(call, { estado: 'MISSED', motivo: 'Nadie la contestó a tiempo' }, ['RINGING']);
      return;
    }
    if (call.status !== 'ANSWERING') return;
    if (!(await this.finalizar(call, { estado: 'MISSED', motivo: 'El audio no llegó a conectarse' }, ['ANSWERING']))) return;
    await this.canalDe(call).then((canal) => this.channels.accionDeLlamada(canal, 'terminate', call.externalId)).catch((e: Error) => this.logger.warn(`No se pudo cortar en WhatsApp una llamada sin audio (${e.message})`));
  }

  /** Las llamadas de una persona (para la ficha), de la más nueva a la más vieja y sin la oferta de audio. */
  async listarDePersona(scope: TenantScope, personId: string) {
    // El asesor ve solo lo suyo: si no puede ver a la persona, tampoco sus llamadas (igual que su ficha).
    if (!(await this.identity.puedeVer(scope, personId))) return [];
    const llamadas = await this.prisma.call.findMany({ where: { accountId: scope.accountId, personId }, orderBy: { startedAt: 'desc' }, take: 100 });
    return llamadas.map(sinOferta);
  }

  /** Cambia la llamada a un estado final solo si todavía está en uno de los estados desde los que se puede llegar; luego avisa. */
  private async finalizar(call: Call, desenlace: { estado: 'ENDED' | 'MISSED'; duracionSeg?: number; motivo?: string }, soloDesde?: EstadoLlamada[]): Promise<boolean> {
    const { count } = await this.prisma.call.updateMany({
      where: { id: call.id, accountId: call.accountId, status: { in: soloDesde ?? estadosPrevios(desenlace.estado) } },
      data: { status: desenlace.estado, endedAt: new Date(), durationSec: desenlace.duracionSeg ?? null, endReason: desenlace.motivo ?? null, sdpOffer: null },
    });
    if (count === 0) return false;
    await this.avisarCambio(call, desenlace.estado, desenlace.duracionSeg);
    return true;
  }

  private async avisarCambio(call: Call, estado: EstadoLlamada, duracionSeg?: number): Promise<void> {
    if (call.messageId) await this.inbox.actualizarFilaLlamada(call.accountId, call.messageId, { estado, ...(duracionSeg ? { duracionSeg } : {}) });
    this.realtime.toAccount(call.accountId, 'call.updated', { callId: call.id, conversationId: call.conversationId, estado, ...(duracionSeg ? { duracionSeg } : {}) });
  }

  private exigirEscritura(scope: TenantScope): void {
    if (!WRITE_ROLES.includes(scope.role)) throw new ForbiddenException('El observador no puede contestar llamadas');
  }

  private async buscar(accountId: string, id: string): Promise<Call> {
    const call = await this.prisma.call.findFirst({ where: { id, accountId } });
    if (!call) throw new NotFoundException('Llamada no encontrada');
    return call;
  }

  private async canalDe(call: Call) {
    const canal = await this.channels.findById(call.accountId, call.channelId);
    if (!canal) throw new NotFoundException('El número de esta llamada ya no está conectado');
    return canal;
  }
}
