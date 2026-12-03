"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { pushService, type PreferenceItem } from "../api/push.service";

type Preferences = { items: PreferenceItem[] };

/** Qué avisos quiere recibir esta persona (solo los que su rol puede recibir). Cambiar uno se ve al instante y se deshace si falla. */
export function usePushPreferences() {
  const acc = useSession((s) => s.activeAccountId);
  const queryClient = useQueryClient();
  const queryKey = ["push-preferences", acc];
  const query = useQuery({ queryKey, queryFn: pushService.preferences, enabled: !!acc, staleTime: 30_000 });

  const change = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) => pushService.setPreference(key, value),
    onMutate: async ({ key, value }) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData<Preferences>(queryKey);
      queryClient.setQueryData<Preferences>(queryKey, (old) => old && { items: old.items.map((i) => (i.key === key ? { ...i, value } : i)) });
      return { before };
    },
    onError: (error, _vars, context) => {
      if (context?.before) queryClient.setQueryData(queryKey, context.before);
      toast.error("No se pudo guardar el cambio", { description: error.message });
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey }),
  });

  return { ...query, change: change.mutate };
}
