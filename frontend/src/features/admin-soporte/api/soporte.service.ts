import { api } from "@/lib/api/client";

const BASE = "/admin/soporte";
const SIN_CUENTA = { noAccount: true } as const;

/** Prefijo de todo enlace de invitación a un grupo de WhatsApp (el servidor lo exige igual). */
export const PREFIJO_GRUPO = "https://chat.whatsapp.com/";
export const esEnlaceDeGrupo = (v: string) => v.trim().startsWith(PREFIJO_GRUPO) && v.trim().length > PREFIJO_GRUPO.length && !/\s/.test(v.trim());

export interface GrupoDeSoporte {
  accountId: string;
  cuenta: string;
  plan: string;
  estado: "PENDING" | "CREATED";
  url: string | null;
  pendienteDesde: string;
  creadoEl: string | null;
}

export interface VideoDeCapacitacion {
  id: string;
  titulo: string;
  tema: string;
  url: string;
}
export type VideoBorrador = Omit<VideoDeCapacitacion, "id">;

export const soporteAdminService = {
  grupos: () => api.get<GrupoDeSoporte[]>(`${BASE}/grupos`, { ...SIN_CUENTA, query: { estado: "todos" } }),
  guardarEnlace: (accountId: string, url: string) => api.put<{ accountId: string; url: string }>(`${BASE}/grupos/${accountId}`, { url: url.trim() }, SIN_CUENTA),
  numero: () => api.get<{ numero: string | null }>(`${BASE}/asistencia`, SIN_CUENTA),
  guardarNumero: (numero: string) => api.put<{ numero: string | null }>(`${BASE}/asistencia`, { numero }, SIN_CUENTA),
  videos: () => api.get<{ items: VideoDeCapacitacion[] }>(`${BASE}/videos`, SIN_CUENTA).then((r) => r.items),
  crearVideo: (v: VideoBorrador) => api.post<VideoDeCapacitacion>(`${BASE}/videos`, v, SIN_CUENTA),
  editarVideo: (id: string, v: Partial<VideoBorrador>) => api.patch<VideoDeCapacitacion>(`${BASE}/videos/${id}`, v, SIN_CUENTA),
  borrarVideo: (id: string) => api.delete(`${BASE}/videos/${id}`, SIN_CUENTA),
  ordenarVideos: (ids: string[]) => api.put<{ items: VideoDeCapacitacion[] }>(`${BASE}/videos/orden`, { ids }, SIN_CUENTA),
};
