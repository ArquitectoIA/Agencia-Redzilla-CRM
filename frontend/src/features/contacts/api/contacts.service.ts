import { api } from "@/lib/api/client";
import type { ContactListItem, ContactProfile, Person, PersonGender } from "../types";

export const contactsService = {
  list: (q: { search?: string; tagId?: string; ownerId?: string; cursor?: string; take?: number }) =>
    api.get<{ items: ContactListItem[]; nextCursor: string | null }>("/contacts", { query: q }),
  profile: (id: string) => api.get<ContactProfile>(`/contacts/${id}`),
  create: (input: { firstName?: string; lastName?: string; gender?: PersonGender; phone?: string; email?: string }) => api.post<{ personId: string; created: boolean }>("/contacts", input),
  update: (id: string, data: Partial<Pick<Person, "name" | "city" | "language" | "ownerId">>) => api.patch<Person>(`/contacts/${id}`, data),
  addNote: (id: string, body: string, pinned?: boolean, conversationId?: string) => api.post(`/contacts/${id}/notes`, { body, pinned, conversationId }),
  removeNote: (id: string, noteId: string, conversationId?: string) => api.delete(`/contacts/${id}/notes/${noteId}`, conversationId ? { query: { conversationId } } : undefined),
  /** Elimina contactos de verdad, con todo lo suyo. Solo quien gestiona el equipo. */
  removeMany: (ids: string[]) => api.post<{ deleted: number }>("/contacts/delete", { ids }),
  optOut: (id: string) => api.post(`/contacts/${id}/opt-out`),
  resolveSuggestion: (suggestionId: string, accept: boolean) => api.post(`/contacts/suggestions/${suggestionId}`, { accept }),
  tags: () => api.get<{ id: string; name: string; color: string; category: string | null }[]>("/tags"),
  tag: (personId: string, tagId: string) => api.post(`/tags/persons/${personId}/${tagId}`),
  untag: (personId: string, tagId: string) => api.delete(`/tags/persons/${personId}/${tagId}`),
};
