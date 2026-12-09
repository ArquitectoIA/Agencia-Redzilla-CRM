"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Cómo prefiere ver la persona la Bandeja. `null` significa «sin elegir»: la ficha arranca cerrada y el menú
 * lo decide la pantalla según su ancho (completo solo en pantallas amplias). Se guarda en este navegador (para que no parpadee al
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
/** «propio» es la imagen que sube la persona y «color» un color liso que ella elige (se guardan solo en este navegador). */
export type FondoChat = (typeof FONDOS)[number]["id"] | "propio" | "color";

export const COLOR_DE_FONDO_VALIDO = /^#[0-9a-f]{6}$/i;

/** Cuánto espacio ocupa cada chat en la lista de la Bandeja. */
export const DENSIDADES = [
  { id: "compacta", nombre: "Compacta", detalle: "Más chats a la vez" },
  { id: "normal", nombre: "Normal", detalle: "El tamaño de siempre" },
  { id: "amplia", nombre: "Amplia", detalle: "Más aire y letra más grande" },
] as const;
export type DensidadLista = (typeof DENSIDADES)[number]["id"];

interface VistaState {
  /** Densidad de la lista de chats (solo en este navegador: el celular y el PC pueden tener la suya). */
  densidad: DensidadLista;
  setDensidad: (densidad: DensidadLista) => void;
  /** Fondo detrás de los mensajes del chat (solo en este navegador). */
  fondo: FondoChat;
  setFondo: (fondo: FondoChat) => void;
  /** Qué notas se ven dentro del chat: las internas del equipo y las del sistema (solo en este navegador). */
  verNotas: boolean;
  verNotasDelSistema: boolean;
  setVerNotas: (ver: boolean) => void;
  setVerNotasDelSistema: (ver: boolean) => void;
  /** Color liso elegido por la persona (#RRGGBB) para el fondo «color». */
  fondoColor: string;
  setFondoColor: (color: string) => void;
  /** Imagen propia como fondo (data URL reducida); `null` si no hay. */
  fondoPropio: string | null;
  setFondoPropio: (imagen: string | null) => void;
  /** Cuánto se oscurece (+) o aclara (−) la imagen propia, de -70 a 70. */
  fondoBrillo: number;
  setFondoBrillo: (valor: number) => void;
  /** ¿Está abierta ahora la ficha del contacto? Solo lo usa el menú lateral para dejar sitio; no se guarda: al abrir un chat siempre arranca cerrada. */
  ficha: boolean | null;
  /** Menú lateral de solo íconos. */
  menuCompacto: boolean | null;
  setFicha: (abierta: boolean) => void;
  setMenuCompacto: (compacto: boolean) => void;
}

const elegirGuardado = (s: VistaState) => ({ densidad: s.densidad, menuCompacto: s.menuCompacto, fondo: s.fondo, fondoPropio: s.fondoPropio, fondoColor: s.fondoColor, fondoBrillo: s.fondoBrillo, verNotas: s.verNotas, verNotasDelSistema: s.verNotasDelSistema });

export const useVista = create<VistaState>()(
  persist(
    (set) => ({
      densidad: "normal",
      setDensidad: (densidad) => set({ densidad }),
      fondo: "beige",
      setFondo: (fondo) => set({ fondo }),
      fondoBrillo: 0,
      verNotas: true,
      verNotasDelSistema: true,
      setVerNotas: (verNotas) => set({ verNotas }),
      setVerNotasDelSistema: (verNotasDelSistema) => set({ verNotasDelSistema }),
      setFondoBrillo: (valor) => set({ fondoBrillo: Math.max(-70, Math.min(70, Math.round(valor))) }),
      fondoColor: "#fef3c7",
      setFondoColor: (color) => set(COLOR_DE_FONDO_VALIDO.test(color) ? { fondoColor: color.toLowerCase(), fondo: "color" } : {}),
      fondoPropio: null,
      setFondoPropio: (fondoPropio) => set((s) => ({ fondoPropio, fondo: fondoPropio ? "propio" : s.fondo === "propio" ? "puntos" : s.fondo })),
      ficha: null,
      menuCompacto: null,
      setFicha: (ficha) => set({ ficha }),
      setMenuCompacto: (menuCompacto) => set({ menuCompacto }),
    }),
    {
      name: "redzy.vista",
      // Versión 1: el fondo por defecto pasó de «Puntos» a «Beige». Quien tenía «Puntos» (el de antes) pasa a beige; si lo vuelve a elegir, se respeta.
      version: 1,
      migrate: (guardado, version) => {
        const estado = guardado as ReturnType<typeof elegirGuardado>;
        return version < 1 && estado.fondo === "puntos" ? { ...estado, fondo: "beige" as const } : estado;
      },
      partialize: elegirGuardado,
    },
  ),
);
