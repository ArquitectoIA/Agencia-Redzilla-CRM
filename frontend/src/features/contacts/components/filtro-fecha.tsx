"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { Input, Segmented } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ContactFilters } from "../types";

type Rango = Pick<ContactFilters, "dateField" | "from" | "to">;

/** AAAA-MM-DD de un día, en la hora de quien mira (no en UTC, para que «hoy» sea hoy). */
export const aDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sumarDias = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
};
/** Los últimos `n` días contando hoy. */
export const ultimosDias = (n: number) => ({ from: aDia(sumarDias(-(n - 1))), to: aDia(new Date()) });

const ATAJOS: { label: string; rango: () => { from: string; to: string } }[] = [
  { label: "Hoy", rango: () => ({ from: aDia(new Date()), to: aDia(new Date()) }) },
  { label: "Ayer", rango: () => ({ from: aDia(sumarDias(-1)), to: aDia(sumarDias(-1)) }) },
  { label: "Últimos 7 días", rango: () => ultimosDias(7) },
  { label: "Últimos 30 días", rango: () => ultimosDias(30) },
  {
    label: "Este mes",
    rango: () => {
      const h = new Date();
      return { from: aDia(new Date(h.getFullYear(), h.getMonth(), 1)), to: aDia(h) };
    },
  },
  {
    label: "Mes pasado",
    rango: () => {
      const h = new Date();
      return { from: aDia(new Date(h.getFullYear(), h.getMonth() - 1, 1)), to: aDia(new Date(h.getFullYear(), h.getMonth(), 0)) };
    },
  },
];

const corto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });

/** Texto del botón: «Fecha» o el rango elegido («1 dic – 8 dic»). */
export function textoRango({ from, to }: Pick<Rango, "from" | "to">) {
  if (!from && !to) return "Fecha";
  if (from && to) return from === to ? corto(from) : `${corto(from)} – ${corto(to)}`;
  return from ? `Desde ${corto(from)}` : `Hasta ${corto(to)}`;
}

/**
 * Filtro por calendario: atajos (hoy, últimos 7 días…) o un rango a mano con el calendario del navegador. Se elige si el rango
 * mira cuándo entró el contacto (por ejemplo, quién llegó por pauta esa semana) o cuándo fue su último mensaje.
 */
export function FiltroFecha({ valor, onChange }: { valor: Rango; onChange: (r: Rango) => void }) {
  const activo = !!(valor.from || valor.to);
  const set = (parte: Partial<Rango>) => onChange({ ...valor, ...parte });
  return (
    <Popover
      label="Filtrar por fecha"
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
        <div className="flex flex-wrap gap-1.5">
          {ATAJOS.map((a) => {
            const r = a.rango();
            const on = valor.from === r.from && valor.to === r.to;
            return (
              <button key={a.label} type="button" aria-pressed={on} onClick={() => set(r)} className={cn("rounded-full border px-3 py-1 text-[12.5px] transition", on ? "border-brand bg-brand/10 font-medium text-brand" : "border-border hover:bg-surface-2")}>
                {a.label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[12px] text-muted">
            Desde
            <Input type="date" value={valor.from} max={valor.to || undefined} onChange={(e) => set({ from: e.target.value })} className="h-9" />
          </label>
          <label className="space-y-1 text-[12px] text-muted">
            Hasta
            <Input type="date" value={valor.to} min={valor.from || undefined} onChange={(e) => set({ to: e.target.value })} className="h-9" />
          </label>
        </div>
        {activo ? (
          <button type="button" className="text-[12.5px] text-muted hover:text-foreground hover:underline" onClick={() => set({ from: "", to: "" })}>
            Quitar fecha
          </button>
        ) : null}
      </div>
    </Popover>
  );
}
