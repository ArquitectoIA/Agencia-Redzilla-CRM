import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { BroadcastCancelReason } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { BroadcastEngineService } from './engine.service.js';
import { BroadcastLifecycleService, type LaunchResult } from './lifecycle.service.js';
import { BroadcastSenderService, REASON, type Closing } from './sender.service.js';

/** Una fila `SENDING` reclamada hace más que esto se da por colgada (el trabajo que la tenía murió o se reinició). */
export const STALLED_AFTER_MS = 10 * 60_000;
/** Cuántas difusiones o filas se atienden por vuelta; lo que sobre se atiende en la siguiente. */
const PER_ROUND = 200;

export interface ClockOptions {
  /** Solo estas cuentas (para pruebas u operación puntual). Sin esto, todas. */
  accountIds?: string[];
}

type Scoped = { id: string; accountId: string };
type Row = { id: string; accountId: string; broadcastId: string; claimToken: string | null };

/**
 * El reloj de las difusiones (T11). Cada minuto, en cada proceso, hace cuatro cosas, todas con cambios condicionados al
 * estado anterior, así que dos relojes a la vez (varios procesos) nunca arrancan, cancelan ni cierran dos veces:
 *  1. Arranca las programadas cuya hora llegó, o las cancela sola con su motivo (R9, R10).
 *  2. Retoma las filas `SENDING` colgadas: aceptada → `SENT`, fallida → `FAILED`, a medias → `FAILED` sin reenviar (R32),
 *     sin mensaje → de nuevo `PENDING` para salir una sola vez (R12).
 *  3. Vuelve a encolar toda difusión `SENDING` con filas `PENDING` (un trabajo por difusión: la llave es fija) (R16).
 *  4. Cierra a `FINISHED` la difusión `SENDING` que ya no tiene filas por salir ni saliendo (R15).
 * R6: los registros y la auditoría llevan identificadores y cantidades, nunca teléfonos ni el texto de error de Meta.
 */
