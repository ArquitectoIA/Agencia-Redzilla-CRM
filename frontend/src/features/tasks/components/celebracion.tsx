"use client";

import { useEffect } from "react";
import { PartyPopper } from "lucide-react";

const COLORES = ["var(--brand)", "var(--success)", "var(--info)", "var(--warning)"];

/** El festejo al cerrar lo último del día: confeti unos segundos, sin estorbar lo que hay debajo. */
export function Celebracion({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {Array.from({ length: 36 }, (_, i) => (
        <span key={i} aria-hidden className="absolute -top-4 h-3 w-2 rounded-[2px] motion-reduce:hidden" style={{ left: `${(i * 37) % 100}%`, background: COLORES[i % COLORES.length], animation: `confeti-cae ${2.2 + (i % 5) * 0.35}s ${(i % 9) * 0.12}s ease-in forwards`, opacity: 0, transform: `rotate(${i * 40}deg)` }} />
      ))}
      <div role="status" className="pointer-events-auto absolute top-24 left-1/2 flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-2xl border border-border bg-surface px-5 py-4 shadow-pop">
        <span className="grid size-11 place-items-center rounded-full bg-success/10 text-success">
          <PartyPopper className="size-6" aria-hidden />
        </span>
        <p className="text-[13px] text-muted">
          <strong className="block font-display text-base text-foreground">¡Día completado!</strong>No queda nada pendiente para hoy.
        </p>
        <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft">
          Cerrar
        </button>
      </div>
    </div>
  );
}
