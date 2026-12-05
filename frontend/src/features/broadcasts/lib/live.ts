import type { QueryClient } from "@tanstack/react-query";
import type { Broadcast, BroadcastNotice } from "../types";

export const broadcastsKeys = {
  all: (acc: string | null) => ["broadcasts", acc] as const,
  access: (acc: string | null) => ["broadcasts", acc, "access"] as const,
  list: (acc: string | null) => ["broadcasts", acc, "list"] as const,
};

/**
 * Pone en la lista los números y el estado que trae el aviso. Si la difusión no estaba, o cambió de estado
 * (por ejemplo, la cancelaron: el aviso no trae el motivo ni las fechas), se vuelve a pedir la lista.
 */
export function aplicarAviso(qc: QueryClient, acc: string | null, aviso: BroadcastNotice) {
  const fila = qc.getQueryData<Broadcast[]>(broadcastsKeys.list(acc))?.find((b) => b.id === aviso.id);
  if (fila) qc.setQueryData<Broadcast[]>(broadcastsKeys.list(acc), (old) => old?.map((b) => (b.id === aviso.id ? { ...b, status: aviso.status, counters: aviso.counters, percentages: aviso.percentages } : b)));
  if (!fila || fila.status !== aviso.status) void qc.invalidateQueries({ queryKey: broadcastsKeys.list(acc) });
}
