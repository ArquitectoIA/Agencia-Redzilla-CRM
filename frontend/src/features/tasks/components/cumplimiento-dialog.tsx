"use client";

import { useState } from "react";
import { addMonths, addWeeks, format, startOfMonth, startOfWeek } from "date-fns";
import { AlarmClock, BarChart3, CheckCheck, Download, Hourglass, TimerReset } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Avatar, Skeleton } from "@/components/ui/primitives";
import { Seccion } from "@/features/contacts/components/dialogo-partes";
import { useMemberMap } from "@/features/team";
import { cn } from "@/lib/utils";
import { COLOR_EQUIPO, EQUIPOS, medir, type Cumplimiento } from "../agenda";
import { useCompliance } from "../hooks/use-tasks";
import type { TaskCumplimiento, TaskTeam } from "../types";

type Periodo = "semana" | "mes";
const PERIODOS: { id: Periodo; texto: string }[] = [
  { id: "semana", texto: "Esta semana" },
  { id: "mes", texto: "Este mes" },
];
type Fila = { id: string; nombre: string; foto?: string | null; color?: string } & Cumplimiento;

/** El tramo actual, o (con -1) el anterior. */
function rango(periodo: Periodo, salto = 0): [string, string] {
  const hoy = periodo === "semana" ? addWeeks(new Date(), salto) : addMonths(new Date(), salto);
  const desde = periodo === "semana" ? startOfWeek(hoy, { weekStartsOn: 1 }) : startOfMonth(hoy);
  const hasta = periodo === "semana" ? addWeeks(desde, 1) : addMonths(desde, 1);
  return [desde.toISOString(), hasta.toISOString()];
}

function agrupado(tareas: TaskCumplimiento[], llave: (t: TaskCumplimiento) => string, ahora: Date) {
  const grupos = new Map<string, TaskCumplimiento[]>();
  for (const t of tareas) grupos.set(llave(t), [...(grupos.get(llave(t)) ?? []), t]);
  return [...grupos].map(([id, lista]) => ({ id, ...medir(lista, ahora) })).sort((a, b) => (b.porcentaje ?? -1) - (a.porcentaje ?? -1));
}

/** Verde si la meta va bien, naranja a medias y rojo si se está quedando. */
const colorDeMeta = (p: number | null) => (p === null ? "var(--muted)" : p >= 80 ? "var(--success)" : p >= 50 ? "var(--warning)" : "var(--danger)");

/** Cuánto subió o bajó frente al periodo anterior; verde si eso es bueno. */
function Cambio({ ahora, antes, menosEsMejor, unidad = "" }: { ahora: number; antes: number; menosEsMejor?: boolean; unidad?: string }) {
  const dif = ahora - antes;
  if (!dif) return <span className="text-[11px] font-semibold text-muted">= igual</span>;
  const bueno = menosEsMejor ? dif < 0 : dif > 0;
  return (
    <span className={cn("text-[11px] font-bold tabular-nums", bueno ? "text-success" : "text-danger")}>
      {dif > 0 ? "▲" : "▼"} {Math.abs(dif)}
      {unidad}
    </span>
  );
}

