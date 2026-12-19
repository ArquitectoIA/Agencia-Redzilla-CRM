import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../../infrastructure/crypto/crypto.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { CUENTA_BLOQUEADA, MENSAJE_CUENTA_BLOQUEADA, planVencido } from '../tenancy/cuenta-bloqueada.js';
import type { ChannelConnection, ChannelType, Prisma } from '../../generated/prisma/client.js';
import type { AjustesLlamada } from './adapters/whatsapp-llamadas.js';
import { AJUSTES_DE_LLAMADA_INICIALES } from './llamadas-ajustes.js';
import { PlanLimitsService } from '../plan-limits/plan-limits.service.js';
import { whatsappMode, type WhatsappMode } from './whatsapp-mode.js';
import { env } from '../../config/env.js';
import { conectarConMeta, MetaConexionError, pedirHistorial, type ConexionMeta } from './whatsapp-embedded.js';
import { codigoDelBoton, normalizarMensaje } from './boton-web.js';
import { codigoDePrueba, enlaceDeChat, esMensajeDePrueba, LIMITE_DE_PRUEBA_SEG, numeroDeChat, PARECE_PRUEBA, pruebaVigente, TEXTO_DE_PRUEBA } from './recepcion.js';
import { CHANNEL_ADAPTERS, type AvisoDeHistorial, type ChannelAdapter, type InboundMessage, type OutboundMessage, type OutboundTarget, type RemoteFile, type RemoteTemplate, type SendResult, type TemplateDefinition } from './channel-adapter.js';

/** Qué plantillas puede usar un canal: las locales (simulado), las de su cuenta de WhatsApp o ninguna. */
export type TemplateScope = { kind: 'local' } | { kind: 'waba'; wabaId: string } | { kind: 'none' };

export interface CreateChannelInput {
  type: ChannelType;
  name: string;
  externalId?: string;
  displayIdentifier?: string;
  accessToken?: string;
  wabaId?: string;
  /** Canal de prueba: no llama a Meta, sirve para el simulador. */
  simulated?: boolean;
}

const isSimulated = (channel: ChannelConnection) => Boolean((channel.settings as { simulated?: boolean } | null)?.simulated);

