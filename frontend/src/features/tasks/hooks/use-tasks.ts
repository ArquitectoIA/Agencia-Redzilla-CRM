"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { tasksService } from "../api/tasks.service";
import type { TaskBucket } from "../types";

export const taskKeys = {
  all: (acc: string | null) => ["tasks", acc] as const,
  list: (acc: string | null, q: object) => ["tasks", acc, "list", q] as const,
  counts: (acc: string | null) => ["tasks", acc, "counts"] as const,
  next: (acc: string | null, convId: string) => ["tasks", acc, "next", convId] as const,
};


export function useTasks(q: { bucket?: TaskBucket; mine?: boolean; personId?: string; from?: string; to?: string }) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: taskKeys.list(acc, q), queryFn: () => tasksService.list(q), enabled: !!acc });
}


export function useCompliance(desde: string, hasta: string) {
  const acc = useSession((s) => s.activeAccountId);
  // La llave cuelga de la de las tareas: al cerrar una, el informe se vuelve a pedir.
  return useQuery({ queryKey: [...taskKeys.all(acc), "compliance", desde, hasta], queryFn: () => tasksService.compliance(desde, hasta), enabled: !!acc });
}


export function useTaskCounts() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: taskKeys.counts(acc), queryFn: tasksService.counts, enabled: !!acc, refetchInterval: 60_000 });
}


export function useNextAction(conversationId: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: taskKeys.next(acc, conversationId ?? ""), queryFn: () => tasksService.nextAction(conversationId!), enabled: !!acc && !!conversationId });
}


export function useTaskMutations() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const refresh = () => qc.invalidateQueries({ queryKey: taskKeys.all(acc) });
  return {
    create: useMutation({
      mutationFn: tasksService.create,
      onSuccess: () => {
        refresh();
        toast.success("Seguimiento programado");
      },
      onError: (e) => toast.error(e.message),
    }),
    complete: useMutation({
      mutationFn: (v: { id: string; status?: "DONE" | "DISMISSED" }) => tasksService.complete(v.id, v.status),
      onSuccess: (_d, v) => {
        refresh();
        toast.success(v.status === "DISMISSED" ? "Seguimiento descartado" : "¡Hecho! ✅");
      },
      onError: (e) => toast.error(e.message),
    }),
    update: useMutation({
      mutationFn: ({ id, ...data }: { id: string } & Parameters<typeof tasksService.update>[1]) => tasksService.update(id, data),
      onSuccess: () => {
        refresh();
        toast.success("Seguimiento actualizado");
      },
      onError: (e) => toast.error(e.message),
    }),
  };
}
