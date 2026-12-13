"use client";

import { addDays, format, isSameDay, startOfWeek } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Popover } from "@/components/ui/overlays";
import { CalendarioMes, claveDia } from "@/features/contacts/components/calendario-mes";
import { cn } from "@/lib/utils";
import { TIPOS, tipoDe } from "../agenda";
import type { Task } from "../types";

/** La semana del día elegido, de lunes a domingo: cada día muestra un punto de color por tarea pendiente (máximo cuatro). */
export function TiraSemana({ dia, tareas, onElegir }: { dia: Date; tareas: Task[]; onElegir: (d: Date) => void }) {
  const [verMes, setVerMes] = useState(false);
  const lunes = startOfWeek(dia, { weekStartsOn: 1 });
  const hoy = new Date();
  const flecha = "hidden w-8 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-foreground sm:grid";
  return (
    <div className="rounded-2xl border border-border bg-surface p-2 shadow-card">
      <div className="mb-1 flex items-center justify-between px-2">
        <p className="text-[13px] font-semibold first-letter:uppercase">{format(lunes, "MMMM yyyy", { locale: es })}</p>
        <div className="flex items-center gap-1 text-[12px]">
          <button type="button" onClick={() => onElegir(addDays(dia, -7))} className="rounded-md p-1 text-muted hover:bg-surface-2 sm:hidden" aria-label="Semana anterior">
            <ChevronLeft className="size-4" />
          </button>
          {!isSameDay(dia, hoy) ? (
            <button type="button" onClick={() => onElegir(new Date())} className="rounded-md px-2 py-1 font-semibold text-brand hover:bg-brand-soft">
              Ir a hoy
            </button>
          ) : null}
          <Popover
            open={verMes}
            onOpenChange={setVerMes}
            align="end"
            label="Calendario del mes"
            className="w-72 p-3"
            trigger={
              <button type="button" className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-muted hover:bg-surface-2 hover:text-foreground">
                <CalendarDays className="size-3.5" aria-hidden /> Ver mes
              </button>
            }
          >
            <CalendarioMes
              valor={dia}
              marcados={new Set(tareas.map((t) => claveDia(new Date(t.dueAt))))}
              onChange={(d) => {
                setVerMes(false);
                onElegir(d);
              }}
            />
          </Popover>
          <button type="button" onClick={() => onElegir(addDays(dia, 7))} className="rounded-md p-1 text-muted hover:bg-surface-2 sm:hidden" aria-label="Semana siguiente">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="flex items-stretch gap-1">
        <button type="button" onClick={() => onElegir(addDays(dia, -7))} className={flecha} aria-label="Semana anterior">
          <ChevronLeft className="size-4" />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, i) => addDays(lunes, i)).map((d) => {
            const elegido = isSameDay(d, dia);
            const suyas = tareas.filter((t) => isSameDay(new Date(t.dueAt), d));
            return (
              <button
                key={d.toISOString()}
                type="button"
                onClick={() => onElegir(d)}
                aria-pressed={elegido}
                aria-label={`${format(d, "EEEE d 'de' MMMM", { locale: es })}: ${suyas.length} pendientes`}
                className={cn("flex flex-col items-center rounded-xl py-2 transition", elegido ? "bg-brand text-brand-foreground shadow-card" : "hover:bg-surface-2", isSameDay(d, hoy) && !elegido && "ring-1 ring-brand/40")}
              >
                <span className={cn("text-[11px] font-medium capitalize", !elegido && "text-muted")}>{format(d, "EEE", { locale: es }).replace(".", "")}</span>
                <span className="font-display text-lg leading-6 font-bold tabular-nums">{format(d, "d")}</span>
                <span className="mt-1 flex h-1.5 gap-0.5" aria-hidden>
                  {suyas.slice(0, 4).map((t) => (
                    <span key={t.id} className="size-1.5 rounded-full" style={{ background: elegido ? "currentColor" : TIPOS[tipoDe(t)].color }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => onElegir(addDays(dia, 7))} className={flecha} aria-label="Semana siguiente">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