@Injectable()
export class BroadcastClockService {
  private readonly logger = new Logger(BroadcastClockService.name);
  private running = false;
  /** ¿Corre el programador automático en este proceso? (`BROADCASTS_CLOCK_ENABLED`). `runDue` no lo mira: lo llama quien quiere. */
  enabled: () => boolean = () => env().BROADCASTS_CLOCK_ENABLED;

  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: BroadcastLifecycleService,
    private readonly sender: BroadcastSenderService,
    private readonly inbox: InboxService,
    private readonly engine: BroadcastEngineService,
    private readonly audit: AuditService,
  ) {}

  @Cron('* * * * *')
  async tick() {
    if (!this.enabled()) return;
    if (this.running) return; // la vuelta anterior sigue en curso en este proceso
    this.running = true;
    try {
      await this.runDue();
    } finally {
      this.running = false;
    }
  }

  /** Una vuelta del reloj con la hora dada (las pruebas controlan el reloj pasándola). */
  async runDue(now = new Date(), opts: ClockOptions = {}): Promise<void> {
    const scope = opts.accountIds ? { accountId: { in: opts.accountIds } } : {};
    await this.guarded('arranque de programadas', () => this.launchDue(now, scope));
    await this.guarded('filas colgadas', () => this.recoverStalled(now, scope));
    await this.guarded('difusiones sin trabajo', () => this.requeueAndFinish(scope));
  }

  private async guarded(what: string, fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      this.logger.error(`El reloj de difusiones falló en «${what}»: ${(e as Error).name}`);
    }
  }

  // ───────────── 1. Programadas que llegan a su hora ─────────────

  private async launchDue(now: Date, scope: object) {
    // Sin casilla guardada (consentById y consentAt) no arranca nunca (R7): ni se mira.
    const due = await this.prisma.broadcast.findMany({
      where: { status: 'SCHEDULED', scheduledAt: { lte: now }, consentById: { not: null }, consentAt: { not: null }, ...scope },
      select: { id: true, accountId: true, createdById: true, scheduledAt: true },
      orderBy: { scheduledAt: 'asc' },
      take: PER_ROUND,
    });
    for (const b of due) {
      try {
        await this.settle(b, await this.lifecycle.launchScheduled(b.id, b.accountId));
      } catch (e) {
        this.logger.error(`No se pudo arrancar la difusión ${b.id}: ${(e as Error).name}`);
      }
    }
  }

  private async settle(b: { id: string; accountId: string; createdById: string; scheduledAt: Date | null }, result: LaunchResult) {
    if (result.state === 'lost') return; // ya la cancelaron o ya la arrancó otro reloj
    if (result.state === 'started') {
      await this.audit.logFor(b.accountId, b.createdById, 'broadcast.started', 'Broadcast', b.id, {
        recipients: result.recipients,
        excluded: result.excluded,
        ...(b.scheduledAt ? { scheduledAt: b.scheduledAt.toISOString() } : {}),
        automatic: true,
      });
      return;
    }
    // No arranca. Nunca se queda `SCHEDULED` reintentando cada minuto: se cancela con su motivo. El enum no tiene motivo para
    // «sin destinatarios» ni para «otra cosa ya no sirve» (archivo, carga, huecos): ahí `cancelReason` queda vacío y el motivo
    // va en la auditoría.
    let cancelReason: BroadcastCancelReason | null = null;
    let why: string;
    let extra: Record<string, unknown> = {};
    if (result.state === 'no_permission') {
      cancelReason = 'PERMISSION';
      why = 'PERMISSION';
    } else if (result.state === 'empty') {
      why = 'EMPTY_AUDIENCE';
      extra = { excluded: result.excluded };
    } else {
      why = result.cause === 'OTHER' ? 'NOT_READY' : result.cause;
      if (result.cause !== 'OTHER') cancelReason = result.cause;
      else extra = { missing: result.missing };
    }
    const moved = await this.prisma.broadcast.updateMany({ where: { id: b.id, accountId: b.accountId, status: 'SCHEDULED' }, data: { status: 'CANCELED', cancelReason } });
    if (!moved.count) return; // la canceló alguien (o el otro reloj) justo antes: no se cuenta dos veces
    await this.audit.logFor(b.accountId, null, 'broadcast.canceled', 'Broadcast', b.id, { previousStatus: 'SCHEDULED', automatic: true, reason: why, createdById: b.createdById, ...extra });
  }

  // ───────────── 2. Filas colgadas ─────────────

  private async recoverStalled(now: Date, scope: object) {
    const rows = await this.prisma.broadcastRecipient.findMany({
      where: { status: 'SENDING', claimedAt: { lt: new Date(now.getTime() - STALLED_AFTER_MS) }, ...scope },
      select: { id: true, accountId: true, broadcastId: true, claimToken: true },
      orderBy: { claimedAt: 'asc' },
      take: PER_ROUND,
    });
    for (const row of rows) {
      try {
        await this.recoverRow(row);
      } catch (e) {
        this.logger.error(`No se pudo retomar la fila ${row.id} de la difusión ${row.broadcastId}: ${(e as Error).name}`);
      }
    }
  }

  private async recoverRow(row: Row) {
    const { accountId, broadcastId } = row;
    const key = { id: row.id, claimToken: row.claimToken };
    const close = (closing: Closing) => this.sender.closeStalled(accountId, broadcastId, key, closing);
    const message = await this.inbox.broadcastMessageState(accountId, row.id);

    if (!message) {
      // Nunca se creó el mensaje: si la difusión sigue en curso la fila sale una sola vez; si ya no, se cierra cancelada.
      const broadcast = await this.prisma.broadcast.findFirst({ where: { id: broadcastId, accountId }, select: { status: true } });
      if (broadcast?.status === 'SENDING') await this.sender.releaseStalled(accountId, broadcastId, key);
      else await close({ status: 'CANCELED' });
      return;
    }
    if (message.status === 'SENT' || message.status === 'DELIVERED' || message.status === 'READ' || (message.status === 'PENDING' && message.externalId)) {
      await close({ status: 'SENT', messageId: message.id });
      return;
    }
    if (message.status === 'FAILED') {
      const reason = message.error === REASON.UNCONFIRMED ? REASON.UNCONFIRMED : message.errorCode !== null ? REASON.REJECTED_BY_WHATSAPP : REASON.SEND_FAILED;
      await close({ status: 'FAILED', reason, ...(message.errorCode !== null && reason !== REASON.UNCONFIRMED ? { metaCode: message.errorCode } : {}), messageId: message.id });
      return;
    }
    // `PENDING` sin identificador de Meta: no se sabe si salió. No se reenvía (podría llegar dos veces): R32.
    await this.inbox.failUnconfirmedBroadcastMessage(accountId, message.id, REASON.UNCONFIRMED);
    await close({ status: 'FAILED', reason: REASON.UNCONFIRMED, messageId: message.id });
  }

  // ───────────── 3 y 4. Volver a encolar y cerrar ─────────────

  private async requeueAndFinish(scope: object) {
    const sending = await this.prisma.broadcast.findMany({ where: { status: 'SENDING', recipients: { some: { status: 'PENDING' } }, ...scope }, select: { id: true, accountId: true }, take: PER_ROUND });
    for (const b of sending) await this.each(b, 'encolar', () => this.engine.enqueue(b.id, b.accountId));

    const finishable = await this.prisma.broadcast.findMany({ where: { status: 'SENDING', recipients: { none: { status: { in: ['PENDING', 'SENDING'] } } }, ...scope }, select: { id: true, accountId: true }, take: PER_ROUND });
    for (const b of finishable) await this.each(b, 'cerrar', async () => { await this.engine.finishIfDone(b.id, b.accountId); });
  }

  private async each(b: Scoped, what: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      this.logger.error(`No se pudo ${what} la difusión ${b.id}: ${(e as Error).name}`);
    }
  }
}
