import { create } from "zustand";
import { alCambiarLlamada, alLlegarLlamada, quitar, type Llamadas } from "../lib/llamadas-activas";
import type { AvisoDeCambioDeLlamada, AvisoDeLlamadaEntrante } from "../types";

interface LlamadasState {
  llamadas: Llamadas;
  llega: (aviso: AvisoDeLlamadaEntrante) => void;
  cambia: (cambio: AvisoDeCambioDeLlamada, miId: string | undefined) => void;
  quita: (callId: string) => void;
  limpia: () => void;
}

/** Las llamadas que suenan o están en curso en esta pestaña. No se guarda: al recargar, lo que siga sonando se pierde de vista (el servidor la cierra). */
export const useLlamadasStore = create<LlamadasState>((set) => ({
  llamadas: {},
  llega: (aviso) => set((s) => ({ llamadas: alLlegarLlamada(s.llamadas, aviso) })),
  cambia: (cambio, miId) => set((s) => ({ llamadas: alCambiarLlamada(s.llamadas, cambio, miId) })),
  quita: (callId) => set((s) => ({ llamadas: quitar(s.llamadas, callId) })),
  limpia: () => set({ llamadas: {} }),
}));
