import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import { IdentityService } from '../identity/identity.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { TagsService } from '../tags/tags.service.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import type { SequenceStopReason } from '../../generated/prisma/client.js';
import { SequencesService } from './sequences.service.js';

const DAY_MS = 86_400_000;
/** Mientras un envío está en curso, la inscripción queda «reclamada» así de tiempo; si el proceso muere, vuelve a tocarle. */
const CLAIM_MS = 10 * 60_000;
/** Si la cuenta no puede enviar, se vuelve a mirar en una hora (la secuencia queda en pausa, nadie sale de ella). */
const PAUSE_MS = 3_600_000;
const PER_ROUND = 200;
const TAG_PAGE = 500;

/**
 * El reloj de las secuencias. Cada minuto: inscribe por etiqueta a quien la recibió (también en lote o al importar, que no
 * avisan) y envía el paso de cada inscripción cuya hora llegó.
 *
 * Todo envío revisa, justo antes de salir y con datos frescos: que la secuencia siga encendida, que el contacto no haya escrito
 * después de entrar (se detiene sola), que no haya pedido no recibir más ni esté bloqueado, y que la cuenta pueda enviar.
 * Editar o apagar una secuencia no toca esperas en cola: no hay trabajos retrasados, el reloj lee el estado de cada vez.
 */
@Injectable()
export class SequencesRunner {
  private readonly logger = new Logger(SequencesRunner.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: SequencesService,
    private readonly inbox: InboxService,
    private readonly identity: IdentityService,
    private readonly tags: TagsService,
    private readonly tenancy: TenancyService,
  ) {}

  /** El contacto escribió: sus secuencias activas se detienen al momento. Es la parada rápida; la segura es la de antes de enviar. */
  @OnEvent(onDomain('message.received'))
  async onMessage(e: DomainEventEnvelope<{ personId: string }>) {
    if (!e.payload.personId) return;
    try {
      await this.stopFor(e.accountId, e.payload.personId, 'REPLIED');
    } catch (err) {
      this.logger.error(`No se pudo detener secuencias: ${(err as Error).message}`);
    }
  }

