"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Cómo prefiere ver la persona la Bandeja. `null` significa «sin elegir»: la pantalla decide según su ancho
 * (ficha abierta y menú completo solo en pantallas amplias). Se guarda en este navegador; guardarlo en el servidor
 * para que acompañe a la persona a otro equipo queda para la siguiente etapa.
 */
interface VistaState {
  /** Ficha del contacto como columna fija (solo pantallas anchas). */
  ficha: boolean | null;
  /** Menú lateral de solo íconos. */
  menuCompacto: boolean | null;
  setFicha: (abierta: boolean) => void;
  setMenuCompacto: (compacto: boolean) => void;
}

export const useVista = create<VistaState>()(
  persist(
    (set) => ({
      ficha: null,
      menuCompacto: null,
      setFicha: (ficha) => set({ ficha }),
      setMenuCompacto: (menuCompacto) => set({ menuCompacto }),
    }),
    { name: "redzy.vista", partialize: (s) => ({ ficha: s.ficha, menuCompacto: s.menuCompacto }) },
  ),
);
