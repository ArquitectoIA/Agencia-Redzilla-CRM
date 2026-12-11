"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { Input, Segmented } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ContactFilters } from "../types";

type Rango = Pick<ContactFilters, "dateField" | "from" | "to">;

/** «1 dic, 3:30 p. m.» de una fecha y hora elegidas (AAAA-MM-DDTHH:mm). */
const corto = (v: string) => new Date(v).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Texto del botón: «Fecha» o el rango elegido («1 dic, 8:00 a. m. – 8 dic, 5:00 p. m.»). */
export function textoRango({ from, to }: Pick<Rango, "from" | "to">) {
  if (!from && !to) return "Fecha";
  if (from && to) return `${corto(from)} – ${corto(to)}`;
  return from ? `Desde ${corto(from)}` : `Hasta ${corto(to)}`;
}

/**
 * Filtro por fecha y hora: se escribe desde cuándo y hasta cuándo (día y hora). Se elige si mira cuándo entró el contacto
 * o cuándo fue su último mensaje.
 */
export function FiltroFecha({ valor, onChange }: { valor: Rango; onChange: (r: Rango) => void }) {
  const activo = !!(valor.from || valor.to);
  const set = (parte: Partial<Rango>) => onChange({ ...valor, ...parte });
  return (
    <Popover
      label="Filtrar por fecha y hora"
      className="w-80"
      trigger={
        <button
          type="button"
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm transition", activo ? "border-brand/40 bg-brand/5 text-foreground hover:bg-surface-2" : "border-border bg-surface text-muted hover:bg-surface-2")}
        >
          <CalendarDays className="size-4" aria-hidden />
          {textoRango(valor)}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </button>
      }
    >
      <div className="space-y-3">
        <Segmented<Rango["dateField"]>
          label="Qué fecha mirar"
          className="w-full [&>button]:flex-1"
          value={valor.dateField}
          onChange={(v) => set({ dateField: v })}
          options={[
            { value: "created", label: "Cuándo entró" },
            { value: "lastMessage", label: "Último mensaje" },
          ]}
        />
        <label className="block space-y-1 text-[12px] text-muted">
          Desde (fecha y hora)
          <Input type="datetime-local" value={valor.from} max={valor.to || undefined} onChange={(e) => set({ from: e.target.value })} className="h-9" />
        </label>
        <label className="block space-y-1 text-[12px] text-muted">
          Hasta (fecha y hora)
          <Input type="datetime-local" value={valor.to} min={valor.from || undefined} onChange={(e) => set({ to: e.target.value })} className="h-9" />
        </label>
        {activo ? (
          <button type="button" className="text-[12.5px] text-muted hover:text-foreground hover:underline" onClick={() => set({ from: "", to: "" })}>
            Quitar fecha
          </button>
        ) : null}
      </div>
    </Popover>
  );
}
