import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { BroadcastCancelReason } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { GIVE_UP_AFTER_MS, SCHEDULED_GIVE_UP_AFTER_MS } from './engine.constants.js';
import { BroadcastEngineService } from './engine.service.js';
import { ImportsService } from './imports.service.js';
import { BroadcastLifecycleService, type LaunchResult } from './lifecycle.service.js';
import { BroadcastSenderService, REASON, type Closing } from './sender.service.js';
import { cuentaAlDia } from '../tenancy/cuenta-bloqueada.js';

/** Una fila `SENDING` reclamada hace más que esto se da por colgada (el trabajo que la tenía murió o se reinició). */
export const STALLED_AFTER_MS = 10 * 60_000;
/** Una vuelta del reloj no puede tardar más que esto: pasado el plazo se libera el candado del proceso (la siguiente vuelta empieza). */
export const TICK_LIMIT_MS = 50_000;
/** Cuántas difusiones o filas se atienden por vuelta; lo que sobre se atiende en la siguiente. */
const PER_ROUND = 200;

export interface ClockOptions {
  /** Solo estas cuentas (para pruebas u operación puntual). Sin esto, todas. */
  accountIds?: string[];
}

/**
 * Una fila que avanzó desde ese instante: se envió o falló (con un fallo real). Reclamar NO es avanzar: una fila «envenenada» que falla siempre antes
 * de crear el mensaje se reclama y se devuelve cada 10 minutos, así que su `claimedAt` siempre es reciente y la difusión no se
 * cerraría nunca.
 */
