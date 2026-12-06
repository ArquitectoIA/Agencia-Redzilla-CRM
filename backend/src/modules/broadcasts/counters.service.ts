import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import { IdentityService } from '../identity/identity.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { DIFUSION_VENTANA_MS, MESSAGE_STATUS_EVENT, type MessageStatusEvent } from '../inbox/inbox.types.js';
import { UsersService } from '../users/users.service.js';
import { counterSelect, countersOf, percentagesOf, viewersOf } from './counters.view.js';
import { REASON } from './sender.service.js';

/** Margen de las transacciones de contadores: escrituras cortas, pero con el grupo de conexiones ocupado puede esperar. */
const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };
/** Como mucho un aviso en vivo por difusión en este tiempo (R4, M36). */
export const NOTIFY_EVERY_MS = 1_000;
/** Cuánto después de terminar se sigue recontando cada hora (R19). */
export const RECOUNT_FOR_MS = 7 * 24 * 3_600_000;
const RECOUNT_CHUNK = 1_000;
/** Cuántas difusiones repasa una vuelta del recuento, y cuánto puede durar. */
const RECOUNT_BATCH = 500;
export const RECOUNT_LIMIT_MS = 50_000;
/** Las terminadas hace menos de 48 h se repasan cada hora; las más viejas, una vez al día. */
export const RECOUNT_HOT_MS = 48 * 3_600_000;
export const RECOUNT_HOT_EVERY_MS = 55 * 60_000;
export const RECOUNT_COLD_EVERY_MS = 23 * 3_600_000;

type Dates = 'sentAt' | 'deliveredAt' | 'readAt' | 'failedAt' | 'repliedAt';
const COUNTER_OF: Record<Dates, 'sentCount' | 'deliveredCount' | 'readCount' | 'failedCount' | 'repliedCount'> = {
  sentAt: 'sentCount',
  deliveredAt: 'deliveredCount',
  readAt: 'readCount',
  failedAt: 'failedCount',
  repliedAt: 'repliedCount',
};
/** Qué fechas implica cada estado que informa Meta: entregado implica enviado, y visto implica entregado y enviado. */
const DATES_OF = {
  SENT: ['sentAt'],
  DELIVERED: ['sentAt', 'deliveredAt'],
  READ: ['sentAt', 'deliveredAt', 'readAt'],
  FAILED: ['failedAt'],
} as const satisfies Record<MessageStatusEvent['status'], readonly Dates[]>;

interface MessageReceivedPayload {
  messageId: string;
  personId: string;
  broadcastId?: string;
}

/**
 * Suma en la difusión lo que Meta va informando (T12). Cada contador solo sube cuando una fecha de la fila pasaba de vacía
 * a llena, en la misma transacción (R18): un estado repetido, fuera de orden o simultáneo no suma dos veces. La fila se busca
 * por el destinatario que trae el aviso (R17), siempre con la cuenta y la difusión (R5). Los números se recuentan desde las
 * filas al terminar y cada hora durante 7 días (R19). R6: nada de teléfonos, nombres ni el texto de error de Meta.
 */
