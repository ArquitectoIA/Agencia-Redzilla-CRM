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
export async function aplicarAviso(qc: QueryClient, acc: string | null, aviso: BroadcastNotice) {
  // Una respuesta de la lista que ya venía en camino es más vieja que este aviso: se descarta para que no haga retroceder los números.
  const enCamino = qc.isFetching({ queryKey: broadcastsKeys.list(acc) }) > 0;
  await qc.cancelQueries({ queryKey: broadcastsKeys.list(acc) });
  const fila = qc.getQueryData<Broadcast[]>(broadcastsKeys.list(acc))?.find((b) => b.id === aviso.id);
  if (fila) qc.setQueryData<Broadcast[]>(broadcastsKeys.list(acc), (old) => old?.map((b) => (b.id === aviso.id ? { ...b, status: aviso.status, counters: aviso.counters, percentages: aviso.percentages } : b)));
  // Lo que venía en camino se descartó: se pide de nuevo para no perder lo que traía (por ejemplo, una difusión nueva).
  if (enCamino || !fila || fila.status !== aviso.status) void qc.invalidateQueries({ queryKey: broadcastsKeys.list(acc) });
}
