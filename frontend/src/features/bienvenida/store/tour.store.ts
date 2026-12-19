"use client";

import { create } from "zustand";
import { pasosVisibles, type PasoDelTour } from "../tour";

interface TourState {
  activo: boolean;
  pasos: PasoDelTour[];
  indice: number;
  /** Arranca el recorrido con los pasos que esta persona ve ahora. Sin ninguno, no arranca. */
  iniciar: () => void;
  siguiente: () => void;
  anterior: () => void;
  /** Cierra el recorrido (terminado o saltado). */
  cerrar: () => void;
}

/** El tour es uno solo; lo abren la bienvenida y «Repetir tour» de Ayuda. */
export const useTour = create<TourState>((set, get) => ({
  activo: false,
  pasos: [],
  indice: 0,
  iniciar: () => {
    const pasos = pasosVisibles();
    if (pasos.length) set({ activo: true, pasos, indice: 0 });
  },
  siguiente: () => {
    const { indice, pasos } = get();
    set(indice < pasos.length - 1 ? { indice: indice + 1 } : { activo: false });
  },
  anterior: () => set((s) => ({ indice: Math.max(0, s.indice - 1) })),
  cerrar: () => set({ activo: false }),
}));
