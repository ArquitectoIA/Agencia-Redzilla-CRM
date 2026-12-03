"use client";

import { useSyncExternalStore } from "react";

/** ¿Cumple la pantalla esta condición (por ejemplo «(min-width: 1280px)»)? Se actualiza al cambiar el tamaño. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const lista = window.matchMedia(query);
      lista.addEventListener("change", avisar);
      return () => lista.removeEventListener("change", avisar);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Anchos de pantalla que usa la Bandeja para decidir cómo mostrar la ficha y el menú. */
export const ANCHO = {
  /** Desde aquí hay sitio para la ficha como columna fija. */
  columna: "(min-width: 1280px)",
  /** Desde aquí la ficha y el menú completo caben sin apretar el chat: se abren por defecto. */
  amplio: "(min-width: 1500px)",
  /** Desde aquí hay barra lateral (por debajo, el celular usa la barra inferior). */
  escritorio: "(min-width: 768px)",
} as const;
