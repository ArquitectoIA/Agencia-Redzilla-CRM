import { api, ApiError } from "@/lib/api/client";

/** Un video de «Aprende». Lo carga el equipo desde el administrador (A7): título, tema y enlace. */
export interface VideoCapacitacion {
  id: string;
  titulo: string;
  tema: string;
  url: string;
}

export type PasoId = "whatsapp" | "ia" | "equipo" | "mensaje" | "redzy";

/** C2 · «Primeros pasos» de la cuenta activa. El servidor decide si se ve (cuenta nueva, quien configura, lista sin completar). */
export interface PrimerosPasos {
  visible: boolean;
  hechos: number;
  total: number;
  pasos: { id: PasoId; hecho: boolean }[];
}

export const ayudaService = {
  primerosPasos: () => api.get<PrimerosPasos>("/ayuda/primeros-pasos"),
  /** C2: se abrió la pantalla de IA; cumple «revisar la IA» y «conocer a Redzy». */
  iaRevisada: () => api.post<{ registrada: boolean }>("/ayuda/primeros-pasos/ia", {}),

  /** C1: anota que la persona ya vio la bienvenida. Es de la persona, no de una cuenta. */
  bienvenidaVista: () => api.post<{ vista: boolean }>("/ayuda/bienvenida/vista", {}, { noAccount: true }),

  /** C4: anota que la persona terminó o saltó el tour. Es de la persona, no de una cuenta. */
  tourVisto: () => api.post<{ visto: boolean }>("/ayuda/tour/visto", {}, { noAccount: true }),

  /**
   * Contrato con A7: `GET /ayuda/videos` devuelve `{ items: VideoCapacitacion[] }` (o la lista sola).
   * Mientras A7 no esté publicado el servidor responde 404: se toma como «aún no hay videos».
   */
  videos: async (): Promise<VideoCapacitacion[]> => {
    try {
      const r = await api.get<{ items: VideoCapacitacion[] } | VideoCapacitacion[]>("/ayuda/videos");
      const crudos = Array.isArray(r) ? r : (r?.items ?? []);
      // Se descarta lo mal formado y lo repetido: un elemento roto no debe tumbar la ventana de ayuda.
      const vistos = new Set<string>();
      return crudos.filter((v): v is VideoCapacitacion => {
        const ok = !!v && [v.id, v.titulo, v.tema, v.url].every((x) => typeof x === "string" && x.length > 0) && !vistos.has(v.id);
        if (ok) vistos.add(v.id);
        return ok;
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return [];
      throw e;
    }
  },
  vistos: () => api.get<{ ids: string[] }>("/ayuda/videos-vistos"),
  marcar: (id: string) => api.put<{ videoId: string; visto: boolean }>(`/ayuda/videos-vistos/${encodeURIComponent(id)}`),
  desmarcar: (id: string) => api.delete<{ videoId: string; visto: boolean }>(`/ayuda/videos-vistos/${encodeURIComponent(id)}`),
};
