import { api } from "@/lib/api/client";
import type { ConversationDetail, ConversationListItem, InboxCounts, InboxFilters, Message, MessageTemplate, QuickReply, TemplateSyncResult } from "../types";

export type SendInput =
  | { type: "TEXT"; body: string }
  | { type: "NOTE"; body: string }
  /** `name` y `body` solo sirven para pintar el mensaje al instante: no se envían al servidor. */
  | { type: "TEMPLATE"; templateId: string; values: Record<string, string>; name: string; body: string };

export const inboxService = {
  list: (filters: InboxFilters & { cursor?: string }) =>
    api.get<{ items: ConversationListItem[]; nextCursor: string | null }>("/conversations", { query: { ...filters } }),
  counts: () => api.get<InboxCounts>("/conversations/counts"),
  get: (id: string) => api.get<ConversationDetail>(`/conversations/${id}`),
  messages: (id: string, before?: string) => api.get<Message[]>(`/conversations/${id}/messages`, { query: { before } }),
  send: (id: string, input: SendInput) =>
    api.post<Message>(`/conversations/${id}/messages`, input.type === "TEMPLATE" ? { type: input.type, templateId: input.templateId, values: input.values } : input),
  markRead: (id: string) => api.post<void>(`/conversations/${id}/read`),
  markUnread: (id: string) => api.post<void>(`/conversations/${id}/unread`),
  setPinned: (id: string, pinned: boolean) => (pinned ? api.put<void>(`/conversations/${id}/pin`) : api.delete<void>(`/conversations/${id}/pin`)),
  setStatus: (id: string, status: "OPEN" | "RESOLVED") => api.patch<ConversationListItem>(`/conversations/${id}/status`, { status }),
  setAi: (id: string, enabled: boolean) => api.patch<ConversationListItem>(`/conversations/${id}/ai`, { enabled }),
  assign: (id: string, userId: string | null) => api.patch<ConversationListItem>(`/conversations/${id}/assignee`, { userId }),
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
