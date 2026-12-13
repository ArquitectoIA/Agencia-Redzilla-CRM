"use client";

import { useCallback, useEffect, useState } from "react";
import { format, isSameDay } from "date-fns";
import { es } from "date-fns/locale";
import { BarChart3, CircleAlert, ListChecks, Lock, PanelRightClose, PanelRightOpen, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { PageContainer } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useBarra } from "@/features/shell/store/barra.store";
import { useMemberMap } from "@/features/team";
import { cn } from "@/lib/utils";
import { COLUMNAS, EQUIPOS, PERIODOS, agrupar, cerradasElDia, coincideTexto, delPeriodo, encontradas, equipoDe, nombreDelDia, resumir, tipoDe, type Periodo, type Vista } from "../agenda";
import { useTasks } from "../hooks/use-tasks";
import type { Task, TaskKind, TaskTeam } from "../types";
import { BarraSeleccion } from "./barra-seleccion";
import { Celebracion } from "./celebracion";
import { ResultadoDialog } from "./cierre-dialogos";
import { Grupos, type Forma } from "./vistas-agenda";
import { Tablero } from "./tablero";
import { CumplimientoDialog } from "./cumplimiento-dialog";
import { FilaTarea } from "./fila-tarea";
import { ProximaTarea } from "./panel-lateral";
import { PorTipo } from "./por-tipo";
import { useRaya } from "@/features/contacts/components/raya-pestana";
import { SeguimientoDialog } from "./seguimiento-dialog";
import { TiraSemana } from "./tira-semana";

