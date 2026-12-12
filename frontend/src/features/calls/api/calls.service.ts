import { api } from "@/lib/api/client";
import type { LlamadaGuardada } from "../types";

export const callsService = {
  oferta: (id: string) => api.get<{ sdp: string }>(`/calls/${id}/oferta`),
  responder: (id: string, sdp: string) => api.post<void>(`/calls/${id}/responder`, { sdp }),
  audioConectado: (id: string, sdp: string) => api.post<void>(`/calls/${id}/audio-conectado`, { sdp }),
  rechazar: (id: string) => api.post<void>(`/calls/${id}/rechazar`),
  colgar: (id: string) => api.post<void>(`/calls/${id}/colgar`),
  dePersona: (personId: string) => api.get<LlamadaGuardada[]>(`/calls/persona/${personId}`),
};
