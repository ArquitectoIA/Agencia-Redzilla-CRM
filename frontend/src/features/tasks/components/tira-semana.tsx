"use client";

import { addDays, format, isSameDay, startOfWeek } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Popover } from "@/components/ui/overlays";
import { CalendarioMes, claveDia } from "@/features/contacts/components/calendario-mes";
import { cn } from "@/lib/utils";
import { TIPOS, tipoDe } from "../agenda";
import { festivo } from "../calendario";
import type { Task } from "../types";

/** La semana del día elegido, de lunes a domingo: cada día muestra un punto de color por tarea pendiente (máximo cuatro). */
export function TiraSemana({ dia, tareas, onElegir }: { dia: Date; tareas: Task[]; onElegir: (d: Date) => void }) {
  const [verMes, setVerMes] = useState(false);
  const lunes = startOfWeek(dia, { weekStartsOn: 1 });
  const hoy = new Date();
  const flecha = "hidden size-9 shrink-0 place-items-center self-center rounded-full border border-border bg-surface text-muted transition hover:text-foreground sm:grid";
  return (
    <div>
      <div className="mb-2 flex items-center justify-between px-1">
        <p className="text-[14px] font-bold first-letter:uppercase">{format(lunes, "MMMM yyyy", { locale: es })}</p>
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
      <div className="flex items-stretch gap-1.5 sm:gap-2">
        <button type="button" onClick={() => onElegir(addDays(dia, -7))} className={flecha} aria-label="Semana anterior">
          <ChevronLeft className="size-4" />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1.5 sm:gap-2.5">
          {Array.from({ length: 7 }, (_, i) => addDays(lunes, i)).map((d) => {
            const elegido = isSameDay(d, dia);
            const suyas = tareas.filter((t) => isSameDay(new Date(t.dueAt), d));
            const fiesta = festivo(d);
            return (
              <button
                key={d.toISOString()}
                type="button"
                onClick={() => onElegir(d)}
                aria-pressed={elegido}
                aria-label={`${format(d, "EEEE d 'de' MMMM", { locale: es })}: ${suyas.length} pendientes${fiesta ? `, festivo: ${fiesta}` : ""}`}
                title={fiesta ? `Festivo: ${fiesta}` : undefined}
                className={cn("relative flex h-[3.75rem] flex-col items-center justify-center gap-0.5 rounded-2xl border transition", elegido ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface hover:border-brand/40", isSameDay(d, hoy) && !elegido && "border-brand/50")}
              >
                <span className={cn("text-[11px] leading-none font-medium capitalize", !elegido && "text-muted")}>{format(d, "EEE", { locale: es }).replace(".", "")}</span>
                <span className="font-display text-lg leading-none font-bold tabular-nums">{format(d, "d")}</span>
                {fiesta ? <span className={cn("absolute top-1 right-1 size-2 rounded-full", elegido ? "bg-white" : "bg-warning")} aria-hidden /> : null}
                <span className={cn("flex gap-0.5", !suyas.length && "hidden")} aria-hidden>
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
