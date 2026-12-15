"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Sección plegable «Avanzado»: aquí vive lo técnico (proveedores, modelos, dólares). Cerrada por defecto; en celular se
 * abre hacia abajo en la misma pantalla, no en otra. Usa el elemento nativo, que el teclado y el lector de pantalla ya conocen.
 */
export function Avanzado({ children, testId = "avanzado", titulo = "Avanzado", ayuda = "Para quien conoce de proveedores y modelos de IA" }: { children: ReactNode; testId?: string; titulo?: string; ayuda?: string }) {
  return (
    <details data-testid={testId} className="group rounded-2xl border border-border bg-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold">{titulo}</span>
          <span className="block text-[13px] text-muted">{ayuda}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-6 border-t border-border p-4 sm:p-5">{children}</div>
    </details>
  );
}
