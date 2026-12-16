"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth/store/session.store";
import { settingsService } from "@/features/settings/api/settings.service";

/** Los WhatsApp que siguen conectados en la cuenta (la lista de canales también se puede ver con la cuenta bloqueada). */
export function useWhatsAppConectados() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({
    queryKey: ["bloqueo", acc, "canales"],
    queryFn: settingsService.channels,
    enabled: !!acc,
    select: (canales) => canales.filter((c) => c.type === "WHATSAPP" && c.status === "CONNECTED"),
  });
}

/** «Desconectar mi WhatsApp»: marca como desconectado cada canal de WhatsApp. Los chats y los datos no se tocan. */
export function useDesconectarWhatsApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) await settingsService.updateChannel(id, { status: "DISCONNECTED" });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bloqueo"] }),
  });
}
