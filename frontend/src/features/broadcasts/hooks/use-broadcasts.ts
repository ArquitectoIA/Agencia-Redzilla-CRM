"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { broadcastsService } from "../api/broadcasts.service";
import { broadcastsKeys } from "../lib/live";

/**
 * ¿Puede esta persona usar difusiones? Propietario y administrador, siempre; observador, nunca; gerente y asesor,
 * según el permiso que les dio Equipo (lo dice el servidor). Si no se puede saber, se asume que no.
 */
export function useBroadcastsAccess() {
  const acc = useSession((s) => s.activeAccountId);
  const role = useActiveAccount()?.role;
  const fijo = role === "OWNER" || role === "ADMIN" ? true : role === "VIEWER" ? false : undefined;
  const q = useQuery({ queryKey: broadcastsKeys.access(acc), queryFn: broadcastsService.access, enabled: !!acc && !!role && fijo === undefined, staleTime: 30_000 });
  return { canSend: fijo ?? q.data?.canSend ?? false, isPending: !role || (fijo === undefined && q.isPending) };
}

export function useBroadcasts(enabled: boolean) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: broadcastsKeys.list(acc), queryFn: broadcastsService.list, enabled: !!acc && enabled });
}

export function useCancelBroadcast() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  return useMutation({
    mutationFn: broadcastsService.cancel,
    onSuccess: () => toast.success("Difusión cancelada"),
    onError: (e) => toast.error(e.message),
    // Salga bien o mal (por ejemplo, ya había terminado), la lista se pone al día con lo que dice el servidor.
    onSettled: () => qc.invalidateQueries({ queryKey: broadcastsKeys.list(acc) }),
  });
}
