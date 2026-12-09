"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { contactsService } from "../api/contacts.service";

export const contactKeys = {
  all: (acc: string | null) => ["contacts", acc] as const,
  list: (acc: string | null, q: object) => ["contacts", acc, "list", q] as const,
  profile: (acc: string | null, id: string) => ["contacts", acc, "profile", id] as const,
};

export function useContacts(q: { search?: string; tagId?: string; ownerId?: string }) {
  const acc = useSession((s) => s.activeAccountId);
  return useInfiniteQuery({
    queryKey: contactKeys.list(acc, q),
    queryFn: ({ pageParam }) => contactsService.list({ ...q, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!acc,
  });
}

export function useContactProfile(id: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: contactKeys.profile(acc, id ?? ""), queryFn: () => contactsService.profile(id!), enabled: !!acc && !!id });
}

export function useContactMutations(personId?: string) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: contactKeys.all(acc) });
    qc.invalidateQueries({ queryKey: ["inbox", acc] });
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
    addNote: useMutation({
      mutationFn: (v: { body: string; pinned?: boolean; conversationId?: string }) => contactsService.addNote(personId!, v.body, v.pinned, v.conversationId),
      onSuccess: () => {
        refresh();
        toast.success("Nota guardada");
      },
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
