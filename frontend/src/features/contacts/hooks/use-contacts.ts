"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { contactsService } from "../api/contacts.service";
import type { CallOutcome, BulkAction, ContactFilters, PersonStatus } from "../types";

export const contactKeys = {
  all: (acc: string | null) => ["contacts", acc] as const,
  list: (acc: string | null, q: object) => ["contacts", acc, "list", q] as const,
  profile: (acc: string | null, id: string) => ["contacts", acc, "profile", id] as const,
};

export function useContacts(q: Partial<ContactFilters> & { take?: number }) {
  const acc = useSession((s) => s.activeAccountId);
  return useInfiniteQuery({
    queryKey: contactKeys.list(acc, q),
    queryFn: ({ pageParam }) => contactsService.list(q, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!acc,
    // Animación 5: mientras llega la lista nueva se siguen viendo (atenuadas) las filas anteriores.
    placeholderData: keepPreviousData,
  });
}

export function useContactProfile(id: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: contactKeys.profile(acc, id ?? ""), queryFn: () => contactsService.profile(id!), enabled: !!acc && !!id });
}

export function useContactMedia(id: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: [...contactKeys.profile(acc, id ?? ""), "media"], queryFn: () => contactsService.media(id!), enabled: !!acc && !!id, staleTime: 30_000 });
}

export function useMensajesDestacados(id: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: [...contactKeys.profile(acc, id ?? ""), "destacados"], queryFn: () => contactsService.destacados(id!), enabled: !!acc && !!id, staleTime: 15_000 });
}

