import { ForbiddenException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { AutomationsEngine } from '../automations/automations.engine.js';
import { InboxService } from '../inbox/inbox.service.js';
import type { ScheduledReminder } from '../../generated/prisma/client.js';

/** Un recordatorio se puede programar con hasta este margen hacia el futuro. */
const MAX_ADELANTO_MS = 366 * 24 * 60 * 60 * 1000;
/** Lo que quedó «enviándose» más tiempo que esto se da por interrumpido (el servidor se reinició a mitad). */
const SENDING_VENCIDO_MS = 10 * 60 * 1000;
const POR_VUELTA = 50;

export type NewReminder =
  | { kind: 'FLOW'; runAt: Date; automationId: string }
  | { kind: 'TEMPLATE'; runAt: Date; templateId: string };

type Resultado = { ok: true } | { ok: false; reason: string };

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
    for (const r of vencidos) await this.fail(r, 'Se interrumpió mientras se enviaba; revisa el chat para ver si salió');

    const due = await this.prisma.scheduledReminder.findMany({ where: { status: 'PENDING', runAt: { lte: now } }, orderBy: { runAt: 'asc' }, take: POR_VUELTA });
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
      await this.inbox.addSystemNote(r.accountId, r.conversationId, `⏰ Recordatorio enviado: ${r.label}`);
    } else {
      await this.fail(r, result.reason);
    }
  }

  private async send(r: ScheduledReminder, started: Date): Promise<Resultado> {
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
    await this.inbox.addSystemNote(r.accountId, r.conversationId, `⚠️ No se pudo enviar el recordatorio «${r.label}»: ${reason}. Revisa el chat y vuelve a programarlo si hace falta.`);
    await this.inbox.markUnreadFor(r.accountId, r.createdById, r.conversationId);
    await this.inbox.emitConversation(r.accountId, r.conversationId);
  }
}
