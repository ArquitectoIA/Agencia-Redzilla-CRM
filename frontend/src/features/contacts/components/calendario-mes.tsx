"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** «2026-12-09» en hora local: la llave de un día. */
export const claveDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const DIAS = ["L", "M", "X", "J", "V", "S", "D"];
const MES = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric" });

/**
 * Calendario de un mes (la semana empieza el lunes). Marca el día elegido, el de hoy y los días con algo agendado (un punto de
 * color: `marcados` trae las llaves de esos días). `desde` bloquea los días anteriores.
 */
export function CalendarioMes({ valor, onChange, marcados, desde }: { valor: Date; onChange: (d: Date) => void; marcados: Set<string>; desde?: Date }) {
  const [mes, setMes] = useState(() => new Date(valor.getFullYear(), valor.getMonth(), 1));
  const hoy = claveDia(new Date());
  const elegido = claveDia(valor);
  const primerDia = (mes.getDay() + 6) % 7; // lunes = 0
  const diasDelMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const celdas = [...Array.from({ length: primerDia }, () => null), ...Array.from({ length: diasDelMes }, (_, i) => new Date(mes.getFullYear(), mes.getMonth(), i + 1))];
  const limite = desde ? claveDia(desde) : null;
  const cambiar = (n: number) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));

  return (
    <div className="select-none">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => cambiar(-1)} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Mes anterior">
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-semibold" aria-live="polite">
          {mayuscula(MES.format(mes))}
        </p>
        <button type="button" onClick={() => cambiar(1)} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Mes siguiente">
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {DIAS.map((d) => (
          <span key={d} className="pb-1 text-[11px] font-semibold text-muted">
            {d}
          </span>
        ))}
        {celdas.map((d, i) => {
          if (!d) return <span key={`v${i}`} />;
          const k = claveDia(d);
          const bloqueado = limite !== null && k < limite;
          const on = k === elegido;
          return (
            <button
              key={k}
              type="button"
              disabled={bloqueado}
              onClick={() => onChange(d)}
              aria-pressed={on}
              aria-label={new Intl.DateTimeFormat("es-CO", { dateStyle: "full" }).format(d)}
              className={cn("relative mx-auto grid size-9 place-items-center rounded-full text-[13px] transition", on ? "bg-brand font-semibold text-brand-foreground" : "hover:bg-surface-2", k === hoy && !on && "font-semibold text-brand ring-1 ring-brand/40", bloqueado && "cursor-not-allowed opacity-35 hover:bg-transparent")}
            >
              {d.getDate()}
              {marcados.has(k) ? <span className={cn("absolute bottom-1 size-1 rounded-full", on ? "bg-brand-foreground" : "bg-brand")} aria-hidden /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
