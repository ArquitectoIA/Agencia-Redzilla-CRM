import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AutomationsEngine } from '../automations/automations.engine.js';
import { onDomain } from '../events/domain-events.js';
import { InboxService } from '../inbox/inbox.service.js';
import { SEND_BLOCK_MESSAGES, type SendBlock } from '../inbox/send-state.js';
import { TasksService } from '../tasks/tasks.service.js';
import { cuentasBloqueadas } from '../tenancy/cuenta-bloqueada.js';
import type { ScheduledReminder } from '../../generated/prisma/client.js';

/** Un recordatorio se puede programar con hasta este margen hacia el futuro. */
const MAX_ADELANTO_MS = 366 * 24 * 60 * 60 * 1000;
/** Lo que quedó «enviándose» más tiempo que esto se da por interrumpido (el servidor se reinició a mitad). */
const SENDING_VENCIDO_MS = 10 * 60 * 1000;
const POR_VUELTA = 50;
/** El texto libre solo vale con la ventana de 24 h abierta: el mensaje programado tiene que salir 2 minutos antes de que cierre. */
export const MARGEN_DE_VENTANA_MS = 2 * 60 * 1000;
const MENSAJE_CANCELADO_POR_RESPUESTA = '⏰ Se canceló el mensaje programado porque el cliente respondió';
const MAX_TEXTO = 4096;
const LARGO_DEL_NOMBRE = 60;

export type NewReminder =
  | { kind: 'FLOW'; runAt: Date; automationId: string }
  | { kind: 'TEMPLATE'; runAt: Date; templateId: string };

type Resultado = { ok: true } | { ok: false; reason: string; /** El cliente escribió antes: no es un fallo, el mensaje ya no hace falta. */ cancelar?: true };

