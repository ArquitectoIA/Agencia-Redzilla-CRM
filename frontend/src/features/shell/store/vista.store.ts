"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Cómo prefiere ver la persona la Bandeja. `null` significa «sin elegir»: la pantalla decide según su ancho
 * (ficha abierta y menú completo solo en pantallas amplias). Se guarda en este navegador (para que no parpadee al
 * cargar) y `VistaSync` lo lleva al servidor, por persona y cuenta, para que la acompañe a otro equipo.
 */
export const FONDOS = [
  { id: "puntos", nombre: "Puntos" },
  { id: "liso", nombre: "Liso" },
  { id: "beige", nombre: "Beige" },
  { id: "verde", nombre: "Verde suave" },
  { id: "marca", nombre: "Color de la marca" },
  { id: "ondas", nombre: "Ondas" },
  { id: "cuadricula", nombre: "Cuadrícula" },
  { id: "diagonales", nombre: "Diagonales" },
] as const;
export type FondoChat = (typeof FONDOS)[number]["id"];

interface VistaState {
  /** Fondo detrás de los mensajes del chat (solo en este navegador). */
  fondo: FondoChat;
  setFondo: (fondo: FondoChat) => void;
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
      fondo: "puntos",
      setFondo: (fondo) => set({ fondo }),
      ficha: null,
      menuCompacto: null,
      setFicha: (ficha) => set({ ficha }),
      setMenuCompacto: (menuCompacto) => set({ menuCompacto }),
    }),
    { name: "redzy.vista", partialize: (s) => ({ ficha: s.ficha, menuCompacto: s.menuCompacto, fondo: s.fondo }) },
  ),
);
