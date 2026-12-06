"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { ApiError } from "@/lib/api/client";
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
  const q = useQuery({ queryKey: broadcastsKeys.access(acc), queryFn: broadcastsService.access, enabled: !!acc && !!role && fijo === undefined, staleTime: 30_000, retry: 1 });
  // Si no se pudo comprobar, no hay permiso (falla cerrado), pero se distingue de un «no» de verdad para no mentir en pantalla.
  const fallo = fijo === undefined && q.isError;
  return { canSend: fijo ?? q.data?.canSend ?? false, isPending: !role || (fijo === undefined && q.isPending), error: fallo, reintentar: () => void q.refetch() };
}

/** Cuando el servidor dice 403 en algo de difusiones, el permiso ya no es el que la pantalla creía: se vuelve a preguntar. */
export function useAlRechazarPermiso() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  return (e: unknown) => {
    if (e instanceof ApiError && e.status === 403) void qc.invalidateQueries({ queryKey: broadcastsKeys.access(acc) });
  };
}

export function useBroadcasts(enabled: boolean) {
  const acc = useSession((s) => s.activeAccountId);
  const alRechazar = useAlRechazarPermiso();
  return useQuery({
    queryKey: broadcastsKeys.list(acc),
    queryFn: () =>
      broadcastsService.list().then(
        // `DRAFT` existe en el servidor pero no se usa: si llegara una, no se muestra.
        (filas) => filas.filter((b) => (b.status as string) !== "DRAFT"),
        (e: unknown) => {
          alRechazar(e);
          throw e;
        },
      ),
    enabled: !!acc && enabled,
  });
}

export function useCancelBroadcast() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const alRechazar = useAlRechazarPermiso();
  return useMutation({
    mutationFn: broadcastsService.cancel,
    onSuccess: () => toast.success("Difusión cancelada"),
    onError: (e) => {
      alRechazar(e);
      toast.error(e.message);
    },
    // Salga bien o mal (por ejemplo, ya había terminado), la lista se pone al día con lo que dice el servidor.
    onSettled: () => qc.invalidateQueries({ queryKey: broadcastsKeys.list(acc) }),
  });
}
