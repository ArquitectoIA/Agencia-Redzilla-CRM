import { api, type AvanceDescarga } from "@/lib/api/client";
import type { AvanceExportacion, BillingOverview, BillingPlan, PersonChange, ImportCheck, Transfer, ImportBatch, CallDirection, CallOutcome, MensajeDestacado, PersonMedia, ContactSource, BulkAction, ContactFilters, ContactStats, ContactListItem, ContactProfile, ExportColumnKey, ExportMedia, ImportMapping, ImportPreview, ImportSummary, Person, PersonGender, PersonSource, PersonStatus } from "../types";

/** Los filtros como van en la URL de la lista (las listas, separadas por comas). */
/** Un día (AAAA-MM-DD) como instante: el inicio o el final de ese día en la hora de quien mira. */
/** Fecha y hora elegidas (AAAA-MM-DDTHH:mm, en la hora de quien mira) como instante. */
const instante = (v: string) => new Date(v).toISOString();
const dates = (f: Partial<ContactFilters>) => (f.from || f.to ? { dateField: f.dateField ?? "created", from: f.from ? instante(f.from) : undefined, to: f.to ? instante(f.to) : undefined } : {});

const filterQuery = (f: Partial<ContactFilters>) => ({
  ...dates(f),
  channelId: f.channelId || undefined,
  followUp: f.followUp ? "true" : undefined,
  search: f.search || undefined,
  tagIds: f.tagIds?.length ? f.tagIds.join(",") : undefined,
  tagMode: f.tagIds && f.tagIds.length > 1 ? f.tagMode : undefined,
  statuses: f.statuses?.length ? f.statuses.join(",") : undefined,
  sources: f.sources?.length ? f.sources.join(",") : undefined,
  ownerIds: f.ownerIds?.length ? f.ownerIds.join(",") : undefined,
});
/** Los mismos filtros dentro de un cuerpo JSON. */
export const filterBody = (f: Partial<ContactFilters>) => ({
  ...dates(f),
  followUp: f.followUp || undefined,
  channelId: f.channelId || undefined,
  search: f.search || undefined,
  tagIds: f.tagIds?.length ? f.tagIds : undefined,
  tagMode: f.tagIds && f.tagIds.length > 1 ? f.tagMode : undefined,
  statuses: f.statuses?.length ? f.statuses : undefined,
  sources: f.sources?.length ? f.sources : undefined,
  ownerIds: f.ownerIds?.length ? f.ownerIds : undefined,
});

