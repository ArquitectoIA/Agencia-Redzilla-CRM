import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import type { BroadcastMedia } from '../inbox/inbox.types.js';
import { BROADCAST_NOTICE, tell, type BroadcastNotice } from './live-notice.js';

/** Margen de la transacción de cierre: dos escrituras cortas, pero con el grupo de conexiones ocupado puede esperar. */
const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

/** Motivos internos de fallo. Viven solo en la fila del destinatario (R6): no se muestran ni van a los registros. */
export const REASON = {
  OPTED_OUT_OR_BLOCKED: 'baja o bloqueo después de empezar',
  NO_IDENTIFIER: 'sin identificador de WhatsApp después de empezar',
  PERSON_GONE: 'la persona ya no está disponible (fusionada o borrada)',
  CHAT_GONE: 'el contacto o el canal ya no existen',
  /** El texto libre de Meta puede llevar datos de la persona: en la fila va este motivo fijo y el código aparte (R6). */
  REJECTED_BY_WHATSAPP: 'rechazado por WhatsApp',
  /** Fallo sin código de Meta (no llegó a Meta): también un motivo fijo, sin el texto del error. */
  SEND_FAILED: 'no se pudo enviar',
  /** Fila colgada tras un corte cuyo mensaje quedó a medias: no se sabe si Meta lo recibió y no se reenvía (R32). */
  UNCONFIRMED: 'sin confirmar tras un corte',
} as const;

/** Una fila ya reclamada: solo quien tiene su `claimToken` puede cerrarla (R12). */
export interface ClaimedRow {
  id: string;
  personId: string;
  conversationId: string | null;
  values: Record<string, string>;
  claimToken: string;
}

/** Lo que el sender necesita saber de la difusión; se lee una vez por trabajo. */
export interface SendContext {
  accountId: string;
  broadcast: { id: string; name: string; channelId: string; templateName: string; templateLanguage: string };
  media?: BroadcastMedia;
}

/**
 * - SENT / FAILED / CANCELED: la fila quedó cerrada por este trabajo.
 * - PENDING: Meta aún no responde por esa llave (R30): la fila se queda `SENDING`, sin cerrar.
 * - RELEASED: el servidor se apaga; la fila vuelve a `PENDING` sin haberse enviado.
 * - LOST: la fila ya no era de este reclamo (otro la cerró o la retomó); no se toca.
 * - ERROR: fallo inesperado; la fila se queda `SENDING` y el reloj la retoma.
 */
export type SendOutcome = 'SENT' | 'FAILED' | 'CANCELED' | 'PENDING' | 'RELEASED' | 'LOST' | 'ERROR';

export type Closing =
  | { status: 'SENT'; messageId: string }
  | { status: 'FAILED'; reason: string; metaCode?: number; messageId?: string }
  | { status: 'CANCELED' };

/**
 * Envía a un destinatario ya reclamado y anota el resultado. Toda escritura sobre la fila es condicional a
 * «sigue `SENDING` y con mi marca» (R12): un contador solo suma si ese cierre cambió la fila.
 */
@Injectable()
export class BroadcastSenderService {
  private readonly logger = new Logger(BroadcastSenderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly identity: IdentityService,
    @Optional() @Inject(BROADCAST_NOTICE) private readonly notice?: BroadcastNotice,
  ) {}

  async send(ctx: SendContext, row: ClaimedRow, shouldStop: () => boolean = () => false): Promise<SendOutcome> {
    const { accountId, broadcast } = ctx;
    try {
      if (shouldStop()) {
        // Apagado: si la difusión ya no está en curso (la cancelaron mientras la fila esperaba) no tiene sentido devolverla a
        // `PENDING`: se cierra cancelada, con el cierre normal (baja `pending` una sola vez).
        const alive = await this.prisma.broadcast.findFirst({ where: { id: broadcast.id, accountId }, select: { status: true } });
        if (alive?.status !== 'SENDING') return await this.finish(ctx, row, { status: 'CANCELED' });
        return (await this.release(accountId, broadcast.id, row)) ? 'RELEASED' : 'LOST';
      }

      // R13: antes de cada fila se vuelve a mirar el estado de la difusión.
      const current = await this.prisma.broadcast.findFirst({ where: { id: broadcast.id, accountId }, select: { status: true } });
      if (current?.status !== 'SENDING') return await this.finish(ctx, row, { status: 'CANCELED' });

      // R14: baja o bloqueo posteriores al arranque.
      const [state] = await this.identity.sendability(accountId, [row.personId]);
      if (!state) return await this.finish(ctx, row, { status: 'FAILED', reason: REASON.PERSON_GONE });
      if (state.optedOut || state.blocked) return await this.finish(ctx, row, { status: 'FAILED', reason: REASON.OPTED_OUT_OR_BLOCKED });
      if (!state.hasIdentifier) return await this.finish(ctx, row, { status: 'FAILED', reason: REASON.NO_IDENTIFIER });

      // R31: el chat se guarda en la fila antes de enviar y se reutiliza en cada reintento.
      let conversationId = row.conversationId;
      if (!conversationId) {
        conversationId = await this.inbox.ensureQuietConversation(accountId, row.personId, broadcast.channelId);
        const saved = await this.prisma.broadcastRecipient.updateMany({
          where: { id: row.id, accountId, broadcastId: broadcast.id, status: 'SENDING', claimToken: row.claimToken },
          data: { conversationId },
        });
        if (!saved.count) return 'LOST';
      }

      const result = await this.inbox.sendTemplateForBroadcast(accountId, {
        conversationId,
        template: { name: broadcast.templateName, language: broadcast.templateLanguage },
        values: row.values,
        ...(ctx.media ? { media: ctx.media } : {}),
        broadcast: { id: broadcast.id, name: broadcast.name },
        clientId: `bc:${row.id}`,
      });
      if (result.status === 'PENDING') return 'PENDING'; // R30
      if (result.status === 'SENT') return await this.finish(ctx, row, { status: 'SENT', messageId: result.messageId });
      return await this.finish(ctx, row, { status: 'FAILED', reason: result.errorCode !== undefined ? REASON.REJECTED_BY_WHATSAPP : REASON.SEND_FAILED, ...(result.errorCode !== undefined ? { metaCode: result.errorCode } : {}), ...(result.messageId ? { messageId: result.messageId } : {}) });
    } catch (e) {
      let error = e;
      if (e instanceof NotFoundException) {
        try {
          return await this.finish(ctx, row, { status: 'FAILED', reason: REASON.CHAT_GONE });
        } catch (closing) {
          error = closing; // el cierre también falló: la fila queda `SENDING` y el reloj la retoma
        }
      }
      // R6: nunca el mensaje del error (puede llevar datos de la persona): solo el tipo y los identificadores.
      this.logger.error(`Envío interrumpido (difusión ${broadcast.id}, fila ${row.id}): ${(error as Error).name}`);
      return 'ERROR';
    }
  }

