"use client";

import { useCallback } from "react";

/** Espacio entre la barra de escribir y el botón de ayuda: deja libre «Ir al último», que flota justo encima de la barra. */
const HOLGURA = 56;

/**
 * Sube el botón de ayuda por encima de la barra que use esta referencia, y lo mueve con ella cuando crece
 * (varias líneas, una cita, el teclado). Publica `--pie-escribir`, que lee `globals.css`.
 */
export function useReservarPie() {
  return useCallback((barra: HTMLElement | null) => {
    if (!barra) return;
    const raiz = document.documentElement.style;
    const medir = () => {
      const caja = barra.getBoundingClientRect();
      if (caja.height > 0) raiz.setProperty("--pie-escribir", `${Math.round(window.innerHeight - caja.top) + HOLGURA}px`);
      else raiz.removeProperty("--pie-escribir");
    };
    // El observador avisa también al empezar a mirar: esa es la primera medida.
    const observador = new ResizeObserver(medir);
    observador.observe(barra);
    window.addEventListener("resize", medir);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", medir);
      raiz.removeProperty("--pie-escribir");
    };
  }, []);
}