  async stopFor(accountId: string, personId: string, reason: SequenceStopReason): Promise<number> {
    const { count } = await this.prisma.sequenceEnrollment.updateMany({
      where: { accountId, personId, status: 'ACTIVE' },
      data: { status: 'STOPPED', stopReason: reason, finishedAt: new Date() },
    });
    return count;
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async clock() {
    if (!env().SEQUENCES_CLOCK_ENABLED || this.running) return;
    this.running = true;
    try {
      await this.tick();
    } catch (err) {
      this.logger.error(`Reloj de secuencias: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Una vuelta: etiquetas y envíos. Pública para que las pruebas la llamen con su propia hora. */
  async tick(now = new Date(), accountIds?: string[], sequenceIds?: string[]): Promise<{ sent: number }> {
    await this.sweepTags(accountIds, sequenceIds);
    const due = await this.prisma.sequenceEnrollment.findMany({
      where: { status: 'ACTIVE', nextRunAt: { lte: now }, sequence: { isActive: true }, ...(sequenceIds ? { sequenceId: { in: sequenceIds } } : {}), ...(accountIds ? { accountId: { in: accountIds } } : {}) },
      orderBy: { nextRunAt: 'asc' },
      take: PER_ROUND,
      select: { id: true },
    });
    let sent = 0;
    for (const { id } of due) {
      try {
        if (await this.processOne(id, now)) sent++;
      } catch (err) {
        this.logger.error(`Inscripción ${id}: ${(err as Error).message}`);
      }
    }
    return { sent };
  }

  /** Inscribe a quien recibió la etiqueta desde que se encendió la secuencia, una sola vez por persona. */
  private async sweepTags(accountIds?: string[], sequenceIds?: string[]) {
    const sequences = await this.prisma.sequence.findMany({
      where: { isActive: true, tagId: { not: null }, activatedAt: { not: null }, ...(sequenceIds ? { id: { in: sequenceIds } } : {}), ...(accountIds ? { accountId: { in: accountIds } } : {}) },
      select: { id: true, accountId: true, tagId: true, activatedAt: true, tagScanAt: true },
    });
    for (const s of sequences) {
      const rows = await this.tags.personIdsTaggedSince(s.accountId, s.tagId!, s.tagScanAt ?? s.activatedAt!, TAG_PAGE);
      if (!rows.length) continue;
      const ids = [...new Set(rows.map((r) => r.personId))];
      const before = await this.prisma.sequenceEnrollment.findMany({ where: { sequenceId: s.id, personId: { in: ids } }, select: { personId: true } });
      const seen = new Set(before.map((b) => b.personId));
      const fresh = ids.filter((id) => !seen.has(id));
      if (fresh.length) await this.sequences.enroll(s.accountId, s.id, fresh, 'TAG');
      await this.prisma.sequence.update({ where: { id: s.id }, data: { tagScanAt: rows[rows.length - 1]!.createdAt } });
    }
  }

  /** Atiende una inscripción. Devuelve si salió un mensaje. */
  async processOne(id: string, now = new Date()): Promise<boolean> {
    // Se reclama con un cambio condicionado: dos relojes a la vez nunca envían el mismo paso dos veces.
    const claimed = await this.prisma.sequenceEnrollment.updateMany({
      where: { id, status: 'ACTIVE', nextRunAt: { lte: now } },
      data: { nextRunAt: new Date(now.getTime() + CLAIM_MS) },
    });
    if (!claimed.count) return false;
    const e = await this.prisma.sequenceEnrollment.findUniqueOrThrow({ where: { id }, include: { sequence: { include: { steps: { orderBy: { position: 'asc' } } } } } });
    const { accountId, personId, sequence } = e;
    const stop = (reason: SequenceStopReason) =>
      this.prisma.sequenceEnrollment.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'STOPPED', stopReason: reason, finishedAt: new Date() } });
    const fail = (lastError: string) =>
      this.prisma.sequenceEnrollment.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'FAILED', lastError, finishedAt: new Date() } });

    if (!sequence.isActive) {
      await this.prisma.sequenceEnrollment.updateMany({ where: { id, status: 'ACTIVE' }, data: { nextRunAt: new Date(now.getTime() + PAUSE_MS) } });
      return false;
    }
    const step = sequence.steps[e.stepIndex];
    if (!step) {
      await this.prisma.sequenceEnrollment.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'COMPLETED', finishedAt: now } });
      return false;
    }
    // Revisión de «cuenta bloqueada»: se pausa (no se saca a nadie) y se reintenta más tarde.
    if (!(await this.tenancy.canSendAutomatically(accountId))) {
      await this.prisma.sequenceEnrollment.updateMany({ where: { id, status: 'ACTIVE' }, data: { nextRunAt: new Date(now.getTime() + PAUSE_MS) } });
      return false;
    }
    const [who] = await this.identity.sendability(accountId, [personId]);
    if (!who) { await fail('El contacto ya no existe'); return false; }
    if (who.optedOut) { await stop('OPTED_OUT'); return false; }
    if (who.blocked) { await stop('BLOCKED'); return false; }

    // La parada segura: si escribió después de entrar, no se le manda nada aunque el aviso en vivo se haya perdido.
    const lastIn = await this.inbox.lastInboundOfPerson(accountId, personId);
    if (lastIn && lastIn > e.startedAt) { await stop('REPLIED'); return false; }

    const chat = await this.inbox.chatForSequence(accountId, personId, sequence.channelId, now);
    if ('error' in chat) { await fail(chat.error); return false; }

    let failure: string | null = null;
    if (chat.windowOpen) {
      const message = await this.inbox.deliver(accountId, chat.conversationId, { senderType: 'SYSTEM', type: 'TEXT', body: step.text, clientId: `sq:${e.id}:${e.stepIndex}` });
      if (message.status === 'FAILED') failure = `No se pudo entregar: ${message.error}`;
    } else {
      const res = await this.inbox.sendTemplateForSystem(accountId, chat.conversationId, step.templateName, step.templateLanguage ?? undefined);
      if (!res.sent) failure = res.reason;
    }
    if (failure) { await fail(failure); return false; }

    const next = sequence.steps[e.stepIndex + 1];
    await this.prisma.sequenceEnrollment.updateMany({
      where: { id, status: 'ACTIVE' },
      data: next
        ? { stepIndex: e.stepIndex + 1, nextRunAt: new Date(now.getTime() + next.waitDays * DAY_MS), lastSentAt: now }
        : { status: 'COMPLETED', finishedAt: now, lastSentAt: now },
    });
    return true;
  }
}
