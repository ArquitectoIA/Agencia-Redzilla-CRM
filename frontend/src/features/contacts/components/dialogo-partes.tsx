"use client";

import type { ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Select } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ImportPreview } from "../types";

/** Los pasos a la vista en el encabezado de color: el actual en blanco, los hechos con visto y los que faltan apagados. */
export function Pasos({ pasos, actual }: { pasos: readonly string[]; actual: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Pasos">
      {pasos.map((p, i) => (
        <li key={p} aria-current={i === actual ? "step" : undefined} className="flex items-center gap-2">
          <span className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold transition", i === actual ? "bg-white text-brand shadow-sm" : i < actual ? "bg-white/25 text-white" : "bg-black/15 text-white/70")}>
            {i < actual ? <Check className="size-3.5" aria-hidden /> : <span className="tabular">{i + 1}</span>}
            {p}
          </span>
          {i < pasos.length - 1 ? <span aria-hidden className="h-px w-4 bg-white/40" /> : null}
        </li>
      ))}
    </ol>
  );
}

/** Una columna del archivo → el dato del CRM. El dato va a la derecha, fijo, como en una hoja de cálculo. */
export function FilaColumna({ icono, titulo, obligatorio, value, onChange, vista }: { icono: ReactNode; titulo: string; obligatorio?: boolean; value: number | null; onChange: (v: number | null) => void; vista: ImportPreview }) {
  return (
    <div className="grid items-center gap-2 sm:grid-cols-[1fr_auto_11rem] sm:gap-3">
      <Select value={value === null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} aria-label={`Columna del archivo para ${titulo}`} className={obligatorio && value === null ? "border-brand/50" : undefined}>
        <option value="">{obligatorio ? "Elige la columna…" : "No importar"}</option>
        {vista.columns.map((c, i) => (
          <option key={i} value={i}>
            {c}
            {vista.sample[0]?.[i] ? ` · ej. ${vista.sample[0][i].slice(0, 24)}` : ""}
          </option>
        ))}
      </Select>
      <ArrowRight className="hidden size-4 text-muted sm:block" aria-hidden />
      <div className="flex h-10 items-center gap-2 rounded-lg border border-brand/25 bg-brand/5 px-3 text-sm font-semibold text-foreground">
        <span className="text-brand">{icono}</span>
        {titulo}
        {obligatorio ? <span className="ml-auto text-brand" aria-hidden>*</span> : <span className="ml-auto text-[11px] font-normal text-muted">opcional</span>}
      </div>
    </div>
  );
}

/** Un bloque con título en rojo, igual en Importar, Automática y Exportar. */
export function Seccion({ titulo, accion, children }: { titulo: string; /** Botones en la misma línea del título */ accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 className="text-[12px] font-bold tracking-wide text-brand uppercase">{titulo}</h3>
        {accion}
      </div>
      {children}
    </section>
  );
}