const VACIO: Record<Vista, [string, string]> = {
  pendientes: ["Nada pendiente 🙌", "Crea una tarea para que nada se enfríe."],
  dia: ["Nada para este día", "Toca «Nueva tarea» para agendar algo en esta fecha."],
  vencidas: ["Vas al día 🙌", "No hay nada vencido."],
  finalizadas: ["Todavía no hay tareas finalizadas", "Las que marques como hechas aparecen aquí."],
  descartadas: ["Nada descartado", "Lo que descartes queda aquí, y lo puedes recuperar."],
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

/** La hora, al día: la cuenta regresiva avanza sola. */
function useAhora() {
  const [, setVuelta] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setVuelta((v) => v + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  return new Date();
}

export function TasksPage() {
  const account = useActiveAccount();
  const user = useSession((s) => s.user);
  const yo = user?.id;
  const esAsesor = account?.role === "ADVISOR";
  const puedeEditar = account?.role !== "VIEWER";
  const veInforme = account?.role === "OWNER" || account?.role === "ADMIN" || account?.role === "MANAGER";
  const [informe, setInforme] = useState(false);
  const [vista, setVista] = useState<Vista>("dia"); // siempre se entra por Hoy
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [dia, setDia] = useState(() => new Date());
  const [equipo, setEquipo] = useState<TaskTeam | "TODOS">("TODOS");
  const [soloMias, setSoloMias] = useState(false);
  // El «Modo Compacto» de arriba también pliega este panel; el botón de la agenda lo puede volver a abrir.
  const compacto = useBarra((s) => s.activas.compacto);
  const [panel, setPanel] = useState({ compacto, visible: !compacto });
  if (panel.compacto !== compacto) setPanel({ compacto, visible: !compacto });
  const conPanel = panel.visible;
  const [tipo, setTipo] = useState<TaskKind | null>(null);
  /** `"nueva"` para crear; una tarea para editarla; vacío = cerrado. */
  const [dialogo, setDialogo] = useState<Task | "nueva" | null>(null);
  const [forma, setForma] = useState<Forma>("lista");
  const [habiaPorHacer, setHabiaPorHacer] = useState(false);
  const [fiesta, setFiesta] = useState(false);
  const cerrarFiesta = useCallback(() => setFiesta(false), []);
  const [busqueda, setBusqueda] = useState("");
  const [asesor, setAsesor] = useState("TODOS");
  const [porAprobar, setPorAprobar] = useState(false);
  /** Vacío = no se está seleccionando. */
  const [marcadas, setMarcadas] = useState<Set<string> | null>(null);
  /** La tarea recién hecha a la que se le puede anotar el resultado. */
  const [porAnotar, setPorAnotar] = useState<Task | null>(null);
  const members = useMemberMap();
  const { lista: listaPestanas, raya } = useRaya();
  const pendientes = useTasks({ bucket: "open" });
  const hechas = useTasks({ bucket: "done" });

  // El servidor ya le manda al asesor solo lo suyo; aquí se aplican los filtros que elige la persona.
  const delAlcance = (t: Task) => (equipo === "TODOS" || equipoDe(t) === equipo) && (soloMias ? t.assigneeId === yo : asesor === "TODOS" || t.assigneeId === asesor);
  const coincide = (t: Task) => (!tipo || tipoDe(t) === tipo) && (!busqueda.trim() || coincideTexto(t, busqueda));
  const pendientesDelAlcance = (pendientes.data ?? []).filter(delAlcance);
  const abiertas = pendientesDelAlcance.filter(coincide);
  const cerradas = (hechas.data ?? []).filter((t) => delAlcance(t) && coincide(t));

  const ahora = useAhora();
  const numeros = resumir(abiertas, ahora);
  const apruebaDescartes = veInforme;
  const esperando = apruebaDescartes ? pendientesDelAlcance.filter((t) => t.discardRequestedAt) : [];
  const revisando = porAprobar && esperando.length > 0;
  const buscando = !!busqueda.trim();
  // Buscar y revisar solicitudes miran en todo, sin importar la pestaña.
  const grupos = revisando ? encontradas(esperando, [], ahora) : buscando ? encontradas(abiertas, cerradas, ahora) : agrupar(vista, abiertas, cerradas, dia, ahora);
  const seleccionables = grupos.flatMap((g) => g.tareas).filter((t) => t.status === "OPEN").map((t) => t.id);
  const elegidas = seleccionables.filter((id) => marcadas?.has(id));
  const marcar = (id: string) =>
    setMarcadas((antes) => {
      const nuevas = new Set(antes);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });
  const siguiente = abiertas.filter((t) => new Date(t.dueAt) >= ahora).sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];

  // El avance del día: lo que ya se cerró hoy contra eso más lo que queda para hoy (incluido lo arrastrado).
  const hechasHoy = cerradasElDia((hechas.data ?? []).filter(delAlcance), ahora).filter((t) => t.status === "DONE").length;
  const pendientesHoy = pendientesDelAlcance.filter((t) => new Date(t.dueAt) < ahora || isSameDay(new Date(t.dueAt), ahora)).length;

  // La fiesta es por terminar el día completo, sin filtros: solo si había algo por hacer y ya se cerró.
  if (pendientes.data && hechas.data) {
    const quedan = pendientes.data.some((t) => new Date(t.dueAt) < ahora || isSameDay(new Date(t.dueAt), ahora));
    if (quedan && !habiaPorHacer) setHabiaPorHacer(true);
    else if (!quedan && habiaPorHacer && cerradasElDia(hechas.data, ahora).some((t) => t.status === "DONE")) {
      setHabiaPorHacer(false);
      setFiesta(true);
    }
  }

  const pintar = (t: Task, orden: number) => (
    <FilaTarea key={t.id} orden={orden} sinDeslizar={enTablero} esAsesor={esAsesor} apruebaDescartes={apruebaDescartes} onHecha={setPorAnotar} elegida={marcadas?.has(t.id)} onElegir={marcadas && !enTablero && puedeEditar && t.status === "OPEN" ? () => marcar(t.id) : undefined} t={t} ahora={ahora} puedeChatear={puedeEditar} puedeRecuperar={puedeEditar} responsable={members.get(t.assigneeId)?.name} fotoResponsable={members.get(t.assigneeId)?.avatarUrl} onEdit={puedeEditar && t.status === "OPEN" ? () => setDialogo(t) : undefined} />
  );

  const limpiarBusqueda = () => {
    setBusqueda("");
    setPorAprobar(false);
  };
  const elegirDia = (d: Date) => {
    limpiarBusqueda();
    setDia(d);
    setVista("dia");
  };
  const enTablero = forma === "tablero";
  // «Hoy» es el día que esté elegido en el calendario (al entrar, el de hoy) y solo muestra lo de ese día.
  const pestanaDelDia = { id: "hoy", texto: "Hoy", numero: abiertas.filter((t) => isSameDay(new Date(t.dueAt), dia)).length, activa: vista === "dia", elegir: () => setVista("dia") };
  const delTablero = vista === "dia" ? grupos.flatMap((g) => g.tareas) : delPeriodo(periodo, abiertas, cerradas, ahora);
  /** En la lista se navega por estado; en el tablero (que ya los muestra en columnas), por tramo de tiempo. */
  const pestanas: { id: string; texto: string; numero: number; rojo?: boolean; activa: boolean; elegir: () => void }[] = enTablero
    ? [pestanaDelDia, ...(Object.keys(PERIODOS) as Periodo[]).map((k) => ({
        id: k,
        texto: PERIODOS[k],
        numero: delPeriodo(k, abiertas, [], ahora).length,
        activa: vista !== "dia" && periodo === k,
        elegir: () => {
          setPeriodo(k);
          setVista("pendientes");
        },
      }))]
    : [
        pestanaDelDia,
        { id: "pendientes", texto: "Pendientes", numero: numeros.pendientes, activa: vista === "pendientes", elegir: () => setVista("pendientes") },
        { id: "vencidas", texto: "Vencidas", numero: numeros.vencidas, rojo: numeros.vencidas > 0, activa: vista === "vencidas", elegir: () => setVista("vencidas") },
        { id: "finalizadas", texto: "Finalizadas", numero: cerradas.filter((t) => t.status === "DONE").length, activa: vista === "finalizadas", elegir: () => setVista("finalizadas") },
        { id: "descartadas", texto: "Descartadas", numero: cerradas.filter((t) => t.status === "DISMISSED").length, activa: vista === "descartadas", elegir: () => setVista("descartadas") },
      ];
  const nombre = user?.name?.split(" ")[0];
  const saludo = ahora.getHours() < 12 ? "Buenos días" : ahora.getHours() < 19 ? "Buenas tardes" : "Buenas noches";

  return (
    <PageContainer className="space-y-4 max-md:pb-24">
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
          {veInforme ? (
            <Button variant="secondary" onClick={() => setInforme(true)}>
              <BarChart3 /> <span className="sr-only sm:not-sr-only">Estadísticas</span>
            </Button>
          ) : null}
          {puedeEditar ? (
            <Button variant="primary" onClick={() => setDialogo("nueva")}>
              <Plus /> Nueva tarea
            </Button>
          ) : null}
        </div>
      </header>

      <div className={cn("grid items-start gap-4 transition-[grid-template-columns,column-gap] duration-300 ease-out motion-reduce:transition-none", conPanel ? "lg:grid-cols-[minmax(0,1fr)_18.5rem]" : "lg:grid-cols-[minmax(0,1fr)_0rem] lg:gap-x-0")}>
        <div className="@container min-w-0 space-y-4">
          <TiraSemana dia={dia} tareas={abiertas} onElegir={elegirDia} />

          <label className="relative mt-8 block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar tareas" placeholder="Buscar por tarea, contacto o nota" className="h-[2.125rem] pl-9 text-[13px]" />
          </label>

          {esperando.length ? (
            <button type="button" aria-pressed={revisando} onClick={() => { setPorAprobar(!revisando); setForma("lista"); setBusqueda(""); }} className={cn("flex w-full items-center gap-2 rounded-xl border border-warning px-3 py-2 text-left text-[13px] font-semibold transition", revisando ? "bg-warning/15" : "hover:bg-warning/10")}>
              <CircleAlert className="size-4 shrink-0 text-warning" aria-hidden />
              {esperando.length === 1 ? "1 tarea espera tu aprobación para descartarse" : `${esperando.length} tareas esperan tu aprobación para descartarse`}
              <span className="ml-auto text-muted">{revisando ? "Volver" : "Revisar"}</span>
            </button>
          ) : null}

          {/* A la izquierda, de quién es el trabajo; a la derecha, cómo verlo. Todos del mismo alto. */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Angosto: los filtros de a dos por fila, del mismo ancho. */}
            <div className="grid w-full grid-cols-2 items-center gap-2 @[40rem]:flex @[40rem]:w-auto">
              <Select value={equipo} onChange={(e) => setEquipo(e.target.value as TaskTeam | "TODOS")} aria-label="Equipo" className="h-[2.125rem] w-full text-[13px] @[40rem]:w-40">
                <option value="TODOS">Todos los equipos</option>
                {Object.entries(EQUIPOS).map(([valor, t]) => (
                  <option key={valor} value={valor}>
                    {t}
                  </option>
                ))}
              </Select>
              {!esAsesor && !soloMias ? (
                <Select value={asesor} onChange={(e) => setAsesor(e.target.value)} aria-label="Asesor" className="h-[2.125rem] w-full text-[13px] @[40rem]:w-40">
                  <option value="TODOS">Todos los asesores</option>
                  {[...members.values()].map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              ) : null}
              {esAsesor ? (
                <span className="inline-flex items-center gap-1.5 text-[13px] text-muted">
                  <Lock className="size-3.5" aria-hidden /> Solo ves tus tareas
                </span>
              ) : (
                <button type="button" aria-pressed={soloMias} onClick={() => setSoloMias((v) => !v)} className={cn("inline-flex h-[2.125rem] items-center justify-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition", soloMias ? "border-brand bg-brand text-white" : "border-border-input bg-transparent text-muted hover:text-foreground")}>
                  Mis tareas
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {puedeEditar && !enTablero ? (
                <button type="button" aria-pressed={!!marcadas} onClick={() => setMarcadas(marcadas ? null : new Set())} aria-label="Seleccionar" title="Seleccionar varias" className={cn("inline-flex h-[2.125rem] items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition", marcadas ? "border-brand bg-brand text-white" : "border-border-input bg-transparent text-muted hover:text-foreground")}>
                  <ListChecks className="size-4" aria-hidden /> <span className="hidden @[52rem]:inline">Seleccionar</span>
                </button>
              ) : null}
              <Segmented value={forma} onChange={setForma} deslizante options={[{ value: "lista", label: "Lista" }, { value: "tablero", label: "Tablero" }]} />
              <button type="button" onClick={() => setPanel((p) => ({ ...p, visible: !p.visible }))} aria-pressed={!conPanel} aria-label={conPanel ? "Ocultar el panel" : "Mostrar el panel"} title={conPanel ? "Ocultar el panel" : "Mostrar el panel"} className={cn("hidden size-[2.125rem] place-items-center rounded-lg border transition hover:border-brand hover:bg-brand hover:text-white lg:grid", conPanel ? "border-border-input bg-transparent text-muted" : "border-brand bg-brand text-white")}>
                {conPanel ? <PanelRightClose className="size-4" aria-hidden /> : <PanelRightOpen className="size-4" aria-hidden />}
              </button>
            </div>
          </div>

          {/* Las pestañas, al centro. */}
          <div className="flex justify-center border-b border-border">
            <div ref={listaPestanas} role="tablist" aria-label="Qué tareas ver" className="relative flex max-w-full gap-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none] sm:gap-3 [&::-webkit-scrollbar]:hidden">
              {pestanas.map((p) => (
                <button key={p.id} type="button" role="tab" aria-selected={p.activa} onClick={() => {
                  limpiarBusqueda();
                  p.elegir();
                }} className={cn("flex shrink-0 flex-col items-center gap-0.5 px-0.5 py-2 text-[11.5px] font-medium transition-colors @[40rem]:flex-row @[40rem]:gap-2 @[40rem]:px-2.5 @[40rem]:py-2.5 @[40rem]:text-[13.5px]", p.activa ? "text-foreground" : "text-muted hover:text-foreground")}>
                  {p.texto}
                  <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] sm:h-[22px] sm:min-w-[22px] sm:px-1.5 sm:text-[11.5px] leading-none font-semibold tabular-nums", p.activa ? "bg-brand text-white" : p.rojo ? "bg-danger text-white" : "border border-border bg-surface text-muted")}>{p.numero}</span>
                </button>
              ))}
              {raya}
            </div>
          </div>

          {buscando || revisando ? (
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">{revisando ? "Por aprobar" : `Resultados: ${grupos.reduce((n, g) => n + g.tareas.length, 0)}`}</h2>
              <Button size="sm" variant="ghost" onClick={limpiarBusqueda}>
                <X /> {revisando ? "Cerrar" : "Borrar búsqueda"}
              </Button>
            </div>
          ) : vista === "dia" && !isSameDay(dia, ahora) ? (
            <h2 className="font-display text-lg font-bold">{nombreDelDia(dia, ahora)}</h2>
          ) : null}

          <div key={forma} className="animate-[aparece_0.35s_ease-out_backwards] space-y-4 motion-reduce:animate-none">
          {/* Los rótulos de las columnas: solo cuando las tarjetas tienen ancho para mostrarlas así. */}
          {grupos.length && !enTablero ? (
            <div aria-hidden className={cn("hidden border-x border-l-4 border-transparent px-3 text-[11px] font-bold tracking-wide text-muted uppercase", COLUMNAS)}>
              <span />
              <span className="text-center">Lista de Tareas</span>
              <span className="text-center">Estado</span>
              <span className="text-center">Prioridad</span>
              <span className="text-center">Hora</span>
              <span className="text-center">Asignado</span>
              <span className="text-center">Acciones</span>
            </div>
          ) : null}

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
          ) : enTablero ? (
            <Tablero tareas={delTablero} ahora={ahora} puedeMover={puedeEditar} pintar={pintar} onHecha={setPorAnotar} />
          ) : grupos.length ? (
            <Grupos grupos={grupos} pintar={pintar} />
          ) : (
            <Card>
              <EmptyState compact title={tipo || buscando ? "Sin resultados" : VACIO[vista][0]} description={buscando ? "Prueba con otra palabra." : tipo ? "Quita el filtro de tipo para ver las demás." : VACIO[vista][1]} />
            </Card>
          )}

          </div>

          {marcadas && !enTablero ? <BarraSeleccion ids={elegidas} esAsesor={esAsesor} onTodas={() => setMarcadas(new Set(seleccionables))} onClose={() => setMarcadas(null)} /> : null}

          {puedeEditar && (vista === "pendientes" || vista === "dia") ? (
            <button type="button" onClick={() => setDialogo("nueva")} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border py-3 text-[13px] font-semibold text-muted transition hover:border-brand/40 hover:text-brand">
              <Plus className="size-4" /> Agregar tarea
            </button>
          ) : null}
        </div>

        <aside className={cn("mx-auto w-full max-w-sm transition-[opacity,visibility] duration-300 lg:sticky lg:top-4 lg:min-w-0 lg:overflow-hidden motion-reduce:transition-none", !conPanel && "lg:invisible lg:h-0 lg:opacity-0")}>
          {/* Con ancho fijo, el contenido no se aplasta mientras la columna se cierra. */}
          <div className="space-y-3 lg:w-[18.5rem]">
          <ProximaTarea t={siguiente} onEdit={puedeEditar ? setDialogo : undefined} onHecha={setPorAnotar} />
          <PorTipo pendientes={pendientesDelAlcance} cerradas={(hechas.data ?? []).filter(delAlcance)} ahora={ahora} elegido={tipo} onElegir={setTipo} />
          </div>
        </aside>
      </div>

      {/* En el celular, crear queda siempre al alcance del pulgar, encima de la barra de abajo. */}
      {puedeEditar && !marcadas ? (
        <button type="button" onClick={() => setDialogo("nueva")} aria-label="Agendar rápido" className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-full bg-brand text-white shadow-pop transition active:scale-95 md:hidden">
          <Plus className="size-7" />
        </button>
      ) : null}
      {fiesta && !porAnotar ? <Celebracion onClose={cerrarFiesta} /> : null}
      {porAnotar ? <ResultadoDialog key={porAnotar.id} t={porAnotar} onClose={() => setPorAnotar(null)} /> : null}
      {informe ? <CumplimientoDialog onClose={() => setInforme(false)} /> : null}
      {dialogo ? <SeguimientoDialog tarea={dialogo === "nueva" ? undefined : dialogo} diaInicial={vista === "dia" ? dia : undefined} esAsesor={esAsesor} onClose={() => setDialogo(null)} /> : null}
    </PageContainer>
  );
}