@Injectable()
export class ChannelsService {
  private readonly adapters: Map<ChannelType, ChannelAdapter>;
  /** Cuentas que se vieron al día y hasta cuándo vale esa respuesta: una difusión de miles de envíos no pregunta a la base en cada uno. */
  private readonly alDiaHasta = new Map<string, number>();
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    @Inject(CHANNEL_ADAPTERS) adapters: ChannelAdapter[],
    @Optional() private readonly limits?: PlanLimitsService,
  ) {
    this.adapters = new Map(adapters.map((a) => [a.type, a]));
  }

  /**
   * Resumen de WhatsApp de varias cuentas en una sola consulta: el primer número conectado (para el selector de cuenta)
   * y cómo conecta cada una, por API oficial o por coexistencia (para la consola central). No expone credenciales.
   */
  async whatsappLines(accountIds: string[]): Promise<Map<string, { phone: string | null; modes: WhatsappMode[] }>> {
    const lines = new Map<string, { phone: string | null; modes: WhatsappMode[] }>();
    if (!accountIds.length) return lines;
    const channels = await this.prisma.channelConnection.findMany({
      where: { accountId: { in: accountIds }, type: 'WHATSAPP' },
      orderBy: { createdAt: 'asc' },
      select: { accountId: true, status: true, displayIdentifier: true, settings: true },
    });
    for (const c of channels) {
      const line = lines.get(c.accountId) ?? { phone: null, modes: [] };
      if (!line.phone && c.status === 'CONNECTED' && c.displayIdentifier) line.phone = c.displayIdentifier;
      const mode = whatsappMode(c.settings);
      if (!line.modes.includes(mode)) line.modes.push(mode);
      lines.set(c.accountId, line);
    }
    return lines;
  }

  /** C2 · ¿La cuenta tiene un WhatsApp de verdad conectado? Los números de práctica (simulados) no cuentan. */
  async tieneWhatsappReal(accountId: string): Promise<boolean> {
    const canales = await this.prisma.channelConnection.findMany({ where: { accountId, type: 'WHATSAPP', status: 'CONNECTED' }, select: { settings: true } });
    return canales.some((c) => !(c.settings as { simulated?: boolean } | null)?.simulated);
  }

  adapter(type: ChannelType): ChannelAdapter {
    const a = this.adapters.get(type);
    if (!a) throw new BadRequestException(`Canal ${type} no soportado`);
    return a;
  }

  async list() {
    const channels = await this.prisma.channelConnection.findMany({
      where: { accountId: TenantContext.current().accountId },
      orderBy: { createdAt: 'asc' },
    });
    return channels.map((c) => this.toPublic(c));
  }

  async create(input: CreateChannelInput) {
    const { accountId } = TenantContext.current();
    if (input.type === 'WHATSAPP' && !input.simulated && (!input.externalId || !input.accessToken)) {
      throw new BadRequestException('Para WhatsApp se necesita el phone_number_id y el token de acceso');
    }
    // A5 · Tope de números: un canal de prueba no cuenta. Reconectar uno que ya existe va por `update` y nunca se impide.
    const esNumero = input.type === 'WHATSAPP' && !input.simulated;
    if (esNumero) await this.limits?.asegurarCupo(accountId, 'channels');
    const credentials =
      input.accessToken ? this.crypto.encrypt(JSON.stringify({ accessToken: input.accessToken, wabaId: input.wabaId })) : null;
    const channel = await this.prisma.channelConnection.create({
      data: {
        accountId,
        type: input.type,
        name: input.name,
        externalId: input.externalId ?? `${input.type.toLowerCase()}_${randomUUID()}`,
        displayIdentifier: input.displayIdentifier,
        credentials,
        settings: { simulated: Boolean(input.simulated) } as Prisma.InputJsonValue,
      },
    });
    await this.audit.log('channel.created', 'ChannelConnection', channel.id, { type: input.type, name: input.name });
    if (esNumero) await this.limits?.avisarSiToca(accountId, 'channels');
    return this.toPublic(channel);
  }

  /** B1 · Lo que la pantalla necesita para abrir el asistente de Meta. Todo es público; el secreto de la app nunca sale. */
  configGuiada(): { disponible: false } | { disponible: true; appId: string; configId: string; graphVersion: string } {
    const e = env();
    if (!e.META_APP_ID || !e.META_APP_SECRET || !e.META_EMBEDDED_CONFIG_ID) return { disponible: false };
    return { disponible: true, appId: e.META_APP_ID, configId: e.META_EMBEDDED_CONFIG_ID, graphVersion: e.META_GRAPH_VERSION };
  }

  /**
   * B1 · Conexión guiada. El navegador trae el código del asistente de Meta; aquí se cambia por el token, se deja el número
   * funcionando (registro y suscripción) y recién entonces se guarda. Reconectar actualiza la misma fila; un número que ya es
   * de otra cuenta da un error claro sin decir de cuál.
   */
  async conectarWhatsappGuiado(entrada: { code: string; wabaId: string; phoneNumberId?: string; coexistencia?: boolean }) {
    const { accountId } = TenantContext.current();
    const e = env();
    if (!e.META_APP_ID || !e.META_APP_SECRET) {
      throw new ServiceUnavailableException('La conexión guiada aún no está lista en este servidor. Escribe a asistencia y te ayudamos a conectar.');
    }
    const ocupado = new ConflictException({ message: 'Este número ya está conectado en otra cuenta de Redzy. Escribe a asistencia y lo resolvemos.', code: 'NUMERO_EN_USO' });
    const buscar = (phoneNumberId: string) => this.prisma.channelConnection.findFirst({ where: { type: 'WHATSAPP', externalId: phoneNumberId } });
    // Antes de tocar Meta (registrar y suscribir cambian cosas allá): si ya sabemos el número, se mira de quién es y si hay cupo.
    let propio = entrada.phoneNumberId ? await buscar(entrada.phoneNumberId) : null;
    if (propio && propio.accountId !== accountId) throw ocupado;
    let cupoRevisado = false;
    if (entrada.phoneNumberId && !propio) {
      await this.limits?.asegurarCupo(accountId, 'channels');
      cupoRevisado = true;
    }
    let conexion: ConexionMeta;
    try {
      conexion = await conectarConMeta({ ...entrada, pin: propio ? this.readCredentials(propio.credentials).pin : undefined }, { appId: e.META_APP_ID, appSecret: e.META_APP_SECRET, version: e.META_GRAPH_VERSION });
    } catch (error) {
      if (error instanceof MetaConexionError) throw new BadRequestException({ message: error.message, code: `META_${error.codigo}` });
      throw error;
    }
    // En coexistencia el número no venía del navegador: ahora que Meta lo dio, se vuelve a mirar de quién es.
    if (!propio) propio = await buscar(conexion.phoneNumberId);
    if (propio && propio.accountId !== accountId) throw ocupado;

    const credentials = this.crypto.encrypt(JSON.stringify({ accessToken: conexion.accessToken, wabaId: conexion.wabaId, ...(conexion.pin ? { pin: conexion.pin } : {}) }));
    const modo: WhatsappMode = conexion.coexistencia ? 'COEXISTENCE' : 'API';
    if (propio) {
      const settings = { ...((propio.settings ?? {}) as Record<string, unknown>), simulated: false, mode: modo };
      const actualizado = await this.prisma.channelConnection.update({
        where: { id: propio.id },
        data: { credentials, status: 'CONNECTED', displayIdentifier: conexion.numero || undefined, settings: settings as Prisma.InputJsonValue },
      });
      await this.audit.log('channel.reconnected', 'ChannelConnection', propio.id, { type: 'WHATSAPP', guided: true });
      return this.toPublic(await this.pedirHistorialSiToca(actualizado, conexion, modo));
    }
    if (!cupoRevisado) await this.limits?.asegurarCupo(accountId, 'channels');
    let creado: ChannelConnection;
    try {
      creado = await this.prisma.channelConnection.create({
        data: {
          accountId,
          type: 'WHATSAPP',
          name: conexion.nombre.length >= 2 ? conexion.nombre : `WhatsApp ${conexion.numero}`.trim(),
          externalId: conexion.phoneNumberId,
          displayIdentifier: conexion.numero || undefined,
          credentials,
          settings: { simulated: false, mode: modo } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      // Otra conexión del mismo número ganó la carrera: la regla única de la base lo impide.
      if ((error as { code?: string }).code === 'P2002') throw ocupado;
      throw error;
    }
    await this.audit.log('channel.created', 'ChannelConnection', creado.id, { type: 'WHATSAPP', name: creado.name, guided: true });
    await this.limits?.avisarSiToca(accountId, 'channels');
    return this.toPublic(await this.pedirHistorialSiToca(creado, conexion, modo));
  }

  /**
   * B2 · En coexistencia, justo al conectar se le pide a Meta el historial del teléfono (solo se puede pedir una vez y dentro de
   * las 24 h). Si el canal ya lo pidió, o no está en coexistencia, no hace nada. Si Meta no lo acepta, la conexión sigue y queda el aviso.
   */
  private async pedirHistorialSiToca(canal: ChannelConnection, conexion: ConexionMeta, modo: WhatsappMode): Promise<ChannelConnection> {
    const ajustes = (canal.settings ?? {}) as Record<string, unknown>;
    if (modo !== 'COEXISTENCE' || ajustes.history) return canal;
    const pedido = await pedirHistorial({ phoneNumberId: conexion.phoneNumberId, accessToken: conexion.accessToken, version: env().META_GRAPH_VERSION });
    if (!pedido.ok) this.logger.warn(`No se pudo pedir el historial del teléfono: ${pedido.motivo}`);
    const history = { estado: pedido.ok ? 'PEDIDO' : 'ERROR', progreso: 0, omitidas: 0, pedidoAt: new Date().toISOString() };
    return this.prisma.channelConnection.update({ where: { id: canal.id }, data: { settings: { ...ajustes, history } as Prisma.InputJsonValue } });
  }

  /**
   * B2 · Anota cómo va el traslado del historial de un canal, a partir de los avisos de Meta. Los lotes llegan sin orden y repetidos:
   * el porcentaje nunca retrocede y un historial ya listo no se reabre. Solo toca el canal de esa cuenta.
   */
  async anotarHistorial(aviso: AvisoDeHistorial): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Varios avisos a la vez (la cola procesa en paralelo): uno por uno por canal, para no pisarse el contador.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`historial:${aviso.channelId}`}))`;
      const canal = await tx.channelConnection.findFirst({ where: { id: aviso.channelId, accountId: aviso.accountId }, select: { id: true, settings: true } });
      if (!canal) return;
      const ajustes = (canal.settings ?? {}) as Record<string, unknown>;
      const previo = { estado: 'PEDIDO', progreso: 0, omitidas: 0, ...((ajustes.history ?? {}) as Record<string, unknown>) } as { estado: string; progreso: number; omitidas: number };
      let siguiente = { ...previo };
      if (aviso.tipo === 'avance') {
        const progreso = Math.max(previo.progreso, Math.min(100, Math.max(0, aviso.progreso)));
        // Un avance rezagado no reabre un historial «no compartido».
        siguiente = previo.estado === 'NO_COMPARTIDO' ? previo : { ...previo, progreso, estado: progreso >= 100 || previo.estado === 'LISTO' ? 'LISTO' : 'EN_CURSO' };
      } else if (aviso.tipo === 'no_compartido') {
        // Un historial que ya empezó o terminó no se da por «no compartido» por un aviso rezagado.
        if (previo.estado === 'PEDIDO' || previo.estado === 'ERROR') siguiente = { ...previo, estado: 'NO_COMPARTIDO' };
      } else {
        siguiente = { ...previo, omitidas: previo.omitidas + 1 };
      }
      await tx.channelConnection.update({ where: { id: canal.id }, data: { settings: { ...ajustes, history: { ...siguiente, actualizadoAt: new Date().toISOString() } } as Prisma.InputJsonValue } });
    });
  }

  async update(
    id: string,
    data: { name?: string; displayIdentifier?: string; accessToken?: string; wabaId?: string; status?: 'CONNECTED' | 'DISCONNECTED' },
  ) {
    const { accountId, bloqueada } = TenantContext.current();
    // A4 · Con la cuenta bloqueada por falta de pago solo se puede desconectar: nada más se toca.
    if (bloqueada && (data.status !== 'DISCONNECTED' || Object.keys(data).some((k) => k !== 'status'))) {
      throw new ForbiddenException({ message: MENSAJE_CUENTA_BLOQUEADA, code: CUENTA_BLOQUEADA });
    }
    const ch = await this.prisma.channelConnection.findFirst({ where: { id, accountId } });
    if (!ch) throw new NotFoundException('Canal no encontrado');
    const credentials = data.accessToken || data.wabaId ? this.mergeCredentials(ch.credentials, data) : undefined;
    const updated = await this.prisma.channelConnection.update({
      where: { id },
      data: {
        name: data.name,
        displayIdentifier: data.displayIdentifier,
        status: data.status,
        credentials,
      },
    });
    return this.toPublic(updated);
  }

  /** Sella las credenciales nuevas sobre las guardadas: cambiar el token no borra el WABA ni el PIN, ni al revés. */
  private mergeCredentials(stored: string | null, changes: { accessToken?: string; wabaId?: string }) {
    const current = this.readCredentials(stored);
    const accessToken = changes.accessToken || current.accessToken;
    if (!accessToken) throw new BadRequestException('Para guardar el ID de la cuenta de mensajes hace falta el token de acceso');
    return this.crypto.encrypt(JSON.stringify({ accessToken, wabaId: changes.wabaId || current.wabaId, ...(current.pin ? { pin: current.pin } : {}) }));
  }

  /** Credenciales ilegibles (por ejemplo, cambió la llave de cifrado) cuentan como vacías: se reemplazan con un token nuevo. */
  private readCredentials(stored: string | null): { accessToken?: string; wabaId?: string; pin?: string } {
    if (!stored) return {};
    try {
      return JSON.parse(this.crypto.decrypt(stored)) as { accessToken?: string; wabaId?: string; pin?: string };
    } catch {
      // Sin el contenido: solo queda constancia de que lo guardado se va a reemplazar.
      this.logger.warn('No se pudieron leer las credenciales guardadas de un canal: se tratan como vacías');
      return {};
    }
  }

  // ───────────── API para otros módulos ─────────────

  /** De esos ids, los que son canales de la cuenta. */
  async idsInAccount(accountId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    return (await this.prisma.channelConnection.findMany({ where: { accountId, id: { in: ids } }, select: { id: true } })).map((c) => c.id);
  }

  findById(accountId: string, id: string) {
    return this.prisma.channelConnection.findFirst({ where: { id, accountId } });
  }

  /** Canales por externalId (para enrutar webhooks entrantes a su cuenta). */
  async mapByExternalIds(type: ChannelType, externalIds: string[]) {
    const channels = await this.prisma.channelConnection.findMany({ where: { type, externalId: { in: externalIds } } });
    return new Map(channels.map((c) => [c.externalId, { accountId: c.accountId, channelId: c.id }]));
  }

  /**
   * Una acción sobre una llamada que entra (contestar en dos pasos, rechazar o colgar). Los canales de prueba no hablan con Meta.
   * Si Meta dice que la llamada ya no existe, el error lleva `llamadaTerminada`.
   */
  async accionDeLlamada(channel: ChannelConnection, accion: 'pre_accept' | 'accept' | 'reject' | 'terminate', callId: string, sdp?: string): Promise<void> {
    if (channel.type !== 'WHATSAPP') throw new BadRequestException('Solo los números de WhatsApp reciben llamadas');
    if (isSimulated(channel)) return;
    const adapter = this.adapter(channel.type) as unknown as {
      responderLlamada(c: ChannelConnection, id: string, sdp: string): Promise<void>;
      confirmarLlamada(c: ChannelConnection, id: string, sdp: string): Promise<void>;
      rechazarLlamada(c: ChannelConnection, id: string): Promise<void>;
      terminarLlamada(c: ChannelConnection, id: string): Promise<void>;
    };
    if (accion === 'pre_accept') return adapter.responderLlamada(channel, callId, sdp ?? '');
    if (accion === 'accept') return adapter.confirmarLlamada(channel, callId, sdp ?? '');
    if (accion === 'reject') return adapter.rechazarLlamada(channel, callId);
    return adapter.terminarLlamada(channel, callId);
  }

  /**
   * El horario de llamadas de un número. En un número real el horario vive en Meta (es Meta quien decide si la llamada suena),
   * así que se lee de allá; en un canal de pruebas vive en los ajustes del propio canal.
   */
  async ajustesDeLlamada(channelId: string): Promise<AjustesLlamada> {
    const channel = await this.canalDeLlamadas(channelId);
    if (isSimulated(channel)) return (channel.settings as { llamadas?: AjustesLlamada } | null)?.llamadas ?? { ...AJUSTES_DE_LLAMADA_INICIALES, activo: false };
    const ajustes = await this.adaptadorDeLlamadas(channel).leerAjustesLlamada(channel);
    // Sin días guardados en Meta se ofrece el horario inicial, pero sin activarlo: eso lo decide la gerencia.
    return ajustes.dias.length ? ajustes : { ...AJUSTES_DE_LLAMADA_INICIALES, zonaHoraria: ajustes.zonaHoraria, activo: ajustes.activo };
  }

  async guardarAjustesDeLlamada(channelId: string, ajustes: AjustesLlamada): Promise<AjustesLlamada> {
    const channel = await this.canalDeLlamadas(channelId);
    if (isSimulated(channel)) {
      const settings = { ...((channel.settings as Record<string, unknown> | null) ?? {}), llamadas: ajustes };
      await this.prisma.channelConnection.update({ where: { id: channel.id }, data: { settings: settings as unknown as Prisma.InputJsonValue } });
    } else {
      await this.adaptadorDeLlamadas(channel).guardarAjustesLlamada(channel, ajustes);
    }
    await this.audit.log('channel.calls_settings_updated', 'ChannelConnection', channel.id, { activo: ajustes.activo, dias: ajustes.dias.length, zonaHoraria: ajustes.zonaHoraria });
    return ajustes;
  }

  /** El número, solo si es de esta cuenta y es de WhatsApp (el único canal con llamadas). */
  private async canalDeLlamadas(channelId: string): Promise<ChannelConnection> {
    const { accountId } = TenantContext.current();
    const channel = await this.prisma.channelConnection.findFirst({ where: { id: channelId, accountId } });
    if (!channel) throw new NotFoundException('Canal no encontrado');
    if (channel.type !== 'WHATSAPP') throw new BadRequestException('Solo los números de WhatsApp reciben llamadas');
    return channel;
  }

  private adaptadorDeLlamadas(channel: ChannelConnection) {
    return this.adapter(channel.type) as unknown as {
      leerAjustesLlamada(c: ChannelConnection): Promise<AjustesLlamada>;
      guardarAjustesLlamada(c: ChannelConnection, a: AjustesLlamada): Promise<void>;
    };
  }

  /** Sube un archivo al canal para poder enviarlo. Los canales de prueba no suben nada. */
  async uploadMedia(channel: ChannelConnection, file: RemoteFile): Promise<string> {
    if (isSimulated(channel)) return `sim_media_${randomUUID()}`;
    const adapter = this.adapter(channel.type);
    if (!adapter.uploadMedia) throw new Error('Este canal todavía no admite el envío de archivos');
    return adapter.uploadMedia(channel, file);
  }

  /** Límite de mensajes del negocio según Meta (R45). Nunca lanza; los canales de prueba y los que no lo dan, `undefined`. */
  async messagingLimit(channel: ChannelConnection): Promise<string | undefined> {
    if (isSimulated(channel)) return undefined;
    try {
      return await this.adapters.get(channel.type)?.messagingLimit?.(channel);
    } catch {
      return undefined;
    }
  }

  /** A4 · Último seguro de los envíos. Lo «al día» se recuerda 10 s, nunca más allá de la fecha de vencimiento; lo bloqueado nunca se recuerda. */
  private async exigirCuentaAlDia(accountId: string) {
    const ahora = Date.now();
    if ((this.alDiaHasta.get(accountId) ?? 0) > ahora) return;
    const cuenta = await this.prisma.account.findUnique({ where: { id: accountId }, select: { planVenceEl: true } });
    if (planVencido(cuenta?.planVenceEl, new Date(ahora))) {
      this.alDiaHasta.delete(accountId);
      throw new ForbiddenException({ message: MENSAJE_CUENTA_BLOQUEADA, code: CUENTA_BLOQUEADA });
    }
    this.alDiaHasta.set(accountId, Math.min(ahora + 10_000, cuenta?.planVenceEl?.getTime() ?? Infinity));
  }

  async send(channel: ChannelConnection, target: OutboundTarget, message: OutboundMessage): Promise<SendResult> {
    // A4 · Último seguro: una cuenta vencida sin pago no envía nada, venga de donde venga el envío.
    await this.exigirCuentaAlDia(channel.accountId);
    if (isSimulated(channel)) return { externalId: `sim_${randomUUID()}` };
    return this.adapter(channel.type).send(channel, target, message);
  }

  /**
   * Intenta bloquear (o desbloquear) a la persona en el canal de origen. Nunca lanza: devuelve qué pasó para dejarlo
   * dicho en la conversación. El bloqueo en el CRM no depende de este resultado.
   */
  async blockInChannel(channel: ChannelConnection, recipient: string | null, blocked: boolean): Promise<{ ok: boolean; reason?: string }> {
    const accion = blocked ? 'bloquearlo' : 'desbloquearlo';
    if (isSimulated(channel)) return { ok: false, reason: 'es un canal de pruebas, no hay nada que bloquear fuera del CRM' };
    if (!recipient) return { ok: false, reason: 'no tiene un identificador en este canal' };
    const adapter = this.adapters.get(channel.type);
    if (!adapter?.blockContact) return { ok: false, reason: 'este canal todavía no permite bloquear desde el CRM' };
    try {
      await adapter.blockContact(channel, recipient, blocked);
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: (err as Error).message || `no se pudo ${accion}` };
    }
  }

  templateScope(channel: ChannelConnection): TemplateScope {
    if (isSimulated(channel)) return { kind: 'local' };
    const wabaId = channel.type === 'WHATSAPP' ? this.readCredentials(channel.credentials).wabaId : undefined;
    return wabaId ? { kind: 'waba', wabaId } : { kind: 'none' };
  }

  /** Números reales de WhatsApp de la empresa, agrupados por cuenta (WABA). `null`: no la tienen guardada. */
  async whatsappAccounts(accountId: string) {
    const channels = await this.prisma.channelConnection.findMany({ where: { accountId, type: 'WHATSAPP' }, orderBy: { createdAt: 'asc' } });
    const accounts = new Map<string | null, ChannelConnection[]>();
    for (const channel of channels.filter((c) => !isSimulated(c))) {
      const scope = this.templateScope(channel);
      const wabaId = scope.kind === 'waba' ? scope.wabaId : null;
      accounts.set(wabaId, [...(accounts.get(wabaId) ?? []), channel]);
    }
    return [...accounts].map(([wabaId, list]) => ({ wabaId, channels: list }));
  }

  fetchTemplates(channel: ChannelConnection): Promise<RemoteTemplate[]> {
    const adapter = this.adapter(channel.type);
    if (!adapter.listTemplates) throw new BadRequestException('Este canal no tiene plantillas');
    return adapter.listTemplates(channel);
  }

  /** El adaptador del canal, con la función de gestión de plantillas pedida (no todos los canales la tienen). */
  private templateAdmin<K extends 'createTemplate' | 'editTemplate' | 'deleteTemplate' | 'uploadTemplateSample'>(channel: ChannelConnection, method: K) {
    if (isSimulated(channel)) throw new BadRequestException('Los números simulados no tienen plantillas en Meta');
    const adapter = this.adapter(channel.type);
    if (!adapter[method]) throw new BadRequestException('Este canal no permite gestionar plantillas');
    return adapter as ChannelAdapter & Required<Pick<ChannelAdapter, K>>;
  }

  createTemplate(channel: ChannelConnection, definition: TemplateDefinition & { name: string; language: string }) {
    return this.templateAdmin(channel, 'createTemplate').createTemplate(channel, definition);
  }

  editTemplate(channel: ChannelConnection, templateId: string, definition: { components: unknown[]; category?: string }) {
    return this.templateAdmin(channel, 'editTemplate').editTemplate(channel, templateId, definition);
  }

  deleteTemplate(channel: ChannelConnection, templateId: string, name: string) {
    return this.templateAdmin(channel, 'deleteTemplate').deleteTemplate(channel, templateId, name);
  }

  uploadTemplateSample(channel: ChannelConnection, file: RemoteFile) {
    return this.templateAdmin(channel, 'uploadTemplateSample').uploadTemplateSample(channel, file);
  }

  /** Motivo del rechazo de una plantilla, si el canal lo da. Nunca falla. */
  async templateRejection(channel: ChannelConnection, templateId: string): Promise<string | undefined> {
    try {
      return await this.adapter(channel.type).templateRejection?.(channel, templateId);
    } catch {
      return undefined;
    }
  }

  /** B3 · El número limpio del canal y el enlace de chat para compartir; sin un número que sirva no hay enlace. */
  async datosParaCompartir(channelId: string): Promise<{ numero: string | null; enlace: string | null }> {
    const channel = await this.canalDeLaCuenta(channelId);
    const numero = numeroDeChat(channel.displayIdentifier);
    return { numero, enlace: numero ? enlaceDeChat(numero) : null };
  }

  /** ¿Este canal sirve para un botón en una página web? WhatsApp, conectado, con número usable y, en producción, real (uno de prueba no recibe). */
  private numeroParaBoton(c: ChannelConnection): string | null {
    if (c.type !== 'WHATSAPP' || c.status !== 'CONNECTED') return null;
    if (env().NODE_ENV === 'production' && isSimulated(c)) return null;
    return numeroDeChat(c.displayIdentifier);
  }

  /** E4 · Los números de la cuenta entre los que se puede elegir para el botón web. Nada secreto: id, nombre y número limpio. */
  async numerosParaBotonWeb(): Promise<{ id: string; nombre: string; numero: string }[]> {
    const canales = await this.prisma.channelConnection.findMany({
      where: { accountId: TenantContext.current().accountId, type: 'WHATSAPP', status: 'CONNECTED' },
      orderBy: { createdAt: 'asc' },
    });
    return canales.flatMap((c) => {
      const numero = this.numeroParaBoton(c);
      return numero ? [{ id: c.id, nombre: c.name, numero }] : [];
    });
  }

  /** E4 · El enlace y el código del botón web para un número de la cuenta, con un mensaje inicial. */
  async botonWeb(channelId: string, mensaje: string | undefined): Promise<{ numero: string; enlace: string; html: string }> {
    const channel = await this.canalDeLaCuenta(channelId);
    const numero = this.numeroParaBoton(channel);
    if (!numero) throw new NotFoundException('Este canal no sirve para el botón: debe ser un WhatsApp conectado y con su número guardado');
    return { numero, ...codigoDelBoton(numero, normalizarMensaje(mensaje)) };
  }

  /** B3 · Botón «Probar mi número»: deja anotado un código nuevo y da el «hola» que hay que escribirle al número. */
  async iniciarPruebaDeRecepcion(channelId: string) {
    const channel = await this.canalDeLaCuenta(channelId);
    if (channel.type !== 'WHATSAPP') throw new BadRequestException('Solo se puede probar un número de WhatsApp');
    if (channel.status !== 'CONNECTED') throw new BadRequestException('Conecta el número antes de probarlo');
    const numero = numeroDeChat(channel.displayIdentifier);
    if (!numero) throw new BadRequestException('Este canal no tiene guardado su número de WhatsApp. Pide que lo guarden y vuelve a probar.');
    const codigo = codigoDePrueba();
    const texto = TEXTO_DE_PRUEBA(codigo);
    await this.guardarPrueba(channel, { codigo, desde: new Date().toISOString(), recibidaEn: null });
    return { texto, numero, enlace: enlaceDeChat(numero, texto), limiteSegundos: LIMITE_DE_PRUEBA_SEG };
  }

  /** B3 · Cómo va la prueba: esperando, recibida o vencida. */
  async estadoDeLaPrueba(channelId: string): Promise<{ estado: 'sin_prueba' | 'esperando' | 'recibida' | 'vencida'; recibidaEn?: string }> {
    const channel = await this.canalDeLaCuenta(channelId);
    const prueba = pruebaVigente(channel.settings);
    if (!prueba) return { estado: 'sin_prueba' };
    if (prueba.recibidaEn) return { estado: 'recibida', recibidaEn: prueba.recibidaEn };
    return { estado: Date.now() > Date.parse(prueba.desde) + LIMITE_DE_PRUEBA_SEG * 1000 ? 'vencida' : 'esperando' };
  }

  /**
   * B3 · ¿Este mensaje entrante es el «hola» de una prueba en curso de ese canal y esa cuenta? Si lo es, la prueba queda
   * confirmada y quien llama debe descartarlo: no crea contacto ni chat ni venta, y no despierta a la IA ni a los flujos.
   */
  async confirmarMensajeDePrueba(msg: InboundMessage): Promise<boolean> {
    if (msg.type !== 'TEXT' || !msg.body || !PARECE_PRUEBA.test(msg.body)) return false;
    const channel = await this.prisma.channelConnection.findFirst({ where: { id: msg.channelId, accountId: msg.accountId, type: 'WHATSAPP' } });
    const prueba = channel ? pruebaVigente(channel.settings) : null;
    if (!channel || !prueba || !esMensajeDePrueba(msg.body, msg.timestamp, prueba)) return false;
    if (!prueba.recibidaEn) await this.guardarPrueba(channel, { ...prueba, recibidaEn: new Date().toISOString() });
    return true;
  }

  private async guardarPrueba(channel: ChannelConnection, prueba: { codigo: string; desde: string; recibidaEn: string | null }) {
    const settings = { ...((channel.settings as Record<string, unknown> | null) ?? {}), pruebaRecepcion: prueba };
    await this.prisma.channelConnection.update({ where: { id: channel.id }, data: { settings: settings as unknown as Prisma.InputJsonValue } });
  }

  /** El canal, solo si es de esta cuenta. */
  private async canalDeLaCuenta(channelId: string): Promise<ChannelConnection> {
    const { accountId } = TenantContext.current();
    const channel = await this.prisma.channelConnection.findFirst({ where: { id: channelId, accountId } });
    if (!channel) throw new NotFoundException('Canal no encontrado');
    return channel;
  }

  touch(channelId: string) {
    return this.prisma.channelConnection.update({ where: { id: channelId }, data: { lastMessageAt: new Date() } });
  }

  private toPublic(c: ChannelConnection) {
    const { credentials, ...rest } = c;
    // De las credenciales solo sale el ID de la cuenta, que no es secreto; el token nunca.
    const wabaId = c.type === 'WHATSAPP' ? this.readCredentials(credentials).wabaId : undefined;
    return { ...rest, wabaId, hasCredentials: Boolean(credentials), hasServiceWindow: this.adapters.get(c.type)?.hasServiceWindow ?? true };
  }
}
