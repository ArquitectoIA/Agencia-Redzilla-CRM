"use client";

import { useMemo, useState } from "react";
import { format, isSameDay } from "date-fns";
import { es } from "date-fns/locale";
import { AlertTriangle, CalendarCheck2, CalendarDays, CheckCircle2, Lock, Plus, Sun, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Segmented, Skeleton } from "@/components/ui/primitives";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { CalendarioMes, claveDia } from "@/features/contacts/components/calendario-mes";
import { useMemberMap } from "@/features/team";
import { cn } from "@/lib/utils";
import { EQUIPOS, agrupar, equipoDe, nombreDelDia, resumir, type Vista } from "../agenda";
import { useTasks } from "../hooks/use-tasks";
import type { Task, TaskTeam } from "../types";
import { COLUMNAS, FilaTarea } from "./fila-tarea";
import { SeguimientoDialog } from "./seguimiento-dialog";

function Tarjeta({ activa, onClick, icono: Icono, titulo, numero, detalle, color }: { activa: boolean; onClick: () => void; icono: LucideIcon; titulo: string; numero: number; detalle: string; color: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={cn("rounded-2xl border-2 bg-surface p-3.5 text-left shadow-card transition hover:-translate-y-0.5", activa ? "" : "border-transparent")}
      style={activa ? { borderColor: color, background: `color-mix(in oklab, ${color} 7%, var(--surface))` } : undefined}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold">{titulo}</span>
        <span className="grid size-8 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${color} 14%, transparent)`, color }}>
          <Icono className="size-4" aria-hidden />
        </span>
      </span>
      <span className="mt-1 block font-display text-3xl font-bold tabular-nums">{numero}</span>
      <span className="block text-[12px] text-muted">{detalle}</span>
    </button>
  );
}

const VACIO: Record<Vista, [string, string]> = {
  hoy: ["Tu día está libre 🙌", "No tienes nada pendiente para hoy. Crea una tarea o mira las próximas."],
  dia: ["Nada agendado este día", "Toca «Nueva tarea» para agendar algo en esta fecha."],
  atrasadas: ["Vas al día 🙌", "No hay nada atrasado."],
  proximas: ["Sin tareas próximas", "Agenda lo que sigue para que nada se enfríe."],
  hechas: ["Todavía no hay tareas cerradas", "Las que marques como hechas aparecen aquí."],
};

