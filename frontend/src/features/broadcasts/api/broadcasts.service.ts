import { api } from "@/lib/api/client";
import type { Broadcast, BroadcastsAccess } from "../types";

export const broadcastsService = {
  access: () => api.get<BroadcastsAccess>("/broadcasts/access"),
  list: () => api.get<{ broadcasts: Broadcast[] }>("/broadcasts").then((r) => r.broadcasts),
  cancel: (id: string) => api.post<Broadcast>(`/broadcasts/${id}/cancel`),
};
