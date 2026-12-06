import { api } from "@/lib/api/client";
import type { Broadcast, BroadcastsAccess, DefinicionDeDifusion, EnvioDeDifusion, VistaPreviaDeDifusion } from "../types";

export const broadcastsService = {
  access: () => api.get<BroadcastsAccess>("/broadcasts/access"),
  list: () => api.get<{ broadcasts: Broadcast[] }>("/broadcasts").then((r) => r.broadcasts),
  cancel: (id: string) => api.post<Broadcast>(`/broadcasts/${id}/cancel`),
  /** No escribe nada en el servidor: solo cuenta. */
  preview: (definicion: DefinicionDeDifusion) => api.post<VistaPreviaDeDifusion>("/broadcasts/preview", definicion),
  /** Sin `at` envía ahora; con `at` programa. */
  create: (envio: EnvioDeDifusion) => api.post<Broadcast>("/broadcasts", envio),
};
