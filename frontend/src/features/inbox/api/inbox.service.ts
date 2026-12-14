import { api } from "@/lib/api/client";
import type { ArchivoDeBiblioteca } from "../lib/biblioteca";
import type { ResultadoDeReenvio } from "../lib/reenviar";
import type { StickerDeCuenta } from "../lib/stickers";
import type { FlujoElegible, Recordatorio, SiguienteMensaje, ConversationDetail, ConversationListItem, DuracionSilencio, InboxCounts, InboxFilters, Message, CandidatoDeDireccion, LugarGuardado, MessageTemplate, QuickReply, ResultadoBloqueo, TemplateManagement, TemplateSyncResult } from "../types";

/** Los datos de la plantilla viajan como texto junto al archivo (si lo hay). */
function formulario(datos: unknown, archivo?: File | null) {
  const form = new FormData();
  if (datos !== undefined) form.set("data", JSON.stringify(datos));
  if (archivo) form.set("file", archivo, archivo.name);
  return form;
}

/** `clientId` identifica ESTE envío: si se repite (reintento tras un corte), el servidor no manda otro mensaje. */
export type SendInput =
  | { type: "TEXT"; body: string; clientId?: string; replyToMessageId?: string }
  | { type: "NOTE"; body: string; clientId?: string }
  /** Un lugar en el mapa: coordenadas y, si se escribieron, el nombre y la dirección que se muestran en el mensaje. */
  | { type: "LOCATION"; latitude: number; longitude: number; name?: string; address?: string; clientId?: string }
  /** `name` y `body` solo sirven para pintar el mensaje al instante: no se envían al servidor. */
  | { type: "TEMPLATE"; templateId: string; values: Record<string, string>; name: string; body: string; buttons?: string[]; clientId?: string; /** Archivo del encabezado elegido para este envío. */ archivo?: File | null };

