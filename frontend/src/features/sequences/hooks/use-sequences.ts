"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { sequencesService, type SaveSequence } from "../api/sequences.service";

export function useSequences() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["sequences", acc], queryFn: sequencesService.list, enabled: !!acc });
}

export function useSequence(id: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["sequences", acc, id], queryFn: () => sequencesService.get(id!), enabled: !!acc && !!id && id !== "nueva" });
}

export function useEnrollments(id: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["sequences", acc, id, "enrollments"], queryFn: () => sequencesService.enrollments(id!), enabled: !!acc && !!id && id !== "nueva", refetchInterval: 30_000 });
}

export function useSequenceMutations() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["sequences", acc] });
  const onError = (e: Error) => toast.error(e.message);
  return {
    create: useMutation({ mutationFn: (d: SaveSequence) => sequencesService.create(d), onSuccess: refresh, onError }),
    update: useMutation({ mutationFn: ({ id, ...d }: { id: string } & Partial<SaveSequence>) => sequencesService.update(id, d), onSuccess: refresh, onError }),
    remove: useMutation({ mutationFn: (id: string) => sequencesService.remove(id), onSuccess: () => { refresh(); toast.success("Secuencia eliminada"); }, onError }),
    enroll: useMutation({ mutationFn: (v: { id: string; personIds: string[] }) => sequencesService.enroll(v.id, v.personIds), onSuccess: refresh, onError }),
    stop: useMutation({ mutationFn: (v: { id: string; enrollmentId: string }) => sequencesService.stop(v.id, v.enrollmentId), onSuccess: () => { refresh(); toast.success("Contacto sacado de la secuencia"); }, onError }),
  };
}
