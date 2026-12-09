import { api } from "@/lib/api/client";
import type { ContactListItem, ContactProfile, ExportColumnKey, ImportMapping, ImportPreview, ImportSummary, Person, PersonGender } from "../types";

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
  /** Descarga la lista en Excel o CSV con los datos elegidos. Con `ids` va solo lo elegido; sin ellos, todo lo que coincide con los filtros. */
  exportar: (input: { columns: ExportColumnKey[]; format: "xlsx" | "csv"; ids?: string[]; search?: string; tagId?: string; ownerId?: string }) => api.postFile("/contacts/export", input),
  /** Paso 1 de la carga: lee el archivo y propone las columnas. No guarda nada. */
  previsualizarArchivo: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post<ImportPreview>("/contacts/import/preview", form);
  },
  /** Paso 2: crea los contactos con las columnas elegidas. */
  importar: (file: File, options: { mapping: ImportMapping; tagId?: string }) => {
    const form = new FormData();
    form.append("options", JSON.stringify(options));
    form.append("file", file);
    return api.post<ImportSummary>("/contacts/import", form);
  },
  tags: () => api.get<{ id: string; name: string; color: string; category: string | null }[]>("/tags"),
  tag: (personId: string, tagId: string) => api.post(`/tags/persons/${personId}/${tagId}`),
  untag: (personId: string, tagId: string) => api.delete(`/tags/persons/${personId}/${tagId}`),
};