/**
 * Recordatorios programados: a la hora indicada se ejecuta un flujo o se envía una plantilla en la conversación. Se
 * guardan en la base de datos y un programador los revisa cada minuto, así sobreviven a un reinicio del servidor.
 */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly engine: AutomationsEngine,
    private readonly tasks: TasksService,
  ) {}

  // ───────────── Con una persona delante ─────────────

  /** Flujos que se pueden elegir: los activos de la empresa (la lista se lee en el momento, siempre al día). */
  async activeFlows() {
    const { accountId } = TenantContext.current();
    return this.prisma.automation.findMany({ where: { accountId, isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  async list(conversationId: string) {
    const { accountId } = TenantContext.current();
    await this.inbox.get(conversationId);
    return this.prisma.scheduledReminder.findMany({
      where: { accountId, conversationId, status: { in: ['PENDING', 'SENDING', 'FAILED'] } },
      orderBy: { runAt: 'asc' },
    });
  }

  async create(conversationId: string, input: NewReminder) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede programar recordatorios');
    await this.inbox.get(conversationId);
    const ahora = Date.now();
    if (input.runAt.getTime() <= ahora) throw new UnprocessableEntityException('Elige una fecha y una hora que todavía no hayan pasado');
    if (input.runAt.getTime() > ahora + MAX_ADELANTO_MS) throw new UnprocessableEntityException('El recordatorio no puede ser a más de un año');

    let datos: Pick<ScheduledReminder, 'kind' | 'automationId' | 'templateName' | 'templateLanguage' | 'label'>;
    if (input.kind === 'FLOW') {
      const flow = await this.prisma.automation.findFirst({ where: { id: input.automationId, accountId: scope.accountId } });
      if (!flow) throw new UnprocessableEntityException('Ese flujo ya no existe');
      if (!flow.isActive) throw new UnprocessableEntityException('Ese flujo está desactivado: actívalo en Automatizaciones o elige otro');
      datos = { kind: 'FLOW', automationId: flow.id, templateName: null, templateLanguage: null, label: flow.name };
    } else {
      const template = (await this.inbox.sendableTemplates(conversationId)).find((t) => t.id === input.templateId);
      if (!template) throw new UnprocessableEntityException('Esa plantilla no se puede enviar por el canal de esta conversación');
      if (template.structure.needsMedia) throw new UnprocessableEntityException('Esa plantilla pide elegir un archivo al enviarla y no se puede programar: ponle un archivo fijo en Ajustes o elige otra');
      if (template.structure.slots.length > 1) throw new UnprocessableEntityException('Esa plantilla tiene varios datos por completar y no se puede programar: elige otra');
      datos = { kind: 'TEMPLATE', automationId: null, templateName: template.name, templateLanguage: template.language, label: template.name };
    }
    return this.prisma.scheduledReminder.create({
      data: { accountId: scope.accountId, conversationId, createdById: scope.userId, runAt: input.runAt, ...datos },
    });
  }

  // ───────────── El siguiente mensaje (texto libre) ─────────────

  /** El mensaje programado de esta conversación (pendiente o enviándose), o nada. */
  async activeText(conversationId: string) {
    const { accountId } = TenantContext.current();
    await this.inbox.get(conversationId);
    return this.prisma.scheduledReminder.findFirst({ where: { accountId, conversationId, kind: 'TEXT', status: { in: ['PENDING', 'SENDING'] } } });
  }

  /**
   * Programa el siguiente mensaje: un texto libre que sale solo a la hora elegida. Con ventana de 24 h, la hora tiene que
   * ser anterior a su cierre (con un margen). Solo hay uno por conversación: programar otro reemplaza al pendiente.
   */
  async scheduleText(conversationId: string, input: { body: string; runAt: Date }) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede programar mensajes');
    const conversation = await this.inbox.get(conversationId);
    if (!(await this.inbox.hasActiveMembership(scope.accountId, scope.userId))) {
      throw new UnprocessableEntityException('Solo las personas del equipo de esta cuenta pueden programar mensajes: salen a su nombre');
    }
    const body = input.body.trim();
    if (!body) throw new BadRequestException('El mensaje está vacío');
    if (body.length > MAX_TEXTO) throw new BadRequestException(`El mensaje no puede pasar de ${MAX_TEXTO} caracteres`);
    if (!conversation.send.canSend) {
      const reason = conversation.send.reason as SendBlock;
      throw new UnprocessableEntityException({ message: SEND_BLOCK_MESSAGES[reason], code: reason });
    }
    const ahora = Date.now();
    if (input.runAt.getTime() <= ahora) throw new UnprocessableEntityException('Elige una fecha y una hora que todavía no hayan pasado');
    const { window } = conversation;
    if (window.applies) {
      if (!window.isOpen || !window.expiresAt) {
        throw new UnprocessableEntityException({ message: 'La ventana de 24 h cerró: ya no se puede programar un texto libre. Usa una plantilla.', code: 'WINDOW_CLOSED' });
      }
      const tope = window.expiresAt.getTime() - MARGEN_DE_VENTANA_MS;
      if (input.runAt.getTime() > tope) {
        throw new UnprocessableEntityException({
          message: tope > ahora ? 'Elige una hora anterior al cierre de la ventana de 24 h' : 'La ventana de 24 h está por cerrar: ya no da tiempo de programar un texto',
          code: 'AFTER_WINDOW',
          until: new Date(tope).toISOString(),
        });
      }
    } else if (input.runAt.getTime() > ahora + MAX_ADELANTO_MS) {
      throw new UnprocessableEntityException('El mensaje no puede ser a más de un año');
    }

    let programado;
    try {
      // Uno solo por conversación: el pendiente se cancela y el nuevo entra en el mismo paso. Si el anterior ya se está enviando, la base lo impide.
      programado = await this.prisma.$transaction(async (tx) => {
        await tx.scheduledReminder.updateMany({ where: { accountId: scope.accountId, conversationId, kind: 'TEXT', status: 'PENDING' }, data: { status: 'CANCELED' } });
        return tx.scheduledReminder.create({
          data: { accountId: scope.accountId, conversationId, createdById: scope.userId, runAt: input.runAt, kind: 'TEXT', body, label: body.slice(0, LARGO_DEL_NOMBRE) },
        });
      });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw new ConflictException('Ya hay otro mensaje programado en proceso en este chat. Espera un momento y vuelve a intentarlo.');
      throw err;
    }
    // La tarea de «siguiente acción» que hubiera abierta queda reemplazada por este mensaje.
    await this.tasks.dismissNextAction(scope.accountId, conversationId);
    await this.inbox.emitConversation(scope.accountId, conversationId);
    return programado;
  }

  /**
   * Deshace un mensaje que programó Redzy (D2): lo cancela mientras siga pendiente. Si ya salió o se está enviando, no se puede
   * recoger y lo dice. Al cancelarlo devuelve lo que ese mensaje había reemplazado (el programado anterior, si todavía no
   * pasó su hora, y la «siguiente acción» del chat), salvo que ya haya otro en su lugar.
   */
  async undoScheduledText(input: { conversationId: string; reminderId: string; replacedId?: string; nextActionId?: string }): Promise<{ undone: number; blocked?: string; note?: string }> {
    const { accountId } = TenantContext.current();
    await this.inbox.get(input.conversationId);
    const res = await this.prisma.scheduledReminder.updateMany({ where: { id: input.reminderId, accountId, conversationId: input.conversationId, kind: 'TEXT', status: 'PENDING' }, data: { status: 'CANCELED' } });
    if (!res.count) {
      const actual = await this.prisma.scheduledReminder.findFirst({ where: { id: input.reminderId, accountId }, select: { status: true } });
      if (actual?.status === 'SENT') return { undone: 0, blocked: 'Ese mensaje ya salió y no se puede recoger.' };
      if (actual?.status === 'SENDING') return { undone: 0, blocked: 'Ese mensaje se está enviando en este momento y ya no se puede frenar.' };
      return { undone: 0, blocked: 'Ese mensaje ya no estaba programado: alguien lo cambió o el cliente respondió.' };
    }
    let note: string | undefined;
    try {
      if (input.replacedId && !(await this.prisma.scheduledReminder.findFirst({ where: { accountId, conversationId: input.conversationId, kind: 'TEXT', status: { in: ['PENDING', 'SENDING'] } }, select: { id: true } }))) {
        const volvio = await this.prisma.scheduledReminder.updateMany({ where: { id: input.replacedId, accountId, conversationId: input.conversationId, kind: 'TEXT', status: 'CANCELED', executedAt: null, runAt: { gt: new Date(Date.now() + MARGEN_DE_VENTANA_MS) } }, data: { status: 'PENDING' } });
        if (!volvio.count) note = 'El mensaje que Redzy había reemplazado ya no se pudo devolver (su hora ya pasó o cambió).';
      }
      if (input.nextActionId) await this.tasks.restoreNextAction(input.conversationId, input.nextActionId);
    } catch (err) {
      // El mensaje ya quedó cancelado: lo que falle al devolver lo de antes no debe dejar la acción como si no se hubiera deshecho.
      this.logger.error(`No se pudo devolver lo que reemplazó el mensaje programado: ${(err as Error).message}`);
      note = 'El mensaje se canceló, pero no pude devolver lo que había reemplazado.';
    }
    await this.inbox.emitConversation(accountId, input.conversationId).catch(() => undefined);
    return { undone: 1, ...(note ? { note } : {}) };
  }

  /** Cancela el mensaje programado pendiente. Si ya no estaba pendiente, no hace nada. */
  async cancelText(conversationId: string) {
    const scope = TenantContext.current();
    if (scope.role === 'VIEWER') throw new ForbiddenException('El observador no puede cancelar mensajes programados');
    await this.inbox.get(conversationId);
    const res = await this.prisma.scheduledReminder.updateMany({ where: { accountId: scope.accountId, conversationId, kind: 'TEXT', status: 'PENDING' }, data: { status: 'CANCELED' } });
    // Si justo en ese momento el programador ya lo tomó, no se puede frenar: se dice, en vez de responder «cancelado» y que salga igual.
    if (!res.count && (await this.prisma.scheduledReminder.findFirst({ where: { accountId: scope.accountId, conversationId, kind: 'TEXT', status: 'SENDING' }, select: { id: true } }))) {
      throw new ConflictException('El mensaje ya se está enviando y no se puede cancelar');
    }
    await this.inbox.emitConversation(scope.accountId, conversationId);
  }

  /** Cancela uno pendiente, o descarta uno que falló y ya se revisó. */
  async cancel(conversationId: string, reminderId: string) {
    const { accountId } = TenantContext.current();
    await this.inbox.get(conversationId);
    const res = await this.prisma.scheduledReminder.updateMany({
      where: { id: reminderId, accountId, conversationId, status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'CANCELED' },
    });
    if (!res.count) throw new NotFoundException('Ese recordatorio ya no está pendiente');
    await this.inbox.emitConversation(accountId, conversationId);
  }

  /**
   * Si el cliente escribe, el mensaje programado ya no hace falta: se cancela al instante para que se vea. (Aunque este aviso
   * se perdiera, el envío vuelve a revisarlo antes de mandar; esa revisión es la garantía.)
   */
  @OnEvent(onDomain('message.received'))
  async alResponderElCliente(e: { accountId: string; payload: { conversationId: string } }) {
    try {
      await this.cancelTextOnInbound(e.accountId, e.payload.conversationId);
    } catch (err) {
      this.logger.error(`No se pudo cancelar el mensaje programado al responder el cliente: ${(err as Error).message}`);
    }
  }

  /** Cancela el texto pendiente de una conversación porque el cliente escribió. Devuelve cuántos canceló. */
  async cancelTextOnInbound(accountId: string, conversationId: string): Promise<number> {
    const res = await this.prisma.scheduledReminder.updateMany({ where: { accountId, conversationId, kind: 'TEXT', status: 'PENDING' }, data: { status: 'CANCELED' } });
    if (res.count) {
      await this.inbox.addSystemNote(accountId, conversationId, MENSAJE_CANCELADO_POR_RESPUESTA);
      await this.inbox.emitConversation(accountId, conversationId);
    }
    return res.count;
  }

  // ───────────── Programador (sin nadie delante) ─────────────

  @Cron('* * * * *')
  async tick() {
    try {
      await this.runDue();
    } catch (err) {
      this.logger.error(`El programador de recordatorios falló: ${(err as Error).message}`);
    }
  }

  /** Ejecuta los recordatorios que ya llegaron a su hora. Devuelve cuántos tomó. */
  async runDue(now = new Date()): Promise<number> {
    // Un envío interrumpido a la mitad no se repite (podría duplicar el mensaje): se marca como fallido y se avisa.
    const vencidos = await this.prisma.scheduledReminder.findMany({ where: { status: 'SENDING', claimedAt: { lt: new Date(now.getTime() - SENDING_VENCIDO_MS) } } });
    for (const r of vencidos) {
      // Si el mensaje de texto llegó a salir antes del corte, se anota como enviado en vez de avisar un fallo que no ocurrió.
      if (r.kind === 'TEXT' && (await this.inbox.scheduledTextWasSent(r.accountId, r.conversationId, r.id))) {
        await this.prisma.scheduledReminder.update({ where: { id: r.id }, data: { status: 'SENT', executedAt: new Date(), error: null } });
        continue;
      }
      await this.fail(r, 'Se interrumpió mientras se enviaba; revisa el chat para ver si salió');
    }

    // A4 · Cuenta sin pagar: sus recordatorios y textos programados esperan (siguen pendientes) y salen cuando pague.
    const conPendientes = await this.prisma.scheduledReminder.groupBy({ by: ['accountId'], where: { status: 'PENDING', runAt: { lte: now } } });
    const sinPagar = await cuentasBloqueadas(this.prisma, conPendientes.map((c) => c.accountId), now);
    const due = await this.prisma.scheduledReminder.findMany({ where: { status: 'PENDING', runAt: { lte: now }, accountId: { notIn: sinPagar } }, orderBy: { runAt: 'asc' }, take: POR_VUELTA });
    let tomados = 0;
    for (const r of due) {
      // Se toma con una condición: si otro servidor lo tomó antes, aquí no cuenta.
      const claim = await this.prisma.scheduledReminder.updateMany({ where: { id: r.id, status: 'PENDING' }, data: { status: 'SENDING', claimedAt: now } });
      if (!claim.count) continue;
      tomados++;
      await this.execute(r);
    }
    return tomados;
  }

  private async execute(r: ScheduledReminder) {
    const started = new Date();
    let result: Resultado;
    try {
      result = await this.send(r, started);
    } catch (err) {
      result = { ok: false, reason: (err as Error).message };
    }
    if (result.ok) {
      await this.prisma.scheduledReminder.update({ where: { id: r.id }, data: { status: 'SENT', executedAt: new Date(), error: null } });
      // Un texto programado ya se ve en el chat como mensaje: no necesita nota.
      if (r.kind !== 'TEXT') await this.inbox.addSystemNote(r.accountId, r.conversationId, `⏰ Recordatorio enviado: ${r.label}`);
    } else if (result.cancelar) {
      await this.prisma.scheduledReminder.update({ where: { id: r.id }, data: { status: 'CANCELED', executedAt: new Date() } });
      await this.inbox.addSystemNote(r.accountId, r.conversationId, MENSAJE_CANCELADO_POR_RESPUESTA);
      await this.inbox.emitConversation(r.accountId, r.conversationId);
    } else {
      await this.fail(r, result.reason);
    }
  }

  private async send(r: ScheduledReminder, started: Date): Promise<Resultado> {
    if (r.kind === 'TEXT') {
      const res = await this.inbox.sendScheduledText(r.accountId, r.createdById, r.conversationId, r.body ?? '', r.id, r.createdAt);
      if (res.sent) return { ok: true };
      return res.clienteRespondio ? { ok: false, reason: res.reason, cancelar: true } : { ok: false, reason: res.reason };
    }
    if (r.kind === 'TEMPLATE') {
      const res = await this.inbox.sendTemplateForSystem(r.accountId, r.conversationId, r.templateName ?? '', r.templateLanguage ?? undefined);
      return res.sent ? { ok: true } : { ok: false, reason: res.reason };
    }
    const res = await this.engine.runManually(r.accountId, r.automationId ?? '', r.conversationId);
    if (!res.ok) return res;
    // Un mensaje del flujo que WhatsApp rechazó (por ejemplo, fuera de las 24 h) no detiene el flujo, pero sí cuenta como fallo.
    const rechazado = await this.prisma.message.findFirst({
      where: { accountId: r.accountId, conversationId: r.conversationId, direction: 'OUTBOUND', senderType: 'SYSTEM', status: 'FAILED', createdAt: { gte: started } },
      select: { error: true },
    });
    return rechazado ? { ok: false, reason: `No se pudo entregar un mensaje del flujo: ${rechazado.error ?? 'sin detalle'}` } : { ok: true };
  }

  /** Falló: se deja dicho en el chat, el chat vuelve a verse como no leído para quien lo programó y la lista lo marca. */
  private async fail(r: ScheduledReminder, reason: string) {
    await this.prisma.scheduledReminder.update({ where: { id: r.id }, data: { status: 'FAILED', executedAt: new Date(), error: reason.slice(0, 500) } });
    const que = r.kind === 'TEXT' ? `el mensaje programado «${r.label}»` : `el recordatorio «${r.label}»`;
    await this.inbox.addSystemNote(r.accountId, r.conversationId, `⚠️ No se pudo enviar ${que}: ${reason}. Revisa el chat y vuelve a programarlo si hace falta.`);
    await this.inbox.markUnreadFor(r.accountId, r.createdById, r.conversationId);
    await this.inbox.emitConversation(r.accountId, r.conversationId);
  }
}
