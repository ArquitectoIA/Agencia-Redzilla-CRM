"use client";

import { useState } from "react";
import { format, isSameDay } from "date-fns";
import { es } from "date-fns/locale";
import { BarChart3, Lock, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { PageContainer } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useMemberMap } from "@/features/team";
import { cn } from "@/lib/utils";
import { EQUIPOS, agrupar, cerradasElDia, equipoDe, nombreDelDia, resumir, tipoDe, type Vista } from "../agenda";
import { useTasks } from "../hooks/use-tasks";
import type { Task, TaskKind, TaskTeam } from "../types";
import { CumplimientoDialog } from "./cumplimiento-dialog";
import { FilaTarea } from "./fila-tarea";
import { PorTipo, ProximaTarea } from "./panel-lateral";
import { SeguimientoDialog } from "./seguimiento-dialog";
import { TiraSemana } from "./tira-semana";

const VACIO: Record<Vista, [string, string]> = {
  hoy: ["Tu día está libre 🙌", "No tienes nada pendiente para hoy. Crea una tarea o mira las próximas."],
  dia: ["Nada agendado este día", "Toca «Nueva tarea» para agendar algo en esta fecha."],
  atrasadas: ["Vas al día 🙌", "No hay nada atrasado."],
  proximas: ["Sin tareas próximas", "Agenda lo que sigue para que nada se enfríe."],
  hechas: ["Todavía no hay tareas cerradas", "Las que marques como hechas aparecen aquí."],
};

/** Cuánto va del día, en un anillo pequeño. */
function Anillo({ hechas, total }: { hechas: number; total: number }) {
  const porcentaje = total ? Math.round((hechas / total) * 100) : 0;
  return (
    <div className="relative grid size-16 shrink-0 place-items-center" role="img" aria-label={`${hechas} de ${total} tareas de hoy hechas`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--border)" strokeWidth="3.5" />
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--success)" strokeWidth="3.5" strokeLinecap="round" pathLength="100" strokeDasharray={`${porcentaje} 100`} className={cn("transition-all duration-500", !porcentaje && "opacity-0")} />
      </svg>
      <span className="text-[13px] font-bold tabular-nums">
        {hechas}/{total}
      </span>
    </div>
  );
}

