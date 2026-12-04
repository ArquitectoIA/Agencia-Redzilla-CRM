import { api } from "@/lib/api/client";
import type { FlujoElegible, Recordatorio, ConversationDetail, ConversationListItem, InboxCounts, InboxFilters, Message, MessageTemplate, QuickReply, ResultadoBloqueo, TemplateSyncResult, VistaGuardada } from "../types";

/** `clientId` identifica ESTE envío: si se repite (reintento tras un corte), el servidor no manda otro mensaje. */
export type SendInput =
  | { type: "TEXT"; body: string; clientId?: string; replyToMessageId?: string }
  | { type: "NOTE"; body: string; clientId?: string }
  /** `name` y `body` solo sirven para pintar el mensaje al instante: no se envían al servidor. */
  | { type: "TEMPLATE"; templateId: string; values: Record<string, string>; name: string; body: string; buttons?: string[]; clientId?: string };

export const inboxService = {
  list: (filters: InboxFilters & { cursor?: string }) =>
    api.get<{ items: ConversationListItem[]; nextCursor: string | null }>("/conversations", { query: { ...filters } }),
  counts: () => api.get<InboxCounts>("/conversations/counts"),
  /** Cuántos chats tiene cada etiqueta, por id de etiqueta. */
  countsByTag: () => api.get<Record<string, number>>("/conversations/counts/tags"),
  get: (id: string) => api.get<ConversationDetail>(`/conversations/${id}`),
  messages: (id: string, before?: string) => api.get<Message[]>(`/conversations/${id}/messages`, { query: { before } }),
  send: (id: string, input: SendInput) =>
    api.post<Message>(`/conversations/${id}/messages`, input.type === "TEMPLATE" ? { type: input.type, templateId: input.templateId, values: input.values, clientId: input.clientId } : input),
  /** Envía un archivo a la persona: el archivo va tal cual en el cuerpo; el nombre y el pie viajan codificados en cabeceras. */
  sendFile: (id: string, file: File, opts: { caption?: string; clientId: string; onProgress?: (fraccion: number) => void; signal?: AbortSignal }) =>
    api.upload<Message>(`/conversations/${id}/attachments`, file, {
      headers: { "x-file-name": encodeURIComponent(file.name), "x-client-id": opts.clientId, ...(opts.caption ? { "x-caption": encodeURIComponent(opts.caption) } : {}) },
      onProgress: opts.onProgress,
      signal: opts.signal,
    }),
  /** Imagen o sticker de un mensaje recibido (el servidor la pide a WhatsApp en el momento). */
  media: (id: string, messageId: string) => api.blob(`/conversations/${id}/messages/${messageId}/media`),
  /** Reacciona con un emoji al mensaje; `null` quita la reacción. Devuelve las reacciones que quedan. */
  react: (id: string, messageId: string, emoji: string | null) => api.put<NonNullable<Message["reactions"]>>(`/conversations/${id}/messages/${messageId}/reaction`, { emoji }),
  markRead: (id: string) => api.post<void>(`/conversations/${id}/read`),
  markUnread: (id: string) => api.post<void>(`/conversations/${id}/unread`),
  setPinned: (id: string, pinned: boolean) => (pinned ? api.put<void>(`/conversations/${id}/pin`) : api.delete<void>(`/conversations/${id}/pin`)),
  /** Guarda el borrador de respuesta de esta persona; un texto vacío lo borra. */
  setDraft: (id: string, text: string) => api.put<void>(`/conversations/${id}/draft`, { text }),
  /** Bloquea o desbloquea a la persona de la conversación (en el CRM y, si se puede, en el canal). */
  setBlocked: (id: string, blocked: boolean) => api.put<ResultadoBloqueo>(`/conversations/${id}/block`, { blocked }),
  /** Flujos activos que se pueden elegir en un recordatorio. */
  reminderFlows: () => api.get<FlujoElegible[]>("/reminders/flows"),
  reminders: (id: string) => api.get<Recordatorio[]>(`/conversations/${id}/reminders`),
  createReminder: (id: string, input: { runAt: string } & ({ kind: "FLOW"; automationId: string } | { kind: "TEMPLATE"; templateId: string })) => api.post<Recordatorio>(`/conversations/${id}/reminders`, input),
  cancelReminder: (id: string, reminderId: string) => api.delete<void>(`/conversations/${id}/reminders/${reminderId}`),
  setArchived: (id: string, archived: boolean) => (archived ? api.put<void>(`/conversations/${id}/archive`) : api.delete<void>(`/conversations/${id}/archive`)),
  setStatus: (id: string, status: "OPEN" | "RESOLVED") => api.patch<ConversationListItem>(`/conversations/${id}/status`, { status }),
  setAi: (id: string, enabled: boolean) => api.patch<ConversationListItem>(`/conversations/${id}/ai`, { enabled }),
  assign: (id: string, userId: string | null) => api.patch<ConversationListItem>(`/conversations/${id}/assignee`, { userId }),
  vistasGuardadas: () => api.get<VistaGuardada[]>("/saved-views"),
  guardarVista: (input: { name: string; query: string }) => api.post<VistaGuardada>("/saved-views", input),
  borrarVista: (id: string) => api.delete<void>(`/saved-views/${id}`),
  quickReplies: () => api.get<QuickReply[]>("/quick-replies"),
  createQuickReply: (input: { shortcut: string; content: string }) => api.post<QuickReply>("/quick-replies", input),
  updateQuickReply: (id: string, input: { shortcut?: string; content?: string }) => api.patch<QuickReply>(`/quick-replies/${id}`, input),
  deleteQuickReply: (id: string) => api.delete<void>(`/quick-replies/${id}`),
  useQuickReply: (id: string) => api.post<void>(`/quick-replies/${id}/use`),
  templates: () => api.get<MessageTemplate[]>("/templates"),
  syncTemplates: () => api.post<TemplateSyncResult>("/templates/sync"),
  conversationTemplates: (id: string) => api.get<MessageTemplate[]>(`/conversations/${id}/templates`),
  suggest: (id: string) => api.post<{ text: string; model: string | null }>(`/ai/conversations/${id}/suggest`),
  summarize: (id: string) => api.post<{ summary: string }>(`/ai/conversations/${id}/summarize`),
  simulateInbound: (input: { channelId: string; phone?: string; name?: string; text: string; fromAd?: { headline: string } }) =>
    api.post<{ accepted: boolean }>("/dev/simulate/inbound", input),
};
