import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from '../inbox/inbox.service.js';
import { onDomain, type DomainEventEnvelope } from '../events/domain-events.js';
import { HIT_WINDOW, classify, summarize, type SuggestionStatus } from './suggestion-metrics.js';

export interface CreateSuggestionInput {
  text: string;
  model: string;
  source: 'BUTTON' | 'TRAINING';
  createdById?: string;
  /** Lo que la persona dijo con «Corregir» para que la IA rehiciera la propuesta. */
  correction?: string;
}

/** Intentos al guardar una propuesta cuando varias llegan a la vez al mismo chat (cada choque deja pasar a otra). */
const MAX_CREATE_ATTEMPTS = 4;

const STATUSES: SuggestionStatus[] = ['PENDING', 'SENT_AS_IS', 'EDITED', 'UNUSED', 'SUPERSEDED'];

/**
 * Lo que la IA propone y lo que la persona hizo con ello (plan ia-entrenamiento).
 * A lo sumo una propuesta pendiente por conversación (índice único parcial). La IA se entera de lo que se envió por el
 * evento `message.sent` y lee el texto con `InboxService`: este módulo no toca las tablas de la bandeja.
 */
@Injectable()
export class AiSuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
  ) {}

  /** Guarda la propuesta; la pendiente anterior, si la había, queda reemplazada. */
  async create(accountId: string, conversationId: string, input: CreateSuggestionInput) {
    const intento = () =>
      this.prisma.$transaction(async (tx) => {
        await tx.aiSuggestion.updateMany({ where: { accountId, conversationId, status: 'PENDING' }, data: { status: 'SUPERSEDED', resolvedAt: new Date() } });
        return tx.aiSuggestion.create({
          data: { accountId, conversationId, source: input.source, text: input.text, model: input.model, createdById: input.createdById ?? null, correction: input.correction ?? null },
        });
      });
    let suggestion;
    for (let n = 1; ; n++) {
      try {
        suggestion = await intento();
        break;
      } catch (err) {
        // Otra petición creó una pendiente justo entre el reemplazo y el alta: se vuelve a intentar.
        if ((err as { code?: string }).code !== 'P2002' || n >= MAX_CREATE_ATTEMPTS) throw err;
      }
    }
    await this.inbox.emitConversation(accountId, conversationId);
    return suggestion;
  }

  pending(accountId: string, conversationId: string) {
    return this.prisma.aiSuggestion.findFirst({ where: { accountId, conversationId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
  }

  /** La propuesta pendiente de un chat que esta persona puede ver (si no, 404). */
  async pendingForCurrentUser(conversationId: string) {
    const { accountId } = TenantContext.current();
    await this.inbox.get(conversationId);
    return this.pending(accountId, conversationId);
  }

  /** Los chats de esta persona con una propuesta de la IA esperando, para marcarlos en la lista (un asesor, solo los suyos). */
  async pendingConversationIds(): Promise<string[]> {
    const { accountId } = TenantContext.current();
    const rows = await this.prisma.aiSuggestion.findMany({ where: { accountId, status: 'PENDING' }, select: { conversationId: true }, orderBy: { createdAt: 'desc' }, take: 500 });
    return this.inbox.visibleIds(rows.map((r) => r.conversationId));
  }

  /** La persona descarta la propuesta pendiente: queda «no usada». */
  async discard(conversationId: string) {
    const { accountId, userId } = TenantContext.current();
    await this.inbox.get(conversationId);
    const res = await this.prisma.aiSuggestion.updateMany({
      where: { accountId, conversationId, status: 'PENDING' },
      data: { status: 'UNUSED', resolvedAt: new Date(), resolvedById: userId },
    });
    if (res.count) await this.inbox.emitConversation(accountId, conversationId);
  }

  /** El cliente volvió a escribir: lo propuesto antes ya no responde al último mensaje. */
  @OnEvent(onDomain('message.received'))
  async onReceived(e: DomainEventEnvelope<{ conversationId: string }>) {
    const { conversationId } = e.payload;
    const res = await this.prisma.aiSuggestion.updateMany({
      where: { accountId: e.accountId, conversationId, status: 'PENDING' },
      data: { status: 'SUPERSEDED', resolvedAt: new Date() },
    });
    if (res.count) await this.inbox.emitConversation(e.accountId, conversationId);
  }

  /** Una persona envió un mensaje: si había una propuesta pendiente en ese chat, se mide contra lo que envió. */
  @OnEvent(onDomain('message.sent'))
  async onSent(e: DomainEventEnvelope<{ conversationId: string; messageId: string; senderType: string; userId?: string }>) {
    if (e.payload.senderType !== 'USER') return;
    const message = await this.inbox.messageForSystem(e.accountId, e.payload.messageId);
    if (!message || message.type !== 'TEXT' || !message.body || message.conversationId !== e.payload.conversationId) return;
    // Un mensaje programado o de difusión no es la respuesta que la persona le dio a la propuesta.
    if (message.clientId?.startsWith('sm:') || message.clientId?.startsWith('bc:')) return;
    const pending = await this.pending(e.accountId, e.payload.conversationId);
    if (!pending) return;
    const outcome = classify(pending.text, message.body);
    // Solo gana una resolución: si otra llegó antes, la fila ya no está pendiente y no se toca.
    const res = await this.prisma.aiSuggestion.updateMany({
      where: { id: pending.id, status: 'PENDING' },
      data: { status: outcome.status, similarity: outcome.similarity, finalText: message.body, messageId: message.id, resolvedAt: new Date(), resolvedById: e.payload.userId ?? null },
    });
    if (res.count) await this.inbox.emitConversation(e.accountId, e.payload.conversationId);
  }

  /** Acierto de las últimas propuestas resueltas y reparto por estado. */
  async stats(accountId: string) {
    const [rows, grouped] = await Promise.all([
      this.prisma.aiSuggestion.findMany({
        where: { accountId, status: { not: 'PENDING' } },
        orderBy: { resolvedAt: 'desc' },
        take: HIT_WINDOW,
        select: { status: true, similarity: true },
      }),
      this.prisma.aiSuggestion.groupBy({ by: ['status'], where: { accountId }, _count: { _all: true } }),
    ]);
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<SuggestionStatus, number>;
    for (const g of grouped) counts[g.status as SuggestionStatus] = g._count._all;
    return { ...summarize(rows as { status: SuggestionStatus; similarity: number | null }[]), windowSize: HIT_WINDOW, counts };
  }
}