export function TasksPage() {
  const account = useActiveAccount();
  const user = useSession((s) => s.user);
  const yo = user?.id;
  const esAsesor = account?.role === "ADVISOR";
  const puedeEditar = account?.role !== "VIEWER";
  const veInforme = account?.role === "OWNER" || account?.role === "ADMIN" || account?.role === "MANAGER";
  const [informe, setInforme] = useState(false);
  const [vista, setVista] = useState<Vista>("hoy"); // siempre se entra por Hoy
  const [dia, setDia] = useState(() => new Date());
  const [equipo, setEquipo] = useState<TaskTeam | "TODOS">("TODOS");
  const [deQuien, setDeQuien] = useState<"todas" | "mias">("todas");
  const [tipo, setTipo] = useState<TaskKind | null>(null);
  const [busqueda, setBusqueda] = useState("");
  /** `"nueva"` para crear; una tarea para editarla; vacío = cerrado. */
  const [dialogo, setDialogo] = useState<Task | "nueva" | null>(null);
  const members = useMemberMap();
  const pendientes = useTasks({ bucket: "open" });
  const hechas = useTasks({ bucket: "done" });

  // El servidor ya le manda al asesor solo lo suyo; aquí se aplican los filtros que elige la persona.
  const texto = busqueda.trim().toLowerCase();
  const delAlcance = (t: Task) => (equipo === "TODOS" || equipoDe(t) === equipo) && (deQuien === "todas" || t.assigneeId === yo);
  const coincide = (t: Task) => (!tipo || tipoDe(t) === tipo) && (!texto || `${t.title} ${t.person?.name ?? ""}`.toLowerCase().includes(texto));
  const pendientesDelAlcance = (pendientes.data ?? []).filter(delAlcance);
  const abiertas = pendientesDelAlcance.filter(coincide);
  const cerradas = (hechas.data ?? []).filter((t) => delAlcance(t) && coincide(t));

  const ahora = new Date();
  const numeros = resumir(abiertas, ahora);
  const grupos = agrupar(vista, abiertas, cerradas, dia, ahora);
  const siguiente = abiertas.filter((t) => new Date(t.dueAt) >= ahora).sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];

  // El avance del día: lo que ya se cerró hoy contra eso más lo que queda para hoy (incluido lo arrastrado).
  const hechasHoy = cerradasElDia((hechas.data ?? []).filter(delAlcance), ahora).filter((t) => t.status === "DONE").length;
  const pendientesHoy = pendientesDelAlcance.filter((t) => new Date(t.dueAt) < ahora || isSameDay(new Date(t.dueAt), ahora)).length;

  const elegirDia = (d: Date) => {
    setDia(d);
    setVista(isSameDay(d, new Date()) ? "hoy" : "dia");
  };
  const elegirPestana = (v: Vista) => {
    setVista(v);
    if (v === "hoy") setDia(new Date());
  };

  const pestanas: { valor: Vista; texto: string; numero: number; rojo?: boolean }[] = [
    { valor: "hoy", texto: "Hoy", numero: numeros.hoy },
    { valor: "atrasadas", texto: "Atrasadas", numero: numeros.atrasadas, rojo: numeros.atrasadas > 0 },
    { valor: "proximas", texto: "Próximas", numero: numeros.proximas },
    { valor: "hechas", texto: "Cerradas", numero: cerradas.length },
  ];
  const nombre = user?.name?.split(" ")[0];
  const saludo = ahora.getHours() < 12 ? "Buenos días" : ahora.getHours() < 19 ? "Buenas tardes" : "Buenas noches";

  return (
    <PageContainer className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Anillo hechas={hechasHoy} total={hechasHoy + pendientesHoy} />
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {saludo}
              {nombre ? `, ${nombre}` : ""}
            </h1>
            <p className="text-sm text-muted">
              {pendientesHoy ? `Tienes ${pendientesHoy} ${pendientesHoy === 1 ? "tarea" : "tareas"} por hacer hoy, ${format(ahora, "EEEE d 'de' MMMM", { locale: es })}.` : `Hoy, ${format(ahora, "EEEE d 'de' MMMM", { locale: es })}, no tienes pendientes.`}
            </p>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar tarea o cliente" aria-label="Buscar tarea o cliente" className="pl-9" />
          </div>
          {veInforme ? (
            <Button variant="secondary" onClick={() => setInforme(true)}>
              <BarChart3 /> <span className="sr-only sm:not-sr-only">Cumplimiento</span>
            </Button>
          ) : null}
          {puedeEditar ? (
            <Button variant="primary" onClick={() => setDialogo("nueva")}>
              <Plus /> Nueva tarea
            </Button>
          ) : null}
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <div className="min-w-0 space-y-3">
          <TiraSemana dia={dia} tareas={abiertas} onElegir={elegirDia} />

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Qué tareas ver" className="flex w-full justify-between gap-0.5 sm:w-auto sm:justify-start sm:gap-1">
              {pestanas.map((p) => (
                <button key={p.valor} type="button" aria-pressed={vista === p.valor} onClick={() => elegirPestana(p.valor)} className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-1.5 text-[12px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-[13px]", vista === p.valor ? "bg-foreground text-background" : "text-muted hover:bg-surface-2 hover:text-foreground")}>
                  {p.texto}
                  <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", p.rojo ? "bg-danger text-white" : vista === p.valor ? "bg-background/20" : "bg-surface-2")}>{p.numero}</span>
                </button>
              ))}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Select value={equipo} onChange={(e) => setEquipo(e.target.value as TaskTeam | "TODOS")} aria-label="Equipo" className="h-9 w-auto">
                <option value="TODOS">Todos los equipos</option>
                {Object.entries(EQUIPOS).map(([valor, t]) => (
                  <option key={valor} value={valor}>
                    {t}
                  </option>
                ))}
              </Select>
              {esAsesor ? (
                <span className="inline-flex items-center gap-1.5 text-[13px] text-muted">
                  <Lock className="size-3.5" aria-hidden /> Solo ves tus tareas
                </span>
              ) : (
                <Segmented value={deQuien} onChange={setDeQuien} options={[{ value: "todas", label: "Equipo" }, { value: "mias", label: "Mías" }]} />
              )}
            </div>
          </div>

          {vista === "dia" ? <h2 className="pt-1 font-display text-lg font-bold">{nombreDelDia(dia, ahora)}</h2> : null}

          {pendientes.isPending || hechas.isPending ? (
            <div className="space-y-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : pendientes.isError || hechas.isError ? (
            <Card className="p-6 text-center text-sm text-danger">
              No se pudieron cargar las tareas.{" "}
              <button type="button" className="font-semibold underline" onClick={() => void Promise.all([pendientes.refetch(), hechas.refetch()])}>
                Intentar de nuevo
              </button>
            </Card>
          ) : grupos.length ? (
            grupos.map((g) => (
              <section key={g.titulo} aria-label={g.titulo} className="space-y-2">
                <h3 className={cn("flex items-center gap-2 pt-1 text-[12px] font-bold tracking-wide uppercase", g.alerta ? "text-danger" : "text-muted")}>
                  {g.titulo}
                  <span className="tabular-nums">· {g.tareas.length}</span>
                  <span className="h-px flex-1 bg-border" aria-hidden />
                </h3>
                <ul className="space-y-2">
                  {g.tareas.map((t) => (
                    <FilaTarea key={t.id} t={t} ahora={ahora} responsable={members.get(t.assigneeId)?.name} fotoResponsable={members.get(t.assigneeId)?.avatarUrl} onEdit={puedeEditar && t.status === "OPEN" ? () => setDialogo(t) : undefined} />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <Card>
              <EmptyState compact title={texto || tipo ? "Sin resultados" : VACIO[vista][0]} description={texto || tipo ? "Prueba con otra búsqueda o quita el filtro de tipo." : VACIO[vista][1]} />
            </Card>
          )}

          {puedeEditar && (vista === "hoy" || vista === "dia") ? (
            <button type="button" onClick={() => setDialogo("nueva")} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border py-3 text-[13px] font-semibold text-muted transition hover:border-brand/40 hover:text-brand">
              <Plus className="size-4" /> Agregar tarea
            </button>
          ) : null}
        </div>

        <aside className="mx-auto w-full max-w-sm space-y-3 lg:sticky lg:top-4">
          <ProximaTarea t={siguiente} onEdit={puedeEditar ? setDialogo : undefined} />
          <PorTipo pendientes={pendientesDelAlcance} elegido={tipo} onElegir={setTipo} />
        </aside>
      </div>

      {informe ? <CumplimientoDialog onClose={() => setInforme(false)} /> : null}
      {dialogo ? <SeguimientoDialog tarea={dialogo === "nueva" ? undefined : dialogo} diaInicial={vista === "dia" ? dia : undefined} esAsesor={esAsesor} onClose={() => setDialogo(null)} /> : null}
    </PageContainer>
  );
}
