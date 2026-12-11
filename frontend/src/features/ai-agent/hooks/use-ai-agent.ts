"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { aiAgentService } from "../api/ai-agent.service";

export function useAgentConfig() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "config"], queryFn: aiAgentService.config, enabled: !!acc });
}

export function useTrainingStats() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "training"], queryFn: aiAgentService.training, enabled: !!acc });
}

export function useAiUsage() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "usage"], queryFn: aiAgentService.usage, enabled: !!acc });
}

export function useAgentMutations() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return {
    update: useMutation({
      mutationFn: aiAgentService.update,
      onSuccess: (data) => {
        qc.setQueryData(["ai", acc, "config"], data);
        toast.success("Agente actualizado", { description: "Los cambios aplican desde el próximo mensaje." });
      },
      onError: (e) => toast.error(e.message),
    }),
    preview: useMutation({ mutationFn: aiAgentService.preview, onError: (e) => toast.error(e.message) }),
  };
}