  private async finish(ctx: SendContext, row: ClaimedRow, closing: Closing): Promise<SendOutcome> {
    const closed = await this.close(ctx.accountId, ctx.broadcast.id, row, closing);
    return closed ? closing.status : 'LOST';
  }

  /**
   * Cierre atómico y condicionado: «si sigue `SENDING` y con mi marca». Si cierra, el contador `pending` baja una vez, y
   * `sent` o `failed` suben solo si la fecha estaba vacía (R18b: un estado de Meta pudo ponerla y sumarla antes).
   */
  private async close(accountId: string, broadcastId: string, row: Pick<ClaimedRow, 'id'> & { claimToken: string | null }, closing: Closing): Promise<boolean> {
    const where = { id: row.id, accountId, broadcastId, status: 'SENDING' as const, claimToken: row.claimToken };
    const closed = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      let changed = false;
      let firstDate = false;
      if (closing.status === 'CANCELED') {
        changed = (await tx.broadcastRecipient.updateMany({ where, data: { status: 'CANCELED' } })).count > 0;
      } else if (closing.status === 'SENT') {
        const first = await tx.broadcastRecipient.updateMany({ where: { ...where, sentAt: null }, data: { status: 'SENT', sentAt: now, messageId: closing.messageId } });
        firstDate = first.count > 0;
        changed = firstDate || (await tx.broadcastRecipient.updateMany({ where: { ...where, sentAt: { not: null } }, data: { status: 'SENT', messageId: closing.messageId } })).count > 0;
      } else {
        const data = { status: 'FAILED' as const, reason: closing.reason.slice(0, 500), ...(closing.metaCode !== undefined ? { metaCode: closing.metaCode } : {}), ...(closing.messageId ? { messageId: closing.messageId } : {}) };
        const first = await tx.broadcastRecipient.updateMany({ where: { ...where, failedAt: null }, data: { ...data, failedAt: now } });
        firstDate = first.count > 0;
        changed = firstDate || (await tx.broadcastRecipient.updateMany({ where: { ...where, failedAt: { not: null } }, data })).count > 0;
      }
      if (!changed) return false;
      await tx.broadcast.updateMany({
        where: { id: broadcastId, accountId },
        data: {
          ...(firstDate && closing.status === 'SENT' ? { sentCount: { increment: 1 } } : {}),
          ...(firstDate && closing.status === 'FAILED' ? { failedCount: { increment: 1 } } : {}),
        },
      });
      // Los pendientes nunca bajan de cero, aunque alguien haya alterado el número: el recuento lo corrige después.
      await tx.broadcast.updateMany({ where: { id: broadcastId, accountId, pendingCount: { gt: 0 } }, data: { pendingCount: { decrement: 1 } } });
      return true;
    }, TX_OPTIONS);
    if (closed) tell(this.notice, accountId, broadcastId); // aviso en vivo: lo limita y filtra `counters.notify`
    return closed;
  }

  /** Para el reloj (T11): cierra una fila colgada con la misma condición y los mismos contadores que el cierre del envío. */
  closeStalled(accountId: string, broadcastId: string, row: Pick<ClaimedRow, 'id'> & { claimToken: string | null }, closing: Closing): Promise<boolean> {
    return this.close(accountId, broadcastId, row, closing);
  }

  /** Para el reloj (T11): una fila colgada sin mensaje vuelve a `PENDING` (solo si sigue `SENDING` con esa marca). */
  releaseStalled(accountId: string, broadcastId: string, row: Pick<ClaimedRow, 'id'> & { claimToken: string | null }): Promise<boolean> {
    return this.release(accountId, broadcastId, row);
  }

  /** Devuelve una fila reclamada que no llegó a enviarse. */
  private async release(accountId: string, broadcastId: string, row: Pick<ClaimedRow, 'id'> & { claimToken: string | null }): Promise<boolean> {
    const released = await this.prisma.broadcastRecipient.updateMany({
      where: { id: row.id, accountId, broadcastId, status: 'SENDING', claimToken: row.claimToken },
      data: { status: 'PENDING', claimToken: null, claimedAt: null },
    });
    return released.count > 0;
  }
}