/** El informe en un archivo que abre Excel. Un nombre que empiece como fórmula se escribe como texto. */
function descargar(periodo: Periodo, porAsesor: Fila[], porEquipo: Fila[]) {
  const celda = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const linea = (grupo: string, f: Fila) => [grupo, f.nombre, f.hechas, f.aTiempo, f.vencidas, f.porHacer, f.porcentaje === null ? "" : `${f.porcentaje}%`].map(celda).join(";");
  const texto = [["Grupo", "Nombre", "Hechas", "A tiempo", "Vencidas", "Por hacer", "Metas"].map(celda).join(";"), ...porAsesor.map((f) => linea("Asesor", f)), ...porEquipo.map((f) => linea("Equipo", f))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `estadisticas-${periodo}-${format(new Date(), "yyyy-MM-dd")}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Tabla({ titulo, filas }: { titulo: string; filas: Fila[] }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={titulo} className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] tracking-wide text-muted uppercase">
            <th className="py-1.5 text-left font-bold">{titulo}</th>
            <th className="px-1 py-1.5 text-center font-bold">Hechas</th>
            <th className="hidden px-1 py-1.5 text-center font-bold sm:table-cell">A tiempo</th>
            <th className="px-1 py-1.5 text-center font-bold">Vencidas</th>
            <th className="py-1.5 text-right font-bold sm:w-36">Metas</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id} className="border-b border-border last:border-0">
              <td className="py-2.5 font-semibold">
                <span className="flex items-center gap-2">
                  {f.color ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: f.color }} aria-hidden /> : <Avatar name={f.nombre} src={f.foto} size={28} className="max-sm:hidden" />}
                  {f.nombre}
                </span>
              </td>
              <td className="px-1 text-center tabular-nums">{f.hechas}</td>
              <td className="hidden px-1 text-center tabular-nums sm:table-cell">{f.aTiempo}</td>
              <td className={cn("px-1 text-center tabular-nums", f.vencidas > 0 && "font-semibold text-danger")}>{f.vencidas}</td>
              <td>
                <span className="flex items-center justify-end gap-2">
                  <span className="hidden h-2 flex-1 overflow-hidden rounded-full bg-surface-2 sm:block">
                    <span className="block h-full origin-left animate-[llena-linea_0.9s_ease-out_0.35s_backwards] rounded-full transition-all duration-700 motion-reduce:animate-none motion-reduce:transition-none" style={{ width: `${f.porcentaje ?? 0}%`, background: colorDeMeta(f.porcentaje) }} />
                  </span>
                  <span className="w-10 text-right font-bold tabular-nums" style={{ color: `color-mix(in oklab, ${colorDeMeta(f.porcentaje)} 75%, var(--foreground))` }}>{f.porcentaje === null ? "—" : `${f.porcentaje}%`}</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Para el gerente: cómo va cada asesor y cada equipo frente a sus tareas de la semana o del mes. */
export function CumplimientoDialog({ onClose }: { onClose: () => void }) {
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [desde, hasta] = rango(periodo);
  const { data, isPending, isError } = useCompliance(desde, hasta);
  const anterior = useCompliance(...rango(periodo, -1));
  const members = useMemberMap();
  const ahora = new Date();
  const tareas = data ?? [];
  const total = medir(tareas, ahora);
  const antes = anterior.data ? medir(anterior.data, ahora) : null;
  const conQue = periodo === "semana" ? "la semana pasada" : "el mes pasado";
  const porAsesor: Fila[] = agrupado(tareas, (t) => t.assigneeId, ahora).map((f) => ({ ...f, nombre: members.get(f.id)?.name ?? "Sin responsable activo", foto: members.get(f.id)?.avatarUrl }));
  const porEquipo: Fila[] = agrupado(tareas, (t) => t.team ?? "OTROS", ahora).map((f) => ({ ...f, nombre: EQUIPOS[f.id as TaskTeam], color: COLOR_EQUIPO[f.id as TaskTeam] }));
  const cifras = [
    { texto: "Hechas", valor: total.hechas, antes: antes?.hechas, icono: CheckCheck, color: "var(--success)" },
    { texto: "A tiempo", valor: total.aTiempo, antes: antes?.aTiempo, icono: TimerReset, color: "var(--info)" },
    { texto: "Vencidas", valor: total.vencidas, antes: antes?.vencidas, menosEsMejor: true, icono: AlarmClock, color: "var(--danger)" },
    { texto: "Por hacer", valor: total.porHacer, antes: undefined, icono: Hourglass, color: "var(--warning)" },
  ];

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      brand
      icon={<BarChart3 className="size-6" aria-hidden />}
      title="Estadísticas"
      description="Así va tu equipo con sus tareas."
      className="max-w-2xl"
      headerExtra={
        <div role="group" aria-label="Periodo" className="flex gap-2">
          {PERIODOS.map((p) => (
            <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)} className={cn("rounded-full px-3.5 py-1 text-[12.5px] font-semibold transition", periodo === p.id ? "bg-white text-brand shadow-sm" : "bg-black/15 text-white/80 hover:bg-black/25")}>
              {p.texto}
            </button>
          ))}
        </div>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
          <Button variant="primary" disabled={!tareas.length} onClick={() => descargar(periodo, porAsesor, porEquipo)}>
            <Download /> Descargar
          </Button>
        </>
      }
    >
      {isPending ? (
        <Skeleton className="h-48" />
      ) : isError ? (
        <p className="py-6 text-center text-sm text-danger">No se pudo cargar el informe.</p>
      ) : !tareas.length ? (
        <p className="py-10 text-center text-sm text-muted">No hay tareas con fecha en este periodo.</p>
      ) : (
        <div key={periodo} className="space-y-4 [&>*]:animate-[aparece_0.45s_ease-out_backwards] motion-reduce:[&>*]:animate-none [&>*:nth-child(2)]:[animation-delay:150ms] [&>*:nth-child(3)]:[animation-delay:300ms] [&>*:nth-child(4)]:[animation-delay:450ms]">
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <div className="relative grid size-32 shrink-0 place-items-center" role="img" aria-label={`Meta cumplida: ${total.porcentaje ?? 0}%`}>
              <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
                <circle cx="18" cy="18" r="15.5" fill="none" className="stroke-surface-2 dark:stroke-white/10" strokeWidth="4" />
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--brand)" strokeWidth="4" strokeLinecap="round" pathLength="100" strokeDasharray={`${total.porcentaje ?? 0} 100`} className={cn("animate-[llena-anillo_1s_ease-out_0.2s_backwards] transition-all duration-700 motion-reduce:animate-none motion-reduce:transition-none", !total.porcentaje && "opacity-0")} />
              </svg>
              <span className="text-center">
                <span className="block font-display text-2xl leading-none font-bold tabular-nums">{total.porcentaje === null ? "—" : `${total.porcentaje}%`}</span>
                <span className="text-[11px] text-muted">de la meta</span>
              </span>
            </div>
            <div className="grid w-full flex-1 grid-cols-2 gap-2">
              {cifras.map(({ texto, valor, antes: previo, menosEsMejor, icono: Icono, color }) => (
                <div key={texto} className="flex items-center gap-3 rounded-2xl border border-border p-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full text-white" style={{ background: color }}>
                    <Icono className="size-5" aria-hidden />
                  </span>
                  <span>
                    <span className="block font-display text-xl leading-none font-bold tabular-nums">{valor}</span>
                    <span className="text-[12px] text-muted">{texto}</span>
                    {previo === undefined ? null : (
                      <span className="block">
                        <Cambio ahora={valor} antes={previo} menosEsMejor={menosEsMejor} />
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <p className="-mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[12.5px] text-muted">
            {antes && antes.porcentaje !== null && total.porcentaje !== null ? (
              <>
                Meta frente a {conQue}: <Cambio ahora={total.porcentaje} antes={antes.porcentaje} unidad=" puntos" />
              </>
            ) : (
              `No hay datos de ${conQue} para comparar la meta.`
            )}
          </p>
          <Seccion titulo="Metas por asesor">
            <Tabla titulo="Asesor" filas={porAsesor} />
          </Seccion>
          <Seccion titulo="Metas por equipo">
            <Tabla titulo="Equipo" filas={porEquipo} />
          </Seccion>
        </div>
      )}
    </Dialog>
  );
}