export function useContactMutations(personId?: string) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: contactKeys.all(acc) });
    qc.invalidateQueries({ queryKey: ["inbox", acc] });
    // Las tarjetas del embudo muestran etiquetas y datos del contacto.
    qc.invalidateQueries({ queryKey: ["pipeline", acc] });
  };
  return {
    create: useMutation({ mutationFn: contactsService.create, onSuccess: refresh, onError: (e) => toast.error(e.message) }),
    update: useMutation({
      mutationFn: (data: Parameters<typeof contactsService.update>[1]) => contactsService.update(personId!, data),
      onSuccess: () => {
        refresh();
        toast.success("Ficha actualizada");
      },
      onError: (e) => toast.error(e.message),
    }),
    removeMany: useMutation({
      mutationFn: (ids: string[]) => contactsService.removeMany(ids),
      onSuccess: (r) => {
        refresh();
        toast.success(r.deleted === 1 ? "Contacto eliminado" : `${r.deleted} contactos eliminados`);
      },
      onError: (e) => toast.error(e.message),
    }),
    setEmail: useMutation({
      mutationFn: (email: string) => contactsService.setEmail(personId!, email),
      onSuccess: () => {
        refresh();
        toast.success("Correo guardado");
      },
      onError: (e) => toast.error(e.message),
    }),
    addNote: useMutation({
      mutationFn: (v: { body: string; pinned?: boolean; conversationId?: string; mentionIds?: string[] }) => contactsService.addNote(personId!, v.body, v.pinned, v.conversationId, v.mentionIds),
      onSuccess: () => {
        refresh();
        toast.success("Nota guardada");
      },
    }),
    logCall: useMutation({
      mutationFn: (v: Parameters<typeof contactsService.logCall>[1]) => contactsService.logCall(personId!, v),
      onSuccess: () => {
        refresh();
        toast.success("Llamada registrada");
      },
      onError: (e) => toast.error(e.message),
    }),
    updateCall: useMutation({
      mutationFn: (v: { callId: string; outcome: CallOutcome; durationSec?: number; notes?: string }) => contactsService.updateCall(personId!, v.callId, v),
      onSuccess: () => {
        refresh();
        toast.success("Llamada guardada");
      },
      onError: (e) => toast.error(e.message),
    }),
    removeCall: useMutation({
      mutationFn: (callId: string) => contactsService.removeCall(personId!, callId),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    pinNote: useMutation({
      mutationFn: (v: { noteId: string; pinned: boolean }) => contactsService.pinNote(personId!, v.noteId, v.pinned),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    removeNote: useMutation({
      mutationFn: (v: { noteId: string; conversationId?: string }) => contactsService.removeNote(personId!, v.noteId, v.conversationId),
      onSuccess: () => {
        refresh();
        toast.success("Nota quitada");
      },
      onError: (e) => toast.error(e.message),
    }),
    tag: useMutation({
      mutationFn: (tagId: string) => contactsService.tag(personId!, tagId),
      onSuccess: refresh,
    }),
    untag: useMutation({
      mutationFn: (tagId: string) => contactsService.untag(personId!, tagId),
      onSuccess: (_d, tagId) => {
        refresh();
        toast("Etiqueta quitada", { action: { label: "Deshacer", onClick: () => contactsService.tag(personId!, tagId).then(refresh) } });
      },
    }),
    resolveSuggestion: useMutation({
      mutationFn: (v: { id: string; accept: boolean }) => contactsService.resolveSuggestion(v.id, v.accept),
      onSuccess: (_d, v) => {
        refresh();
        toast.success(v.accept ? "Personas unidas con todo su historial" : "Sugerencia descartada");
      },
    }),
  };
}

/** Acciones sobre una fila de la lista (cada fila es otra persona, por eso el id va en cada llamada y no en el hook). */
export function useListaActions() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: contactKeys.all(acc) });
    qc.invalidateQueries({ queryKey: ["inbox", acc] });
  };
  return {
    asignar: useMutation({
      mutationFn: (v: { personId: string; ownerId: string | null }) => contactsService.update(v.personId, { ownerId: v.ownerId }),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    asignados: useMutation({
      mutationFn: (v: { personId: string; assigneeIds: string[] }) => contactsService.update(v.personId, { assigneeIds: v.assigneeIds }),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    cambiarEstado: useMutation({
      mutationFn: (v: { personId: string; status: PersonStatus }) => contactsService.update(v.personId, { status: v.status }),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    etiquetar: useMutation({
      mutationFn: (v: { personId: string; tagId: string }) => contactsService.tag(v.personId, v.tagId),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    desetiquetar: useMutation({
      mutationFn: (v: { personId: string; tagId: string; nombre: string }) => contactsService.untag(v.personId, v.tagId),
      onSuccess: (_d, v) => {
        refresh();
        toast(`Etiqueta «${v.nombre}» quitada`, { action: { label: "Deshacer", onClick: () => contactsService.tag(v.personId, v.tagId).then(refresh) } });
      },
      onError: (e) => toast.error(e.message),
    }),
  };
}

export function useTags() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({
    queryKey: ["tags", acc],
    queryFn: contactsService.tags,
    enabled: !!acc,
    staleTime: 5 * 60_000,
  });
}

/** Acción masiva sobre contactos elegidos o sobre todo lo filtrado. Avisa cuántos cambiaron de verdad. */
export function useBulk() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  return useMutation({
    mutationFn: (v: { target: { ids: string[] } | { filter: Partial<ContactFilters> }; action: BulkAction }) => contactsService.bulk(v.target, v.action),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: contactKeys.all(acc) });
      qc.invalidateQueries({ queryKey: ["inbox", acc] });
      toast.success(r.changed === 0 ? "Ya estaban así: no hubo cambios" : r.changed === 1 ? "1 contacto actualizado" : `${r.changed} contactos actualizados${r.changed < r.matched ? ` (${r.matched - r.changed} ya estaban así)` : ""}`);
    },
    onError: (e) => toast.error(e.message),
  });
}

/** Cifras de la parte de arriba de Contactos (se refrescan solas cuando algo cambia en la lista). */
/** La última carga que todavía se puede deshacer (se vuelve a mirar cada medio minuto). */
export function useUltimaCarga(enabled: boolean) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: [...contactKeys.all(acc), "ultima-carga"], queryFn: () => contactsService.ultimaCarga(), enabled: !!acc && enabled, refetchInterval: 30_000 });
}

export function useDeshacerCarga() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => contactsService.deshacerCarga(id),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: contactKeys.all(acc) });
      toast.success(r.kept > 0 ? `Carga deshecha: ${r.deleted} eliminados. ${r.kept} se conservaron porque ya tienen movimiento.` : `Carga deshecha: ${r.deleted} contactos eliminados`);
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useContactStats(channelId?: string) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: [...contactKeys.all(acc), "stats", channelId ?? ""], queryFn: () => contactsService.stats(channelId), placeholderData: (prev) => prev, enabled: !!acc, staleTime: 30_000 });
}
