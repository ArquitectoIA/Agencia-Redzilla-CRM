"use client";

import { useSyncExternalStore } from "react";

const CONSULTA = "(min-width: 1024px)";

function suscribir(aviso: () => void) {
  const medios = window.matchMedia(CONSULTA);
  medios.addEventListener("change", aviso);
  return () => medios.removeEventListener("change", aviso);
}

/** ¿La pantalla es amplia (1024 px o más)? En tabletas el menú lateral arranca contraído para dejarle sitio al contenido. */
export function usePantallaAncha() {
  return useSyncExternalStore(suscribir, () => window.matchMedia(CONSULTA).matches, () => true);
}