@Injectable()
export class BroadcastCountersService implements OnModuleDestroy {
  private readonly logger = new Logger(BroadcastCountersService.name);
  private readonly notices = new Map<string, { lastAt: number; timer?: NodeJS.Timeout }>();
  private closed = false;
  /** Igual que el reloj: `BROADCASTS_CLOCK_ENABLED` apaga el recuento automático de cada hora. */
  enabled: () => boolean = () => env().BROADCASTS_CLOCK_ENABLED;

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly identity: IdentityService,
    private readonly users: UsersService,
    private readonly realtime: RealtimeService,
  ) {}

  onModuleDestroy() {
    this.closed = true;
    for (const n of this.notices.values()) if (n.timer) clearTimeout(n.timer);
    this.notices.clear();
  }

  // ───────────── Estados de Meta ─────────────

  @OnEvent(MESSAGE_STATUS_EVENT)
  async onStatus(event: MessageStatusEvent): Promise<void> {
    try {
      await this.applyStatus(event);
    } catch (e) {
      this.logger.error(`No se pudo sumar un estado de la difusión ${event?.broadcastId}: ${(e as Error).name}`);
    }
  }

  /** Aplica un estado de un destinatario. Devuelve si cambió algún contador. */
  async applyStatus(e: MessageStatusEvent): Promise<boolean> {
    const { accountId, broadcastId, recipientId, status } = e;
    const now = new Date();
    const where = { id: recipientId, accountId, broadcastId };
    const changed = await this.prisma.$transaction(async (tx) => {
      const inc: Prisma.BroadcastUpdateManyMutationInput = {};
      for (const date of DATES_OF[status]) {
        const set = await tx.broadcastRecipient.updateMany({ where: { ...where, [date]: null }, data: { [date]: now } });
        if (set.count) inc[COUNTER_OF[date]] = { increment: 1 };
      }
      if (status === 'FAILED') {
        // Un fallo informado después de «enviado»: la fila pasa a fallida y sigue contando en enviados (R18b). Código y motivo fijo.
        await tx.broadcastRecipient.updateMany({
          where: { ...where, status: 'SENT' },
          data: { status: 'FAILED', reason: e.errorCode !== undefined ? REASON.REJECTED_BY_WHATSAPP : REASON.SEND_FAILED, ...(e.errorCode !== undefined ? { metaCode: e.errorCode } : {}) },
        });
      }
      if (!Object.keys(inc).length) return false;
      await tx.broadcast.updateMany({ where: { id: broadcastId, accountId }, data: inc });
      return true;
    }, TX_OPTIONS);
    if (changed) this.notify(accountId, broadcastId);
    return changed;
  }

  // ───────────── Respuestas ─────────────

  @OnEvent(onDomain('message.received'))
  async onReceived(event: DomainEventEnvelope<MessageReceivedPayload>): Promise<void> {
    const { broadcastId, personId, messageId } = event.payload;
    if (!broadcastId) return;
    try {
      await this.applyReply({ accountId: event.accountId, broadcastId, personId, messageId });
    } catch (e) {
      this.logger.error(`No se pudo sumar una respuesta de la difusión ${broadcastId}: ${(e as Error).name}`);
    }
  }

  /**
   * Una respuesta cuenta una sola vez por destinatario, solo si llegó dentro de los 7 días siguientes a la creación del mensaje
   * de difusión (R36) y si el contacto no está bloqueado (R22). La difusión es la que trae el aviso: la última de la persona (R21).
   */
  async applyReply(r: { accountId: string; broadcastId: string; personId: string; messageId: string }): Promise<boolean> {
    const { accountId, broadcastId, personId, messageId } = r;
    const row = await this.prisma.broadcastRecipient.findFirst({ where: { accountId, broadcastId, personId }, select: { id: true, repliedAt: true } });
    if (!row || row.repliedAt) return false;
    const [sent] = await this.inbox.messageStatuses(accountId, [row.id]);
    const replyAt = await this.inbox.messageCreatedAt(accountId, messageId);
    if (!sent || !replyAt) return false;
    const elapsed = replyAt.getTime() - sent.createdAt.getTime();
    if (elapsed < 0 || elapsed >= DIFUSION_VENTANA_MS) return false;
    const [state] = await this.identity.sendability(accountId, [personId]);
    if (!state || state.blocked) return false;
    const counted = await this.prisma.$transaction(async (tx) => {
      const set = await tx.broadcastRecipient.updateMany({ where: { id: row.id, accountId, broadcastId, repliedAt: null }, data: { repliedAt: replyAt } });
      if (!set.count) return false;
      await tx.broadcast.updateMany({ where: { id: broadcastId, accountId }, data: { repliedCount: { increment: 1 } } });
      return true;
    }, TX_OPTIONS);
    if (counted) this.notify(accountId, broadcastId);
    return counted;
  }

  // ───────────── Recuento ─────────────

  /**
   * Reconstruye las fechas de cada fila desde el estado actual de su mensaje (R19) y recalcula los seis números y los
   * pendientes desde las filas (R18). Corrige cualquier suma perdida o alterada. Solo cuenta filas de esta difusión y cuenta.
   */
  async recount(accountId: string, broadcastId: string): Promise<void> {
    const rows = await this.prisma.broadcastRecipient.findMany({
      where: { accountId, broadcastId },
      select: { id: true, status: true, sentAt: true, deliveredAt: true, readAt: true, failedAt: true },
    });
    const now = new Date();
    for (let i = 0; i < rows.length; i += RECOUNT_CHUNK) {
      const part = rows.slice(i, i + RECOUNT_CHUNK);
      const byId = new Map(part.map((r) => [r.id, r]));
      for (const m of await this.inbox.messageStatuses(accountId, part.map((r) => r.id))) {
        const row = byId.get(m.recipientId);
        if (!row) continue;
        const implied: Dates[] = m.status === 'READ' ? [...DATES_OF.READ] : m.status === 'DELIVERED' ? [...DATES_OF.DELIVERED] : m.status === 'FAILED' ? ['failedAt'] : m.status === 'SENT' || (m.status === 'PENDING' && m.externalId) ? ['sentAt'] : [];
        for (const date of implied) {
          if (row[date as 'sentAt'] === null) await this.prisma.broadcastRecipient.updateMany({ where: { id: row.id, accountId, broadcastId, [date]: null }, data: { [date]: now } });
        }
        // `sentAt` se conserva aunque el mensaje haya terminado fallido (R18b); la fila sí pasa a fallida.
        if (m.status === 'FAILED' && row.status === 'SENT') {
          await this.prisma.broadcastRecipient.updateMany({ where: { id: row.id, accountId, broadcastId, status: 'SENT' }, data: { status: 'FAILED', reason: m.errorCode !== null ? REASON.REJECTED_BY_WHATSAPP : REASON.SEND_FAILED, ...(m.errorCode !== null ? { metaCode: m.errorCode } : {}) } });
        }
      }
    }
    await this.prisma.$transaction(async (tx) => {
      // Primero se toma la fila de la difusión: los avisos que llegan a la vez esperan, y el conteo siguiente ya los ve.
      await tx.$queryRaw`SELECT "id" FROM "Broadcast" WHERE "id" = ${broadcastId} AND "accountId" = ${accountId} FOR UPDATE`;
      await tx.$executeRaw`
        UPDATE "Broadcast" b SET
          "recipientsCount" = agg."total", "pendingCount" = agg."pending", "sentCount" = agg."sent", "deliveredCount" = agg."delivered",
          "readCount" = agg."read", "failedCount" = agg."failed", "repliedCount" = agg."replied", "updatedAt" = now()
        FROM (
          SELECT count(*)::int AS "total",
            (count(*) FILTER (WHERE r."status" IN ('PENDING', 'SENDING')))::int AS "pending",
            count(r."sentAt")::int AS "sent", count(r."deliveredAt")::int AS "delivered", count(r."readAt")::int AS "read",
            count(r."failedAt")::int AS "failed", count(r."repliedAt")::int AS "replied"
          FROM "BroadcastRecipient" r WHERE r."broadcastId" = ${broadcastId} AND r."accountId" = ${accountId}
        ) agg
        WHERE b."id" = ${broadcastId} AND b."accountId" = ${accountId}`;
    }, TX_OPTIONS);
    this.notify(accountId, broadcastId);
  }

  /** Cada hora: recuenta las difusiones terminadas (o canceladas) de los últimos 7 días. Idempotente: varios procesos no estorban. */
  @Cron('0 * * * *')
  async recountHourly(): Promise<void> {
    if (!this.enabled()) return;
    await this.recountRecent();
  }

  /** Plazo de una vuelta del recuento (igual que el del reloj): pasado, lo que falte espera a la siguiente. */
  recountLimitMs = RECOUNT_LIMIT_MS;
  private recounting = false;

  /**
   * Sin columna nueva, `updatedAt` hace de cursor: el recuento lo reescribe, así que lo recién repasado queda al final del
   * orden y, con más de 500 candidatas, cada vuelta sigue donde la anterior (nunca se repasan siempre las mismas). Las de las
   * últimas 48 h se repasan cada hora; las más viejas (hasta 7 días) una vez al día; las que una suma de Meta tocó hace menos
   * de 55 minutos se saltan (esa suma ya es transaccional). Otro proceso que repase la misma difusión la deja fuera de la
   * consulta del primero en cuanto escribe; si coinciden, el recuento es idempotente y toma el candado de la fila.
   */
  async recountRecent(now = new Date(), opts: { accountIds?: string[] } = {}): Promise<number> {
    if (this.recounting) return 0; // la vuelta anterior sigue en curso en este proceso
    this.recounting = true;
    try {
      const at = (ms: number) => new Date(now.getTime() - ms);
      const within = (ms: number) => [{ status: 'FINISHED' as const, finishedAt: { gt: at(ms) } }, { status: 'CANCELED' as const, startedAt: { gt: at(ms) } }];
      const due = await this.prisma.broadcast.findMany({
        where: {
          ...(opts.accountIds ? { accountId: { in: opts.accountIds } } : {}),
          AND: [{ OR: within(RECOUNT_FOR_MS) }, { OR: [{ OR: within(RECOUNT_HOT_MS), updatedAt: { lt: at(RECOUNT_HOT_EVERY_MS) } }, { updatedAt: { lt: at(RECOUNT_COLD_EVERY_MS) } }] }],
        },
        select: { id: true, accountId: true },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        take: RECOUNT_BATCH,
      });
      const deadline = Date.now() + this.recountLimitMs;
      let done = 0;
      for (const [i, b] of due.entries()) {
        if (i > 0 && Date.now() > deadline) break;
        try {
          await this.recount(b.accountId, b.id);
          done++;
        } catch (e) {
          this.logger.error(`No se pudo recontar la difusión ${b.id}: ${(e as Error).name}`);
          // Si no, seguiría siendo la más antigua por `updatedAt` y saldría siempre la primera, quitando el turno a las demás.
          await this.prisma.broadcast.updateMany({ where: { id: b.id, accountId: b.accountId }, data: { updatedAt: new Date() } }).catch(() => undefined);
        }
      }
      return done;
    } finally {
      this.recounting = false;
    }
  }

  // ───────────── Aviso en vivo ─────────────

  /**
   * `broadcast.updated`, como mucho una vez por segundo por difusión: el primero sale al momento y lo que llegue en el
   * segundo siguiente se junta en un solo aviso al final (siempre con los números del momento de enviar).
   */
  notify(accountId: string, broadcastId: string, now = Date.now()): void {
    if (this.closed) return;
    const state = this.notices.get(broadcastId) ?? { lastAt: 0 };
    this.notices.set(broadcastId, state);
    if (state.timer) return; // ya hay uno en espera: llevará los números más nuevos
    const wait = state.lastAt + NOTIFY_EVERY_MS - now;
    if (wait <= 0) {
      state.lastAt = now;
      void this.emit(accountId, broadcastId);
      return;
    }
    state.timer = setTimeout(() => {
      state.timer = undefined;
      state.lastAt = Date.now();
      void this.emit(accountId, broadcastId);
    }, wait);
    state.timer.unref?.();
  }

  /** Lee la difusión (sus contadores, no sus filas) y avisa a quien puede verla (R4). Un fallo aquí nunca llega a quien suma. */
  private async emit(accountId: string, broadcastId: string): Promise<void> {
    try {
      const b = await this.prisma.broadcast.findFirst({ where: { id: broadcastId, accountId }, select: { id: true, status: true, createdById: true, ...counterSelect } });
      if (!b) return;
      const counters = countersOf(b);
      const payload = { id: b.id, status: b.status, counters, percentages: percentagesOf(counters) };
      for (const userId of viewersOf(await this.users.membersWithBroadcastAccess(accountId), b.createdById)) this.realtime.toUser(userId, 'broadcast.updated', payload);
    } catch (e) {
      this.logger.error(`No se pudo avisar la difusión ${broadcastId}: ${(e as Error).name}`);
    }
  }
}