export const inboxService = {
  list: (filters: InboxFilters & { cursor?: string }) =>
    api.get<{ items: ConversationListItem[]; nextCursor: string | null }>("/conversations", { query: { ...filters } }),
  counts: () => api.get<InboxCounts>("/conversations/counts"),
  /** Cuántos chats tiene cada etiqueta, por id de etiqueta. */
  countsByTag: () => api.get<Record<string, number>>("/conversations/counts/tags"),
  /** Chats abiertos que tiene cada asesor, por id de usuario (los que no tienen ninguno no salen). */
  countsByAssignee: () => api.get<Record<string, number>>("/conversations/counts/assignees"),
  get: (id: string) => api.get<ConversationDetail>(`/conversations/${id}`),
  messages: (id: string, before?: string) => api.get<Message[]>(`/conversations/${id}/messages`, { query: { before } }),
  send: (id: string, input: SendInput) => {
    if (input.type !== "TEMPLATE") return api.post<Message>(`/conversations/${id}/messages`, input);
    const datos = { templateId: input.templateId, values: input.values, clientId: input.clientId };
    // Con archivo elegido para este envío, los datos viajan junto a él.
    return input.archivo ? api.post<Message>(`/conversations/${id}/template-messages`, formulario(datos, input.archivo)) : api.post<Message>(`/conversations/${id}/messages`, { type: input.type, ...datos });
  },
  /** Envía un archivo a la persona: el archivo va tal cual en el cuerpo; el nombre y el pie viajan codificados en cabeceras. */
  sendFile: (id: string, file: File, opts: { caption?: string; clientId: string; notaDeVoz?: boolean; onProgress?: (fraccion: number) => void; signal?: AbortSignal }) =>
    api.upload<Message>(`/conversations/${id}/attachments`, file, {
      headers: {
        "x-file-name": encodeURIComponent(file.name),
        "x-client-id": opts.clientId,
        ...(opts.caption ? { "x-caption": encodeURIComponent(opts.caption) } : {}),
        // Una grabación del micrófono: el servidor la convierte en nota de voz de WhatsApp.
        ...(opts.notaDeVoz ? { "x-voice-note": "1" } : {}),
      },
      onProgress: opts.onProgress,
      signal: opts.signal,
    }),
  /** Los archivos de la biblioteca de la cuenta, los más nuevos primero. */
  library: () => api.get<ArchivoDeBiblioteca[]>("/library"),
  /** Guarda un archivo en la biblioteca sin enviarlo a nadie (el archivo va tal cual en el cuerpo; el nombre, en una cabecera). */
  uploadToLibrary: (file: File, opts: { onProgress?: (fraccion: number) => void; signal?: AbortSignal } = {}) =>
    api.upload<ArchivoDeBiblioteca>("/library", file, { headers: { "x-file-name": encodeURIComponent(file.name) }, onProgress: opts.onProgress, signal: opts.signal }),
  /** La miniatura de una imagen de la biblioteca (se pide con la sesión). */
  libraryFile: (id: string) => api.blob(`/library/${id}/file`),
  deleteFromLibrary: (id: string) => api.delete<{ ok: true }>(`/library/${id}`),
  /** Envía a la conversación un archivo de la biblioteca, sin volver a subirlo. */
  sendFromLibrary: (conversationId: string, input: { fileId: string; caption?: string; clientId: string }) => api.post<Message>(`/conversations/${conversationId}/library-messages`, input),
  /** Los stickers de la cuenta (WebP), los más nuevos primero. */
  stickers: () => api.get<StickerDeCuenta[]>("/stickers"),
  uploadSticker: (file: File) => api.upload<StickerDeCuenta>("/stickers", file, { headers: { "x-file-name": encodeURIComponent(file.name) } }),
  /** Guarda en los stickers de la cuenta el de un mensaje del chat. `yaEstaba`: ya se había guardado antes. */
  saveStickerFromMessage: (input: { conversationId: string; messageId: string }) => api.post<StickerDeCuenta & { yaEstaba: boolean }>("/stickers/from-message", input),
  deleteSticker: (id: string) => api.delete<{ ok: true }>(`/stickers/${id}`),
  /** La miniatura de un sticker de la cuenta (se pide con la sesión). */
  stickerFile: (id: string) => api.blob(`/stickers/${id}/file`),
  /** Envía a la conversación un sticker de la cuenta, sin volver a subirlo. */
  sendSticker: (conversationId: string, input: { stickerId: string; clientId: string }) => api.post<Message>(`/conversations/${conversationId}/sticker-messages`, input),
  /** Reenvía mensajes de este chat a otros. Cada chat de destino responde por separado; `clientId` evita duplicar si se repite la petición. */
  forward: (conversationId: string, input: { messageIds: string[]; destinationIds: string[]; clientId: string }) =>
    api.post<{ results: ResultadoDeReenvio[] }>(`/conversations/${conversationId}/forward`, input),
  /** Imagen o sticker de un mensaje recibido (el servidor la pide a WhatsApp en el momento). */
  media: (id: string, messageId: string) => api.blob(`/conversations/${id}/messages/${messageId}/media`),
  /** Reacciona con un emoji al mensaje; `null` quita la reacción. Devuelve las reacciones que quedan. */
  react: (id: string, messageId: string, emoji: string | null) => api.put<NonNullable<Message["reactions"]>>(`/conversations/${id}/messages/${messageId}/reaction`, { emoji }),
  /** Destaca (`true`) o quita el destacado (`false`) de un mensaje: aparece en «Mensajes destacados» de la hoja de vida. */
  star: (id: string, messageId: string, starred: boolean) => api.put<{ id: string; starred: boolean }>(`/contacts/conversations/${id}/messages/${messageId}/star`, { starred }),
  markRead: (id: string) => api.post<void>(`/conversations/${id}/read`),
  markUnread: (id: string) => api.post<void>(`/conversations/${id}/unread`),
  setPinned: (id: string, pinned: boolean) => (pinned ? api.put<void>(`/conversations/${id}/pin`) : api.delete<void>(`/conversations/${id}/pin`)),
  /** Silencia el chat para esta persona (8 horas, 1 semana o siempre); `null` le devuelve el sonido. */
  setMuted: (id: string, duration: DuracionSilencio | null) => (duration ? api.put<void>(`/conversations/${id}/mute`, typeof duration === "object" ? duration : { duration }) : api.delete<void>(`/conversations/${id}/mute`)),
  setFavorite: (id: string, favorite: boolean) => (favorite ? api.put<void>(`/conversations/${id}/favorite`) : api.delete<void>(`/conversations/${id}/favorite`)),
  countFavorites: () => api.get<{ count: number }>("/conversations/counts/favorites"),
  /** Guarda el borrador de respuesta de esta persona; un texto vacío lo borra. */
  setDraft: (id: string, text: string) => api.put<void>(`/conversations/${id}/draft`, { text }),
  /** Bloquea o desbloquea a la persona de la conversación (en el CRM y, si se puede, en el canal). */
  setBlocked: (id: string, blocked: boolean) => api.put<ResultadoBloqueo>(`/conversations/${id}/block`, { blocked }),
  /** Flujos activos que se pueden elegir en un recordatorio. */
  reminderFlows: () => api.get<FlujoElegible[]>("/reminders/flows"),
  firstContactFlows: (id: string) => api.get<FlujoElegible[]>(`/conversations/${id}/first-contact/flows`),
  startFirstContactFlow: (id: string, flowId: string) => api.post<{ ok: true }>(`/conversations/${id}/first-contact/flows/${flowId}`),
  reminders: (id: string) => api.get<Recordatorio[]>(`/conversations/${id}/reminders`),
  createReminder: (id: string, input: { runAt: string } & ({ kind: "FLOW"; automationId: string } | { kind: "TEMPLATE"; templateId: string })) => api.post<Recordatorio>(`/conversations/${id}/reminders`, input),
  cancelReminder: (id: string, reminderId: string) => api.delete<void>(`/conversations/${id}/reminders/${reminderId}`),
  /** El texto programado de este chat (o nada). */
  nextMessage: async (id: string) => (await api.get<SiguienteMensaje | null>(`/conversations/${id}/next-message`)) ?? null,
  scheduleNextMessage: (id: string, input: { body: string; runAt: string }) => api.put<SiguienteMensaje>(`/conversations/${id}/next-message`, input),
  cancelNextMessage: (id: string) => api.delete<void>(`/conversations/${id}/next-message`),
  setArchived: (id: string, archived: boolean) => (archived ? api.put<void>(`/conversations/${id}/archive`) : api.delete<void>(`/conversations/${id}/archive`)),
  clearChat: (id: string) => api.post<{ ok: boolean }>(`/conversations/${id}/clear`),
  /** «Eliminar chat»: lo vacía y lo saca de la bandeja (el contacto sigue en Contactos). */
  deleteChat: (id: string) => api.delete<{ ok: boolean }>(`/conversations/${id}`),
  setAi: (id: string, enabled: boolean) => api.patch<ConversationListItem>(`/conversations/${id}/ai`, { enabled }),
  assign: (id: string, userId: string | null) => api.patch<ConversationListItem>(`/conversations/${id}/assignee`, { userId }),
  searchPlaces: (input: { address: string; city: string }) => api.post<CandidatoDeDireccion[]>("/places/search", input),
  savedPlaces: () => api.get<LugarGuardado[]>("/saved-places"),
  createSavedPlace: (input: { name: string; latitude: number; longitude: number; address?: string }) => api.post<LugarGuardado>("/saved-places", input),
  deleteSavedPlace: (id: string) => api.delete<void>(`/saved-places/${id}`),
  quickReplies: () => api.get<QuickReply[]>("/quick-replies"),
  createQuickReply: (input: { shortcut: string; content: string }) => api.post<QuickReply>("/quick-replies", input),
  updateQuickReply: (id: string, input: { shortcut?: string; content?: string }) => api.patch<QuickReply>(`/quick-replies/${id}`, input),
  deleteQuickReply: (id: string) => api.delete<void>(`/quick-replies/${id}`),
  useQuickReply: (id: string) => api.post<void>(`/quick-replies/${id}/use`),
  templates: () => api.get<MessageTemplate[]>("/templates"),
  syncTemplates: () => api.post<TemplateSyncResult>("/templates/sync"),
  templateManagement: () => api.get<TemplateManagement>("/templates/management"),
  createTemplate: (datos: unknown, archivo?: File | null) => api.post<MessageTemplate>("/templates", formulario(datos, archivo)),
  updateTemplate: (id: string, datos: unknown, archivo?: File | null) => api.patch<MessageTemplate>(`/templates/${id}`, formulario(datos, archivo)),
  deleteTemplate: (id: string) => api.delete<void>(`/templates/${id}`),
  templateUsage: (id: string) => api.get<{ automations: number; reminders: number }>(`/templates/${id}/usage`),
  setTemplateMedia: (id: string, archivo: File) => api.put<MessageTemplate>(`/templates/${id}/media`, formulario(undefined, archivo)),
  removeTemplateMedia: (id: string) => api.delete<MessageTemplate>(`/templates/${id}/media`),
  templateMedia: (id: string) => api.blob(`/templates/${id}/media`),
  conversationTemplates: (id: string) => api.get<MessageTemplate[]>(`/conversations/${id}/templates`),
  correct: (id: string, feedback: string, asLesson: boolean) => api.post<{ id: string; text: string; model: string | null; lessonCreated?: boolean }>(`/ai/conversations/${id}/correct`, { feedback, asLesson }),
  suggest: (id: string) => api.post<{ id: string | null; text: string; model: string | null }>(`/ai/conversations/${id}/suggest`),
  /** La propuesta de la IA que espera en este chat (vacío si no hay). */
  propuestaIa: (id: string) => api.get<{ id?: string; text?: string; model?: string; source?: "BUTTON" | "TRAINING" }>(`/ai/conversations/${id}/suggestion`),
  /** Los chats con una propuesta de la IA esperando (la lista los marca). */
  propuestasPendientes: () => api.get<{ conversationIds: string[] }>("/ai/suggestions/pending"),
  descartarPropuestaIa: (id: string) => api.delete<void>(`/ai/conversations/${id}/suggestion`),
  summarize: (id: string) => api.post<{ summary: string }>(`/ai/conversations/${id}/summarize`),
};
