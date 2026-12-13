"use client";

import { useState } from "react";
import { addMonths, addWeeks, startOfMonth, startOfWeek } from "date-fns";
import { Segmented, Skeleton } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { useMemberMap } from "@/features/team";
import { cn } from "@/lib/utils";
import { EQUIPOS, medir, type Cumplimiento } from "../agenda";
import { useCompliance } from "../hooks/use-tasks";
import type { TaskCumplimiento, TaskTeam } from "../types";

type Periodo = "semana" | "mes";

function rango(periodo: Periodo): [string, string] {
  const desde = periodo === "semana" ? startOfWeek(new Date(), { weekStartsOn: 1 }) : startOfMonth(new Date());
  const hasta = periodo === "semana" ? addWeeks(desde, 1) : addMonths(desde, 1);
  return [desde.toISOString(), hasta.toISOString()];
}

function agrupado(tareas: TaskCumplimiento[], llave: (t: TaskCumplimiento) => string, ahora: Date) {
  const grupos = new Map<string, TaskCumplimiento[]>();
  for (const t of tareas) grupos.set(llave(t), [...(grupos.get(llave(t)) ?? []), t]);
  return [...grupos].map(([id, lista]) => ({ id, ...medir(lista, ahora) })).sort((a, b) => (b.porcentaje ?? -1) - (a.porcentaje ?? -1));
}

function Tabla({ titulo, filas }: { titulo: string; filas: ({ id: string; nombre: string } & Cumplimiento)[] }) {
  return (
    <table aria-label={titulo} className="w-full text-[13px]">
      <thead>
        <tr className="border-b border-border text-left text-[11px] text-muted">
          <th className="py-1.5 font-bold">{titulo}</th>
          <th className="w-14 py-1.5 text-right font-bold">Hechas</th>
          <th className="w-[4.5rem] py-1.5 text-right font-bold">A tiempo</th>
          <th className="w-[4.5rem] py-1.5 text-right font-bold">Vencidas</th>
          <th className="w-20 py-1.5 text-right font-bold">Cumple</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((f) => (
          <tr key={f.id} className="border-b border-border last:border-0">
            <td className="py-2 font-semibold">{f.nombre}</td>
            <td className="py-2 text-right tabular-nums">{f.hechas}</td>
            <td className="py-2 text-right tabular-nums">{f.aTiempo}</td>
            <td className={cn("py-2 text-right tabular-nums", f.vencidas > 0 && "font-semibold text-danger")}>{f.vencidas}</td>
            <td className="py-2 text-right">
              <span className="font-bold tabular-nums">{f.porcentaje === null ? "—" : `${f.porcentaje}%`}</span>
              <span className="mt-1 ml-auto block h-1 w-14 overflow-hidden rounded-full bg-surface-2">
                <span className="block h-full rounded-full bg-success" style={{ width: `${f.porcentaje ?? 0}%` }} />
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Para el gerente: cómo va cada asesor y cada equipo con las tareas de la semana o del mes. */
export function CumplimientoDialog({ onClose }: { onClose: () => void }) {
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [desde, hasta] = rango(periodo);
  const { data, isPending, isError } = useCompliance(desde, hasta);
  const members = useMemberMap();
  const ahora = new Date();
  const tareas = data ?? [];
  const total = medir(tareas, ahora);
  const porAsesor = agrupado(tareas, (t) => t.assigneeId, ahora).map((f) => ({ ...f, nombre: members.get(f.id)?.name ?? "Sin responsable activo" }));
  const porEquipo = agrupado(tareas, (t) => t.team ?? "OTROS", ahora).map((f) => ({ ...f, nombre: EQUIPOS[f.id as TaskTeam] }));

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Cumplimiento" className="sm:max-w-xl">
      <div className="space-y-4">
        <Segmented value={periodo} onChange={setPeriodo} label="Periodo" options={[{ value: "semana", label: "Esta semana" }, { value: "mes", label: "Este mes" }]} />
        {isPending ? (
          <Skeleton className="h-40" />
        ) : isError ? (
          <p className="py-6 text-center text-sm text-danger">No se pudo cargar el informe.</p>
        ) : !tareas.length ? (
          <p className="py-6 text-center text-sm text-muted">No hay tareas con fecha en este periodo.</p>
        ) : (
          <>
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
              <strong className="text-lg tabular-nums">{total.porcentaje === null ? "—" : `${total.porcentaje}%`}</strong> de cumplimiento · {total.hechas} hechas, {total.vencidas} vencidas y {total.porHacer} por hacer.
            </p>
            <Tabla titulo="Asesor" filas={porAsesor} />
            <Tabla titulo="Equipo" filas={porEquipo} />
          </>
        )}
      </div>
    </Dialog>
  );
}