const progressSince = (since: Date) => ({
  OR: [
    { sentAt: { gte: since } },
    // Un fallo cuenta salvo el cierre por rendición: motivo «no se pudo enviar» y sin mensaje. Si contara, la primera fila cerrada
    // por rendición haría que la difusión «avance» otras 24 h y las demás filas envenenadas se cerrarían de una en una.
    { failedAt: { gte: since }, OR: [{ reason: { not: REASON.SEND_FAILED } }, { reason: null }, { messageId: { not: null } }] },
  ],
});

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
 * Aparte, cada hora, limpia las cargas de archivo vencidas (`purgeImportsHourly`, R24, R41).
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
    private readonly imports: ImportsService,
  ) {}

  @Cron('* * * * *')
  async tick() {
    if (!this.enabled()) return;
    if (this.running) return; // la vuelta anterior sigue en curso en este proceso
    this.running = true;
    let timer: NodeJS.Timeout | undefined;
    try {
      // Si una fase se cuelga (la base o la cola no responden), el candado no se queda cerrado para siempre. La vuelta colgada
      // no se puede cancelar, pero todo lo que escribe es condicionado, así que dos vueltas a la vez no se estorban.
      const limit = new Promise<'late'>((resolve) => {
        timer = setTimeout(() => resolve('late'), TICK_LIMIT_MS);
      });
      const result = await Promise.race([this.runDue().then(() => 'done' as const), limit]);
      if (result === 'late') this.logger.warn(`Una vuelta del reloj de difusiones pasó de ${TICK_LIMIT_MS / 1000} s; se libera el candado.`);
    } finally {
      if (timer) clearTimeout(timer);
      this.running = false;
    }
  }

  /** Una vuelta del reloj con la hora dada (las pruebas controlan el reloj pasándola). */
  async runDue(now = new Date(), opts: ClockOptions = {}): Promise<void> {
    const scope = opts.accountIds ? { accountId: { in: opts.accountIds } } : {};
    await this.guarded('arranque de programadas', () => this.launchDue(now, scope));
    await this.guarded('filas colgadas', () => this.recoverStalled(now, scope));
    await this.guarded('difusiones sin trabajo', () => this.requeueAndFinish(now, scope));
  }

  private async guarded(what: string, fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      this.logger.error(`El reloj de difusiones falló en «${what}»: ${(e as Error).name}`);
    }
  }

  /** Cada hora (no cada minuto: es un barrido de toda la tabla): limpia las cargas de archivo vencidas. */
  @Cron('30 * * * *')
  async purgeImportsHourly(): Promise<void> {
    if (!this.enabled()) return;
    await this.guarded('limpieza de cargas', () => this.purgeImports());
  }

  /** R24 con R41: las filas de las cargas de más de 30 días se borran, salvo las de una carga que una difusión programada usa; las cargas nunca confirmadas de más de 24 horas se borran enteras. */
  async purgeImports(now = new Date(), opts: ClockOptions = {}): Promise<void> {
    await this.imports.purgeOldRows(now, opts);
  }

  // ───────────── 1. Programadas que llegan a su hora ─────────────

  private async launchDue(now: Date, scope: object) {
    // Sin casilla guardada (consentById y consentAt) no arranca nunca (R7): ni se mira.
    const due = await this.prisma.broadcast.findMany({
      // A4 · Cuenta sin pagar: la programada espera (sigue programada) y sale cuando pague.
      where: { status: 'SCHEDULED', scheduledAt: { lte: now }, consentById: { not: null }, consentAt: { not: null }, account: cuentaAlDia(now), ...scope },
      select: { id: true, accountId: true, createdById: true, scheduledAt: true },
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      take: PER_ROUND,
    });
    for (const b of due) {
      try {
        await this.settle(b, await this.lifecycle.launchScheduled(b.id, b.accountId));
      } catch (e) {
        this.logger.error(`No se pudo arrancar la difusión ${b.id}: ${(e as Error).name}`);
        await this.giveUpScheduled(b, now);
      }
    }
  }

  /**
   * Una programada cuyo arranque lanza una excepción inesperada se reintenta cada minuto, pero no para siempre: pasada 1 h
   * desde su hora se cancela (motivo `NOT_READY` en la auditoría; el enum no tiene uno propio). Condicionado a `SCHEDULED`.
   */
  private async giveUpScheduled(b: { id: string; accountId: string; createdById: string; scheduledAt: Date | null }, now: Date) {
    if (!b.scheduledAt || now.getTime() - b.scheduledAt.getTime() <= SCHEDULED_GIVE_UP_AFTER_MS) return;
    try {
      const moved = await this.prisma.broadcast.updateMany({ where: { id: b.id, accountId: b.accountId, status: 'SCHEDULED' }, data: { status: 'CANCELED', cancelReason: null } });
      if (!moved.count) return;
      await this.audit.logFor(b.accountId, null, 'broadcast.canceled', 'Broadcast', b.id, { previousStatus: 'SCHEDULED', automatic: true, reason: 'NOT_READY', createdById: b.createdById });
    } catch (e) {
      this.logger.error(`No se pudo cancelar la difusión ${b.id} que no arranca: ${(e as Error).name}`);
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
      }, { kind: 'AUTOMATION' });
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
      // R45: la audiencia pasó el tope de destinatarios al llegar la hora (el enum no tiene motivo para eso).
      const tooLarge = result.cause === 'OTHER' && result.missing.includes('AUDIENCE_TOO_LARGE');
      why = tooLarge ? 'AUDIENCE_TOO_LARGE' : result.cause === 'OTHER' ? 'NOT_READY' : result.cause;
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
      orderBy: [{ claimedAt: 'asc' }, { id: 'asc' }],
      take: PER_ROUND,
    });
    for (const row of rows) {
      try {
        await this.recoverRow(row, now);
      } catch (e) {
        this.logger.error(`No se pudo retomar la fila ${row.id} de la difusión ${row.broadcastId}: ${(e as Error).name}`);
      }
    }
  }

  private async recoverRow(row: Row, now: Date) {
    const { accountId, broadcastId } = row;
    const key = { id: row.id, claimToken: row.claimToken };
    const close = (closing: Closing) => this.sender.closeStalled(accountId, broadcastId, key, closing);
    const message = await this.inbox.broadcastMessageState(accountId, row.id);

    if (!message) {
      // Nunca se creó el mensaje: si la difusión sigue en curso la fila sale una sola vez; si ya no, se cierra cancelada.
      // Ya no se reintenta cuando la difusión lleva más de 24 h y NO avanza (ninguna fila enviada o fallida en las últimas
      // 24 h; los reclamos no cuentan): se cierra fallida con un motivo fijo. La regla es la misma que la de la difusión entera (A1).
      const broadcast = await this.prisma.broadcast.findFirst({ where: { id: broadcastId, accountId }, select: { status: true, startedAt: true } });
      if (broadcast?.status !== 'SENDING') await close({ status: 'CANCELED' });
      else if (broadcast.startedAt && now.getTime() - broadcast.startedAt.getTime() > GIVE_UP_AFTER_MS && !(await this.advancing(accountId, broadcastId, now))) await close({ status: 'FAILED', reason: REASON.SEND_FAILED });
      else await this.sender.releaseStalled(accountId, broadcastId, key);
      return;
    }
    if (await this.closeByMessage(accountId, message, close)) return;
    // `PENDING` sin identificador de Meta: no se sabe si salió. No se reenvía (podría llegar dos veces): R32.
    if (await this.inbox.failUnconfirmedBroadcastMessage(accountId, message.id, REASON.UNCONFIRMED)) {
      await close({ status: 'FAILED', reason: REASON.UNCONFIRMED, messageId: message.id });
      return;
    }
    // El cambio condicionado no tocó nada: el mensaje avanzó mientras tanto (Meta lo aceptó o lo rechazó). Se lee de nuevo y la
    // fila se cierra según el estado nuevo; si sigue sin saberse, se cierra «sin confirmar» igual (nunca se reenvía).
    const again = await this.inbox.broadcastMessageState(accountId, row.id);
    if (again && (await this.closeByMessage(accountId, again, close))) return;
    await close({ status: 'FAILED', reason: REASON.UNCONFIRMED, messageId: again?.id ?? message.id });
  }

  /** ¿Alguna fila de la difusión se envió o falló en las últimas 24 h? (reclamar no cuenta) */
  private async advancing(accountId: string, broadcastId: string, now: Date): Promise<boolean> {
    return (await this.prisma.broadcastRecipient.count({ where: { accountId, broadcastId, ...progressSince(new Date(now.getTime() - GIVE_UP_AFTER_MS)) } })) > 0;
  }

  /** Cierra la fila según el estado del mensaje si ya está decidido (aceptado o fallido). `false`: sigue a medias. */
  private async closeByMessage(_accountId: string, message: NonNullable<Awaited<ReturnType<InboxService['broadcastMessageState']>>>, close: (c: Closing) => Promise<boolean>): Promise<boolean> {
    if (message.status === 'SENT' || message.status === 'DELIVERED' || message.status === 'READ' || (message.status === 'PENDING' && message.externalId)) {
      await close({ status: 'SENT', messageId: message.id });
      return true;
    }
    if (message.status === 'FAILED') {
      const reason = message.error === REASON.UNCONFIRMED ? REASON.UNCONFIRMED : message.errorCode !== null ? REASON.REJECTED_BY_WHATSAPP : REASON.SEND_FAILED;
      await close({ status: 'FAILED', reason, ...(message.errorCode !== null && reason !== REASON.UNCONFIRMED ? { metaCode: message.errorCode } : {}), messageId: message.id });
      return true;
    }
    return false;
  }

  // ───────────── 3 y 4. Volver a encolar y cerrar ─────────────

  private async requeueAndFinish(now: Date, scope: object) {
    // Una difusión que empezó hace más de 24 h, aún tiene filas por salir y en las últimas 24 h NO envió ni falló ninguna fila
    // (reclamar y devolver no cuenta) no avanza (p. ej. la subida del archivo falla siempre de forma pasajera): sus filas pendientes pasan a fallidas con
    // un motivo fijo y se cierra. Una difusión sana que solo espera turno (otras salen antes) sigue avanzando y no se toca.
    const cutoff = new Date(now.getTime() - GIVE_UP_AFTER_MS);
    const expired = await this.prisma.broadcast.findMany({
      // A4 · Una difusión detenida por falta de pago no se da por fallida: ni mientras está bloqueada ni al pagar:
      // al pagar, `extendSubscription` reinicia su reloj (`startedAt`) y tiene un día completo para avanzar antes de darla por perdida.
      where: { status: 'SENDING', startedAt: { lt: cutoff }, recipients: { some: { status: 'PENDING' }, none: progressSince(cutoff) }, account: cuentaAlDia(now), ...scope },
      select: { id: true, accountId: true },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
      take: PER_ROUND,
    });
    for (const b of expired) {
      await this.each(b, 'vencer', async () => {
        await this.engine.failPending(b.accountId, b.id, REASON.SEND_FAILED);
        await this.engine.finishIfDone(b.id, b.accountId);
      });
    }

    const sending = await this.prisma.broadcast.findMany({
      where: { status: 'SENDING', recipients: { some: { status: 'PENDING' } }, account: cuentaAlDia(now), ...scope },
      select: { id: true, accountId: true },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
      take: PER_ROUND,
    });
    for (const b of sending) await this.each(b, 'encolar', () => this.engine.enqueue(b.id, b.accountId));

    const finishable = await this.prisma.broadcast.findMany({
      where: { status: 'SENDING', recipients: { none: { status: { in: ['PENDING', 'SENDING'] } } }, ...scope },
      select: { id: true, accountId: true },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
      take: PER_ROUND,
    });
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
