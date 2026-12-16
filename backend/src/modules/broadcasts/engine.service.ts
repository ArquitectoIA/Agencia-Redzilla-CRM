import { Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, Optional, UnprocessableEntityException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { InboxService } from '../inbox/inbox.service.js';
import type { BroadcastMedia } from '../inbox/inbox.types.js';
import { MetaApiError } from '../channels/adapters/whatsapp-template-api.js';
import { BROADCASTS_QUEUE, BROADCAST_ENGINE_OPTIONS, type EngineOptions } from './engine.constants.js';
import { Limiter, Pacer } from './engine.limits.js';
import { BroadcastCountersService } from './counters.service.js';
import { tell } from './live-notice.js';
import { estaBloqueada } from '../tenancy/cuenta-bloqueada.js';
import { BroadcastSenderService, type ClaimedRow, type SendContext } from './sender.service.js';

export interface BroadcastJob {
  broadcastId: string;
  accountId: string;
}

export interface RunResult {
  /** `skipped`: la difusión no está en `SENDING` (cancelada, terminada...). */
  state: 'skipped' | 'drained' | 'stopped';
  claimed: number;
  finished: boolean;
}

/**
 * ¿La subida del archivo de la cabecera falló de un modo que repetirla no arregla? Definitivo: el archivo ya no está (o no es
 * válido) y Meta lo rechazó con 400, 404, 413 o 415. Pasajero: todo lo demás, también 401 y 403 (un token o permiso del
 * momento, que se arregla solo o al reconectar), 408, 422, 429, 5xx, red o algo desconocido.
 * El almacenamiento convierte cualquier fallo de lectura en `NotFoundException`; `ENOENT` se admite por si llega sin convertir.
 */
/** Rechazos de Meta que repetir no arregla: petición mal formada, archivo inexistente, demasiado grande o de tipo no admitido. */
const DEFINITIVE_UPLOAD_STATUSES: ReadonlySet<number> = new Set([400, 404, 413, 415]);

export function isDefinitiveUploadFailure(e: unknown): boolean {
  if (e instanceof NotFoundException || e instanceof UnprocessableEntityException) return true;
  if ((e as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return true;
  if (e instanceof MetaApiError && e.status !== undefined) return DEFINITIVE_UPLOAD_STATUSES.has(e.status);
  return false;
}

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };
const MEDIA_FAILED = 'no se pudo subir el archivo de la cabecera a WhatsApp';

/**
 * Motor de envío: un trabajo de la cola `broadcasts` por difusión. Reclama filas `PENDING` en grupos, las envía con
 * `sender` (con tope de envíos a la vez y ritmo, compartidos por todo el proceso) y, cuando no queda nada por reclamar,
 * cierra la difusión a `FINISHED`. La verdad vive en las filas: si el trabajo se pierde, el reloj (T11, R16) lo vuelve a poner.
 */
@Injectable()
export class BroadcastEngineService implements OnModuleDestroy {
  private readonly logger = new Logger(BroadcastEngineService.name);
  private readonly limiter: Limiter;
  private readonly pacer: Pacer;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly sender: BroadcastSenderService,
    @InjectQueue(BROADCASTS_QUEUE) private readonly queue: Queue<BroadcastJob>,
    @Inject(BROADCAST_ENGINE_OPTIONS) private readonly options: EngineOptions,
    @Optional() private readonly counters?: BroadcastCountersService,
  ) {
    this.limiter = new Limiter(options.sendConcurrency);
    this.pacer = new Pacer(options.sendsPerSecond);
  }

  onModuleDestroy() {
    this.stopping = true;
  }

  /** Pone en la cola el trabajo de una difusión. Un solo trabajo por difusión: si ya hay uno, no se repite (R16). */
  async enqueue(broadcastId: string, accountId: string): Promise<void> {
    await this.queue.add('run', { broadcastId, accountId }, {
      jobId: `broadcast-${broadcastId}`,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: true,
      removeOnFail: true,
    });
  }

  /** El cuerpo del trabajo: reclama y envía hasta que no queden filas por reclamar. */
  async run(broadcastId: string, accountId: string): Promise<RunResult> {
    if (!broadcastId?.trim() || !accountId?.trim()) return { state: 'skipped', claimed: 0, finished: false };
    const broadcast = await this.prisma.broadcast.findFirst({
      where: { id: broadcastId, accountId },
      select: { id: true, name: true, channelId: true, templateName: true, templateLanguage: true, status: true, media: true },
    });
    if (!broadcast || broadcast.status !== 'SENDING') return { state: 'skipped', claimed: 0, finished: false };

    if (await estaBloqueada(this.prisma, accountId)) return { state: 'stopped', claimed: 0, finished: false }; // A4 · cuenta sin pagar: ni siquiera se sube el archivo
    const media = await this.mediaFor(accountId, broadcast);
    if (media === 'FAILED') return { state: 'drained', claimed: 0, finished: await this.finishIfDone(broadcastId, accountId) };

    const ctx: SendContext = { accountId, broadcast: { id: broadcast.id, name: broadcast.name, channelId: broadcast.channelId, templateName: broadcast.templateName, templateLanguage: broadcast.templateLanguage }, ...(media ? { media } : {}) };
    const tally: Record<string, number> = {};
    let claimed = 0;
    let state: RunResult['state'] = 'drained';
    for (;;) {
      if (this.stopping) { state = 'stopped'; break; }
      // A4 · Cuenta sin pagar: se detiene aquí. Las filas que faltan siguen pendientes y salen cuando pague.
      if (await estaBloqueada(this.prisma, accountId)) { state = 'stopped'; break; }
      const group = await this.claimUntilSettled(broadcastId, accountId);
      if (!group.length) break;
      claimed += group.length;
      const outcomes = await Promise.all(
        group.map((row) =>
          this.limiter.run(async () => {
            // Con el servidor parando no se espera turno: el `sender` ve el apagado y devuelve la fila a `PENDING`.
            if (!this.stopping) await this.pacer.wait();
            return this.sender.send(ctx, row, () => this.stopping);
          }),
        ),
      );
      for (const o of outcomes) tally[o] = (tally[o] ?? 0) + 1;
    }
    const finished = state === 'drained' ? await this.finishIfDone(broadcastId, accountId) : false;
    // R6: solo identificadores y cantidades.
    this.logger.log(`Difusión ${broadcastId}: ${claimed} filas reclamadas ${JSON.stringify(tally)}${finished ? ', terminada' : ''}`);
    return { state, claimed, finished };
  }

  /**
   * `SKIP LOCKED` puede devolver un reclamo vacío aunque queden filas `PENDING` (otro reclamo las tiene bloqueadas un
   * instante, p. ej. el reloj de T11). Un reclamo vacío solo cuenta como «ya no hay» si de verdad no queda ninguna `PENDING`.
   */
  private async claimUntilSettled(broadcastId: string, accountId: string): Promise<ClaimedRow[]> {
    for (let attempt = 0; attempt < 100; attempt++) {
      const group = await this.claim(broadcastId, accountId, this.options.claimSize);
      if (group.length || this.stopping) return group;
      const left = await this.prisma.broadcastRecipient.count({ where: { broadcastId, accountId, status: 'PENDING' } });
      const stillSending = left > 0 && (await this.prisma.broadcast.count({ where: { id: broadcastId, accountId, status: 'SENDING' } })) > 0;
      if (!stillSending) return [];
      await new Promise((r) => setTimeout(r, 50));
    }
    return [];
  }

  /**
   * Reclamo atómico (R12, R13): una sola sentencia que elige filas `PENDING` con `FOR UPDATE SKIP LOCKED` y las pasa a
   * `SENDING` con la marca de este reclamo, solo si la difusión sigue `SENDING`. Dos reclamos a la vez nunca toman la misma fila.
   */
  async claim(broadcastId: string, accountId: string, size: number): Promise<ClaimedRow[]> {
    const token = randomUUID();
    // La selección va en un CTE MATERIALIZED: con `IN (SELECT ... LIMIT ... SKIP LOCKED)` Postgres puede volver a ejecutar la
    // subconsulta por cada fila y tomar MÁS filas de las pedidas (se vio en las pruebas). Materializada, se ejecuta una vez.
    const rows = await this.prisma.$queryRaw<{ id: string; personId: string; conversationId: string | null; values: unknown }[]>(Prisma.sql`
      WITH picked AS MATERIALIZED (
        SELECT c."id" FROM "BroadcastRecipient" c
        WHERE c."broadcastId" = ${broadcastId} AND c."accountId" = ${accountId} AND c."status" = 'PENDING'
          AND EXISTS (SELECT 1 FROM "Broadcast" b WHERE b."id" = ${broadcastId} AND b."accountId" = ${accountId} AND b."status" = 'SENDING')
        ORDER BY c."id"
        LIMIT ${size}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "BroadcastRecipient" AS r
      SET "status" = 'SENDING', "claimToken" = ${token}, "claimedAt" = now()
      FROM picked
      WHERE r."id" = picked."id" AND r."accountId" = ${accountId} AND r."broadcastId" = ${broadcastId}
      RETURNING r."id", r."personId", r."conversationId", r."values"`);
    return rows.map((r) => ({ id: r.id, personId: r.personId, conversationId: r.conversationId, values: (r.values ?? {}) as Record<string, string>, claimToken: token }));
  }

  /** R15: `FINISHED` solo desde `SENDING` y solo si no queda ninguna fila por salir o saliendo. Nunca pisa un `CANCELED`. */
  async finishIfDone(broadcastId: string, accountId: string): Promise<boolean> {
    const done = await this.prisma.$executeRaw`
      UPDATE "Broadcast" SET "status" = 'FINISHED', "finishedAt" = now(), "updatedAt" = now()
      WHERE "id" = ${broadcastId} AND "accountId" = ${accountId} AND "status" = 'SENDING'
        AND NOT EXISTS (SELECT 1 FROM "BroadcastRecipient" r WHERE r."broadcastId" = ${broadcastId} AND r."accountId" = ${accountId} AND r."status" IN ('PENDING', 'SENDING'))`;
    if (done > 0) await this.recountAfterFinish(accountId, broadcastId);
    return done > 0;
  }

  /** Al terminar se recuenta desde las filas (R19). Si falla, no cambia el resultado: el recuento de cada hora lo repite. */
  private async recountAfterFinish(accountId: string, broadcastId: string) {
    try {
      await this.counters?.recount(accountId, broadcastId);
    } catch (e) {
      this.logger.error(`No se pudo recontar la difusión ${broadcastId} al terminar: ${(e as Error).name}`);
      // Sin recuento no hay aviso del recuento: se avisa igual, ya con el estado FINISHED (los números, los de las sumas).
      tell(this.counters, accountId, broadcastId);
    }
  }

  /**
   * R34: el archivo de la cabecera se sube a Meta una sola vez, al empezar, y su identificador queda en la difusión para
   * los demás trabajos. Solo si la difusión lleva archivo (la plantilla lo pide). Si el archivo ya no sirve (se borró o no
   * es válido) no hay forma de enviar: las filas pendientes quedan `FAILED` con ese motivo. Un fallo pasajero se relanza
   * y la cola reintenta.
   */
  private async mediaFor(accountId: string, b: { id: string; channelId: string; media: Prisma.JsonValue }): Promise<BroadcastMedia | 'FAILED' | undefined> {
    const stored = b.media as { fileId?: string; handle?: string; kind?: BroadcastMedia['kind']; mimeType?: string; fileName?: string } | null;
    if (!stored?.fileId) return undefined;
    if (stored.handle && stored.kind && stored.mimeType && stored.fileName) return { handle: stored.handle, kind: stored.kind, mimeType: stored.mimeType, fileName: stored.fileName };
    try {
      const uploaded = await this.inbox.uploadBroadcastMedia(accountId, b.channelId, stored.fileId);
      // Solo escribe quien llega primero: con dos trabajos a la vez todos los mensajes llevan el identificador del ganador.
      await this.prisma.$executeRaw`
        UPDATE "Broadcast" SET "media" = ${JSON.stringify({ fileId: stored.fileId, ...uploaded })}::jsonb
        WHERE "id" = ${b.id} AND "accountId" = ${accountId} AND "status" = 'SENDING' AND ("media"->>'handle') IS NULL`;
      const winner = await this.prisma.broadcast.findFirst({ where: { id: b.id, accountId }, select: { media: true } });
      const w = winner?.media as { handle?: string; kind?: BroadcastMedia['kind']; mimeType?: string; fileName?: string } | null;
      return w?.handle && w.kind && w.mimeType && w.fileName ? { handle: w.handle, kind: w.kind, mimeType: w.mimeType, fileName: w.fileName } : uploaded;
    } catch (e) {
      if (!isDefinitiveUploadFailure(e)) throw e;
      await this.failPending(accountId, b.id, MEDIA_FAILED);
      return 'FAILED';
    }
  }

  /**
   * Pasa a `FAILED` (con un motivo fijo) las filas `PENDING` de una difusión `SENDING` y devuelve cuántas. Mismo orden de
   * bloqueo que `cancel`: primero la difusión (`Broadcast`), después sus filas.
   */
  async failPending(accountId: string, broadcastId: string, reason: string): Promise<number> {
    const failed = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.broadcast.updateMany({ where: { id: broadcastId, accountId, status: 'SENDING' }, data: { updatedAt: new Date() } });
      if (!locked.count) return 0;
      const moved = await tx.broadcastRecipient.updateMany({ where: { broadcastId, accountId, status: 'PENDING' }, data: { status: 'FAILED', failedAt: new Date(), reason } });
      if (moved.count) await tx.broadcast.updateMany({ where: { id: broadcastId, accountId }, data: { pendingCount: { decrement: moved.count }, failedCount: { increment: moved.count } } });
      return moved.count;
    }, TX_OPTIONS);
    if (failed) tell(this.counters, accountId, broadcastId);
    return failed;
  }
}