export function TasksPage() {
  const account = useActiveAccount();
  const yo = useSession((s) => s.user?.id);
  const esAsesor = account?.role === "ADVISOR";
  const puedeEditar = account?.role !== "VIEWER";
  const [vista, setVista] = useState<Vista>("hoy"); // siempre se entra por Hoy
  const [dia, setDia] = useState(() => new Date());
  const [equipo, setEquipo] = useState<TaskTeam | "TODOS">("TODOS");
  const [deQuien, setDeQuien] = useState<"todas" | "mias">("todas");
  const [verCalendario, setVerCalendario] = useState(false);
  /** `"nueva"` para crear; una tarea para editarla; vacío = cerrado. */
  const [dialogo, setDialogo] = useState<Task | "nueva" | null>(null);
  const members = useMemberMap();
  const pendientes = useTasks({ bucket: "open" });
  const hechas = useTasks({ bucket: "done" });

  // El servidor ya le manda al asesor solo lo suyo; aquí se aplican los filtros que elige la persona.
  const visible = (t: Task) => (equipo === "TODOS" || equipoDe(t) === equipo) && (deQuien === "todas" || t.assigneeId === yo);
  const abiertas = (pendientes.data ?? []).filter(visible);
  const cerradas = (hechas.data ?? []).filter(visible);

  const ahora = new Date();
  const numeros = resumir(abiertas, ahora);
  const grupos = agrupar(vista, abiertas, cerradas, dia, ahora);
  const marcados = useMemo(() => new Set((pendientes.data ?? []).filter((t) => (equipo === "TODOS" || equipoDe(t) === equipo) && (deQuien === "todas" || t.assigneeId === yo)).map((t) => claveDia(new Date(t.dueAt)))), [pendientes.data, equipo, deQuien, yo]);

  const hechasHoy = cerradas.filter((t) => t.status === "DONE" && isSameDay(new Date(t.dueAt), ahora)).length;
  const totalHoy = numeros.hoy + hechasHoy;
  const elegir = (v: Vista) => {
    setVista(v);
    if (v === "hoy") setDia(new Date());
  };
  const elegirDia = (d: Date) => {
    setDia(d);
    setVista(isSameDay(d, new Date()) ? "hoy" : "dia");
    setVerCalendario(false);
  };

  const fechaLarga = format(vista === "dia" ? dia : ahora, "EEEE d 'de' MMMM", { locale: es });
  const titulo = { hoy: `Hoy, ${fechaLarga}`, dia: nombreDelDia(dia, ahora), atrasadas: "Atrasadas", proximas: "Próximas", hechas: "Cerradas" }[vista];

  return (
    <PageContainer className="space-y-4">
      <PageHeader
        title="Seguimientos"
        description="Tu agenda: qué hay que hacer, con quién y cuándo."
        actions={
          puedeEditar ? (
            <Button variant="primary" onClick={() => setDialogo("nueva")}>
              <Plus /> Nueva tarea
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tarjeta activa={vista === "hoy"} onClick={() => elegir("hoy")} icono={Sun} titulo="Hoy" numero={numeros.hoy} detalle="por hacer hoy" color="var(--brand)" />
        <Tarjeta activa={vista === "atrasadas"} onClick={() => elegir("atrasadas")} icono={AlertTriangle} titulo="Atrasadas" numero={numeros.atrasadas} detalle="ya se pasó la hora" color="var(--warning)" />
        <Tarjeta activa={vista === "proximas"} onClick={() => elegir("proximas")} icono={CalendarCheck2} titulo="Próximas" numero={numeros.proximas} detalle="de mañana en adelante" color="var(--info)" />
        <Tarjeta activa={vista === "hechas"} onClick={() => elegir("hechas")} icono={CheckCircle2} titulo="Cerradas" numero={cerradas.length} detalle="hechas o descartadas" color="var(--success)" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={equipo} onChange={setEquipo} options={[{ value: "TODOS", label: "Todos los equipos" }, ...Object.entries(EQUIPOS).map(([value, label]) => ({ value: value as TaskTeam, label }))]} />
        {esAsesor ? (
          <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-muted">
            <Lock className="size-3.5" aria-hidden /> Solo ves tus tareas
          </span>
        ) : (
          <div className="ml-auto">
            <Segmented value={deQuien} onChange={setDeQuien} options={[{ value: "todas", label: "Todo el equipo" }, { value: "mias", label: "Solo las mías" }]} />
          </div>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <Card className="order-2 overflow-hidden lg:order-1">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <h2 className="font-display text-lg font-bold first-letter:uppercase">{titulo}</h2>
            {vista === "hoy" && totalHoy ? (
              <div className="flex items-center gap-2 text-[12px] text-muted">
                <span className="h-2 w-28 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full rounded-full bg-success transition-all" style={{ width: `${(hechasHoy / totalHoy) * 100}%` }} />
                </span>
                <span>
                  <strong className="text-foreground tabular-nums">{hechasHoy}</strong> de {totalHoy} hechas
                </span>
              </div>
            ) : null}
          </div>

          {pendientes.isPending || hechas.isPending ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : pendientes.isError || hechas.isError ? (
            <div className="p-6 text-center text-sm text-danger">
              No se pudieron cargar las tareas.{" "}
              <button type="button" className="font-semibold underline" onClick={() => void Promise.all([pendientes.refetch(), hechas.refetch()])}>
                Intentar de nuevo
              </button>
            </div>
          ) : grupos.length ? (
            <>
              <div className={cn("hidden gap-x-3 border-b border-border py-2 pr-3 pl-5 text-[11px] font-semibold tracking-wide text-muted uppercase md:grid", COLUMNAS)}>
                <span />
                <span>Hora</span>
                <span>Tarea y cliente</span>
                <span>Equipo</span>
                <span title="Responsable">De</span>
                <span className="text-right">Acciones</span>
              </div>
              {grupos.map((g) => (
                <section key={g.titulo} aria-label={g.titulo}>
                  <h3 className={cn("flex items-center gap-2 bg-surface-2/60 px-5 py-1.5 text-[12px] font-semibold", g.alerta ? "text-danger" : "text-muted")}>
                    {g.titulo} <span className="tabular-nums">({g.tareas.length})</span>
                  </h3>
                  <ul className="divide-y divide-border">
                    {g.tareas.map((t) => (
                      <FilaTarea key={t.id} t={t} ahora={ahora} responsable={members.get(t.assigneeId)?.name} onEdit={puedeEditar && t.status === "OPEN" ? () => setDialogo(t) : undefined} />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          ) : (
            <EmptyState compact title={VACIO[vista][0]} description={VACIO[vista][1]} />
          )}
        </Card>

        <div className="order-1 lg:sticky lg:top-4 lg:order-2">
          <Button variant="ghost" className="w-full lg:hidden" onClick={() => setVerCalendario((v) => !v)} aria-expanded={verCalendario}>
            <CalendarDays /> {verCalendario ? "Ocultar calendario" : "Ver calendario"}
          </Button>
          <Card className={cn("mx-auto w-full max-w-sm p-4 lg:block", verCalendario ? "mt-2 block" : "hidden")}>
            {/* La llave hace que el calendario salte al mes del día elegido (por ejemplo al volver a «Hoy»). */}
            <CalendarioMes key={claveDia(dia)} valor={dia} onChange={elegirDia} marcados={marcados} />
            <p className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-[12px] text-muted">
              <span className="size-1.5 rounded-full bg-brand" aria-hidden /> Días con tareas pendientes
            </p>
          </Card>
        </div>
      </div>

      {dialogo ? <SeguimientoDialog tarea={dialogo === "nueva" ? undefined : dialogo} diaInicial={vista === "dia" ? dia : undefined} esAsesor={esAsesor} onClose={() => setDialogo(null)} /> : null}
    </PageContainer>
  );
}
