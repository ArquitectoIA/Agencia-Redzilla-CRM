"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * La raya roja de la pestaña activa: se mide la pestaña marcada (`aria-selected`) y la raya se desliza hasta ella.
 * Uso: `const { lista, raya } = useRaya();` → `ref={lista}` en el `tablist` (con `relative`) y `{raya}` dentro de él.
 */
export function useRaya() {
  const lista = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const medir = () => {
      const el = lista.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (el) setMedida((r) => (r && r.left === el.offsetLeft && r.width === el.offsetWidth ? r : { left: el.offsetLeft, width: el.offsetWidth }));
      else setMedida(null);
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  });
  const raya = medida ? <span aria-hidden className="pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-brand transition-[left,width] duration-[500ms] ease-out" style={{ left: medida.left, width: medida.width }} /> : null;
  return { lista, raya };
}
