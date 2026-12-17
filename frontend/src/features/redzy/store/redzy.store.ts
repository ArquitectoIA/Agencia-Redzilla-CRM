"use client";

import { create } from "zustand";

interface RedzyState {
  abierto: boolean;
  abrir: () => void;
  cerrar: () => void;
  alternar: () => void;
}

/** El panel de Redzy es uno solo; lo abren el botón de la barra de arriba, el de la barra del celular y el del chat. */
export const useRedzy = create<RedzyState>((set) => ({
  abierto: false,
  abrir: () => set({ abierto: true }),
  cerrar: () => set({ abierto: false }),
  alternar: () => set((s) => ({ abierto: !s.abierto })),
}));
