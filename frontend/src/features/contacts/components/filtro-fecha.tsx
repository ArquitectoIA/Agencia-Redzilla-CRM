"use client";

import { useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import type { ContactFilters } from "../types";

type Rango = Pick<ContactFilters, "dateField" | "from" | "to">;

/** «AAAA-MM-DDTHH:mm» en la hora local (lo que entiende el filtro). */
const local = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const hace = (ms: number) => local(new Date(Date.now() - ms));
const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const HORA = 3_600_000;

/** Atajos por fecha y hora de ingreso: un clic y listo. `to` vacío = hasta ahora. */
const ATAJOS: { id: string; texto: string; rango: () => { from: string; to: string } }[] = [
  { id: "hora", texto: "Última hora", rango: () => ({ from: hace(HORA), to: "" }) },
  { id: "24h", texto: "Últimas 24 horas", rango: () => ({ from: hace(24 * HORA), to: "" }) },
  { id: "hoy", texto: "Hoy", rango: () => ({ from: local(inicioDelDia(new Date())), to: "" }) },
  { id: "ayer", texto: "Ayer", rango: () => ({ from: local(new Date(inicioDelDia(new Date()).getTime() - 24 * HORA)), to: local(inicioDelDia(new Date())) }) },
  { id: "7d", texto: "Últimos 7 días", rango: () => ({ from: hace(7 * 24 * HORA), to: "" }) },
  { id: "30d", texto: "Últimos 30 días", rango: () => ({ from: hace(30 * 24 * HORA), to: "" }) },
  { id: "mes", texto: "Este mes", rango: () => ({ from: local(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), to: "" }) },
];

/** «1 dic, 3:30 p. m.» de una fecha y hora (AAAA-MM-DDTHH:mm). */
const corto = (v: string) => new Date(v).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Texto del botón cuando no se eligió un atajo: «Fecha» o el rango («1 dic, 8:00 a. m. – 8 dic, 5:00 p. m.»). */
export function textoRango({ from, to }: Pick<Rango, "from" | "to">) {
  if (!from && !to) return "Fecha";
  if (from && to) return `${corto(from)} – ${corto(to)}`;
  return from ? `Desde ${corto(from)}` : `Hasta ${corto(to)}`;
}

/**
 * Filtro por cuándo entró el contacto (fecha y hora): se elige un atajo y ya. Sin escribir día, mes, año ni hora.
 */
export function FiltroFecha({ valor, onChange }: { valor: Rango; onChange: (r: Rango) => void }) {
  const activo = !!(valor.from || valor.to);
  // El atajo elegido en esta sesión: mientras el filtro siga siendo el suyo, el botón dice su nombre.
  const [elegido, setElegido] = useState<{ id: string; from: string } | null>(null);
  const atajo = elegido && elegido.from === valor.from && activo ? ATAJOS.find((a) => a.id === elegido.id) : undefined;
  const aplicar = (a: (typeof ATAJOS)[number]) => {
    const r = a.rango();
    setElegido({ id: a.id, from: r.from });
    onChange({ dateField: "created", ...r });
  };
  return (
    <Popover
      label="Filtrar por fecha y hora"
      className="w-60"
      trigger={
        <button
          type="button"
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm transition", activo ? "border-brand/40 bg-brand/5 text-foreground hover:bg-surface-2" : "border-border bg-surface text-muted hover:bg-surface-2")}
        >
          <CalendarDays className="size-4" aria-hidden />
          {atajo ? atajo.texto : textoRango(valor)}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </button>
      }
    >
      <p className="mb-1.5 px-2 text-[11px] font-semibold tracking-wider text-muted uppercase">Cuándo entró</p>
      <ul role="group" aria-label="Cuándo entró" className="space-y-0.5">
        {ATAJOS.map((a) => {
          const on = atajo?.id === a.id;
          return (
            <li key={a.id}>
              <button type="button" role="radio" aria-checked={on} onClick={() => aplicar(a)} className={cn("flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2", on && "font-semibold")}>
                {a.texto}
                {on ? <Check className="size-4 text-brand" aria-hidden /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {activo ? (
        <div className="mt-2 border-t border-border pt-2">
          <button type="button" className="cursor-pointer px-2 text-[12.5px] text-muted hover:text-foreground hover:underline" onClick={() => { setElegido(null); onChange({ dateField: "created", from: "", to: "" }); }}>
            Quitar fecha
          </button>
        </div>
      ) : null}
    </Popover>
  );
}