export const contactsService = {
  /** El chat de un contacto para abrirlo; si todavía no tiene ninguno, se deja uno vacío (en el canal pedido, si se pide). */
  openChat: (personId: string, channelId?: string) => api.post<{ conversationId: string }>("/conversations/open", { personId, channelId }),
  list: (filters: Partial<ContactFilters> & { take?: number }, cursor?: string) =>
    api.get<{ items: ContactListItem[]; nextCursor: string | null; total: number | null }>("/contacts", { query: { ...filterQuery(filters), cursor, take: filters.take } }),
  plantilla: () => api.postFile("/contacts/import/template"),
  /** Revisa el archivo con las columnas elegidas sin crear nada. */
  revisarArchivo: (file: File, options: { mapping: ImportMapping; country?: string }) => {
    const form = new FormData();
    form.append("file", file);
    form.append("options", JSON.stringify(options));
    return api.post<ImportCheck>("/contacts/import/check", form);
  },
  historial: () => api.get<Transfer[]>("/contacts/transfers"),
  ultimaCarga: () => api.get<ImportBatch | null>("/contacts/imports/recent"),
  deshacerCarga: (id: string) => api.post<{ deleted: number; kept: number }>(`/contacts/imports/${id}/undo`, {}),
  stats: (channelId?: string) => api.get<ContactStats>("/contacts/stats", { query: { channelId: channelId || undefined } }),
  /** Acción sobre varios contactos: los elegidos (`ids`) o todos los que coinciden con los filtros (`filter`). */
  bulk: (target: { ids: string[] } | { filter: Partial<ContactFilters> }, action: BulkAction) =>
    api.post<{ matched: number; changed: number }>("/contacts/bulk", "ids" in target ? { ids: target.ids, action } : { filter: filterBody(target.filter), action }),
  profile: (id: string) => api.get<ContactProfile>(`/contacts/${id}`),
  create: (input: { firstName?: string; lastName?: string; gender?: PersonGender; phone?: string; email?: string; channelId?: string }) => api.post<{ personId: string; created: boolean }>("/contacts", input),
  update: (id: string, data: Partial<Pick<Person, "name" | "city" | "language" | "ownerId">> & { status?: PersonStatus; assigneeIds?: string[]; followUp?: boolean; customFields?: Record<string, unknown> }) => api.patch<Person>(`/contacts/${id}`, data),
  logCall: (id: string, body: { direction: CallDirection; outcome: CallOutcome; durationSec?: number; notes?: string; calledAt?: string }) => api.post(`/contacts/${id}/calls`, body),
  updateCall: (id: string, callId: string, body: { outcome: CallOutcome; durationSec?: number; notes?: string }) => api.patch(`/contacts/${id}/calls/${callId}`, body),
  removeCall: (id: string, callId: string) => api.delete(`/contacts/${id}/calls/${callId}`),
  billing: (id: string) => api.get<BillingOverview>(`/contacts/${id}/billing`),
  createPlan: (id: string, body: { name: string; amount: number; currency?: string; everyMonths: number; nextDue: string; notes?: string }) => api.post<BillingPlan>(`/contacts/${id}/billing/plans`, body),
  updatePlan: (id: string, planId: string, body: Partial<{ name: string; amount: number; everyMonths: number; nextDue: string; notes: string; active: boolean }>) => api.patch<BillingPlan>(`/contacts/${id}/billing/plans/${planId}`, body),
  removePlan: (id: string, planId: string) => api.delete(`/contacts/${id}/billing/plans/${planId}`),
  pay: (id: string, planId: string, body: { cycles: number; amount?: number; paidAt?: string; note?: string }) => api.post(`/contacts/${id}/billing/plans/${planId}/payments`, body),
  undoPayment: (id: string, paymentId: string) => api.delete(`/contacts/${id}/billing/payments/${paymentId}`),
  changes: (id: string) => api.get<PersonChange[]>(`/contacts/${id}/changes`),
  setEmail: (id: string, email: string) => api.put<{ email: string | null }>(`/contacts/${id}/email`, { email }),
  media: (id: string) => api.get<PersonMedia>(`/contacts/${id}/media`),
  destacados: (id: string) => api.get<MensajeDestacado[]>(`/contacts/${id}/starred`),
  /** Destaca (`true`) o quita el destacado (`false`) de un mensaje de un chat. */
  destacar: (conversationId: string, messageId: string, starred: boolean) => api.put<{ id: string; starred: boolean }>(`/contacts/conversations/${conversationId}/messages/${messageId}/star`, { starred }),
  addNote: (id: string, body: string, pinned?: boolean, conversationId?: string, mentionIds?: string[]) => api.post(`/contacts/${id}/notes`, { body, pinned, conversationId, mentionIds }),
  pinNote: (id: string, noteId: string, pinned: boolean) => api.patch(`/contacts/${id}/notes/${noteId}`, { pinned }),
  removeNote: (id: string, noteId: string, conversationId?: string) => api.delete(`/contacts/${id}/notes/${noteId}`, conversationId ? { query: { conversationId } } : undefined),
  /** Elimina contactos de verdad, con todo lo suyo. Solo quien gestiona el equipo. */
  removeMany: (ids: string[]) => api.post<{ deleted: number }>("/contacts/delete", { ids }),
  optOut: (id: string) => api.post(`/contacts/${id}/opt-out`),
  resolveSuggestion: (suggestionId: string, accept: boolean) => api.post(`/contacts/suggestions/${suggestionId}`, { accept }),
  /** Descarga la lista en Excel o CSV con los datos elegidos. Con `ids` va solo lo elegido; sin ellos, todo lo que coincide con los filtros. */
  exportar: (input: { columns: ExportColumnKey[]; format: "xlsx" | "csv"; ids?: string[]; filters?: Partial<ContactFilters>; media?: ExportMedia; /** Código para consultar el avance mientras el servidor arma el zip. */ exportId?: string }, onProgress?: (a: AvanceDescarga) => void) => api.postFile("/contacts/export", { columns: input.columns, format: input.format, ids: input.ids, media: input.media, exportId: input.exportId, ...(input.ids ? {} : filterBody(input.filters ?? {})) }, onProgress),
  /** Qué contacto y qué archivo va entrando al zip (null si el servidor no tiene datos de esa descarga). */
  avanceExportacion: (exportId: string) => api.get<AvanceExportacion | null>(`/contacts/export/progress/${exportId}`),
  /** Paso 1 de la carga: lee el archivo y propone las columnas. No guarda nada. */
  previsualizarArchivo: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post<ImportPreview>("/contacts/import/preview", form);
  },
  /** Paso 2: crea los contactos con las columnas elegidas. */
  importar: (file: File, options: { mapping: ImportMapping; tagId?: string; tagIds?: string[]; origin?: PersonSource; /** `null`: sin asesor */ ownerId?: string | null; channelId?: string; country?: string }) => {
    const form = new FormData();
    form.append("options", JSON.stringify(options));
    form.append("file", file);
    return api.post<ImportSummary>("/contacts/import", form);
  },
  fuentes: () => api.get<ContactSource[]>("/contacts/sources"),
  previsualizarFuente: (url: string) => api.post<ImportPreview & { kind: string }>("/contacts/sources/preview", { url }),
  crearFuente: (body: { name: string; url: string; mapping: ImportMapping; tagId?: string; origin?: PersonSource; channelId?: string; everyMinutes: number }) => api.post<ContactSource>("/contacts/sources", body),
  editarFuente: (id: string, body: { name?: string; everyMinutes?: number; enabled?: boolean }) => api.patch<ContactSource>(`/contacts/sources/${id}`, body),
  sincronizarFuente: (id: string) => api.post<ContactSource>(`/contacts/sources/${id}/run`),
  borrarFuente: (id: string) => api.delete(`/contacts/sources/${id}`),
  tags: () => api.get<{ id: string; name: string; color: string; category: string | null; systemKey?: string | null }[]>("/tags"),
  tag: (personId: string, tagId: string) => api.post(`/tags/persons/${personId}/${tagId}`),
  untag: (personId: string, tagId: string) => api.delete(`/tags/persons/${personId}/${tagId}`),
};
