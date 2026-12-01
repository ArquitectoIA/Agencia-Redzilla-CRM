"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { automationsService, type SaveAutomation } from "../api/automations.service";

export function useAutomations() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["automations", acc], queryFn: automationsService.list, enabled: !!acc });
}

export function useAutomation(id: string | undefined) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["automations", acc, id], queryFn: () => automationsService.get(id!), enabled: !!acc && !!id && id !== "nueva" });
}

export function useAutomationMutations() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["automations", acc] });
  return {
    create: useMutation({ mutationFn: automationsService.create, onSuccess: refresh, onError: (e) => toast.error(e.message) }),
    update: useMutation({
      mutationFn: (v: { id: string } & Partial<SaveAutomation>) => automationsService.update(v.id, v),
      onSuccess: refresh,
      onError: (e) => toast.error(e.message),
    }),
    remove: useMutation({
      mutationFn: automationsService.remove,
      onSuccess: () => {
        refresh();
        toast.success("Automatización eliminada");
      },
    }),
  };
}
