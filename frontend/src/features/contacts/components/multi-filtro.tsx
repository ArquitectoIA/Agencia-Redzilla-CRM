"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export interface OpcionFiltro {
  value: string;
  label: string;
  color?: string;
  /** En lugar del punto de color. */
  icono?: ReactNode;
}

/**
 * Filtro de varias opciones: un botón con el nombre (y cuántas hay elegidas) que abre una lista con casillas. Con muchas opciones
 * (las etiquetas) trae un buscador. `pie` es un espacio extra al final (por ejemplo «Cualquiera / Todas»).
 */
export function MultiFiltro({ titulo, opciones, elegidas, onChange, buscable, pie, compacto }: { compacto?: boolean; titulo: string; opciones: OpcionFiltro[]; elegidas: string[]; onChange: (v: string[]) => void; buscable?: boolean; pie?: ReactNode }) {
  const [filtro, setFiltro] = useState("");
  const activas = elegidas.length;
  const visibles = opciones.filter((o) => o.label.toLowerCase().includes(filtro.trim().toLowerCase()));
  const alternar = (v: string) => onChange(elegidas.includes(v) ? elegidas.filter((x) => x !== v) : [...elegidas, v]);

  return (
    <Popover
      label={titulo}
      className="w-64"
      trigger={
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 text-sm transition", compacto ? "h-9" : "h-10",
            activas ? "border-brand/40 bg-brand/5 text-foreground hover:bg-surface-2" : "border-border bg-surface text-muted hover:bg-surface-2",
          )}
        >
          {titulo}
          {activas ? <span className="rounded-md bg-brand px-1.5 text-[11px] font-semibold text-brand-foreground tabular">{activas}</span> : null}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </button>
      }
    >
      {buscable ? <Input autoFocus value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder={`Buscar ${titulo.toLowerCase()}`} aria-label={`Buscar ${titulo.toLowerCase()}`} className="mb-2 h-8" /> : null}
      <ul className="max-h-60 space-y-0.5 overflow-y-auto" role="group" aria-label={titulo}>
        {visibles.length === 0 ? <li className="px-2 py-3 text-center text-[12.5px] text-muted">Sin resultados</li> : null}
        {visibles.map((o) => {
          const on = elegidas.includes(o.value);
          return (
            <li key={o.value}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => alternar(o.value)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                <span className={cn("flex size-4 shrink-0 items-center justify-center rounded border", on ? "border-brand bg-brand text-brand-foreground" : "border-border")}>{on ? <Check className="size-3" /> : null}</span>
                {o.icono ?? (o.color ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: o.color }} aria-hidden /> : null)}
                <span className="truncate">{o.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {pie || activas ? (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
          <div>{pie}</div>
          {activas ? (
            <button type="button" className="text-[12.5px] text-muted hover:text-foreground hover:underline" onClick={() => onChange([])}>
              Quitar
            </button>
          ) : null}
        </div>
      ) : null}
    </Popover>
  );
}
