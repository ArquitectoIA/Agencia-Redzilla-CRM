"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Archive, Bot, ChevronDown, ChevronRight, Clock, Hand, Inbox, Mail, Reply, ShieldBan, UserCheck, UserX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { gruposPara } from "../lib/filters";
import { VIEW_LABEL, type InboxCounts, type InboxView } from "../types";

const ICONO: Record<InboxView, LucideIcon> = {
  unanswered: Reply,
  unread: Mail,
  handoff: Hand,
  overdue: Clock,
  mine: UserCheck,
  unassigned: UserX,
  bot: Bot,
  all: Inbox,
};

// Cada filtro con su propio color: el ícono va en un recuadro de color para que se distinga de un vistazo.
const COLOR: Record<string, string> = {
  unanswered: "bg-rose-500/15 text-rose-600",
  unread: "bg-sky-500/15 text-sky-600",
  handoff: "bg-amber-500/20 text-amber-600",
  overdue: "bg-red-500/15 text-red-600",
  mine: "bg-emerald-500/15 text-emerald-600",
  unassigned: "bg-slate-500/15 text-slate-600",
  bot: "bg-violet-500/15 text-violet-600",
  all: "bg-indigo-500/15 text-indigo-600",
  archivadas: "bg-orange-500/15 text-orange-600",
  bloqueados: "bg-fuchsia-500/15 text-fuchsia-600",
};

function Chip({ icono: Icono, clave, activo }: { icono: LucideIcon; clave: string; activo?: boolean }) {
  return (
    <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-lg transition", activo ? "bg-brand text-white shadow-sm" : COLOR[clave])}>
      <Icono className="size-[18px]" strokeWidth={2.25} />
    </span>
  );
}

/**
 * Los filtros de la Bandeja en un solo lugar: una fila que dice cuál está activo («Filtrando por: Sin responder») y que
 * se abre en una lista con dos grupos, Atención y Reparto. Debajo van las listas (etiquetas y favoritos, que llegan ya
 * armadas) y, aparte, Archivadas y Bloqueados, que no son filtros de trabajo. Elegir una vista cierra el panel.
 */
export function PanelDeFiltros({
  vista,
  permitidas,
  conteo,
  listaActiva,
  listas,
  onElegir,
  onArchivadas,
  onBloqueados,
}: {
  vista: InboxView;
  permitidas: readonly InboxView[];
  conteo: InboxCounts | undefined;
  /** Lo que filtran las listas, si algo («Favoritos», «Interesados», «2 etiquetas»): se ve aunque el panel esté cerrado. */
  listaActiva?: string;
  /** Favoritos y etiquetas (el desplegable de siempre). */
  listas: ReactNode;
  onElegir: (v: InboxView) => void;
  onArchivadas: () => void;
  onBloqueados: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const cantidad = (v: InboxView) => (conteo && v !== "all" ? conteo[v] : 0);
  const Activa = ICONO[vista];

  // Cierra el panel y devuelve el foco a su botón (si no, quien usa el teclado lo pierde).
  const cerrar = () => {
    setAbierto(false);
    disparador.current?.focus();
  };

  // Escape lo cierra (si hay un menú abierto, Escape cierra solo el menú), y también tocar fuera de él. El menú de
  // etiquetas y la ventana «Administrar etiquetas» viven en un portal: no cuentan como «fuera» (cerrar el panel se llevaría
  // la ventana consigo). Se escucha en la fase de captura, antes de que el menú se cierre.
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[role=menu], [role=dialog]")) return;
      cerrar();
    };
    const alTocar = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el && !raiz.current?.contains(el) && !el.closest("[role=menu], [role=dialog]")) setAbierto(false);
    };
    window.addEventListener("keydown", alTeclear, true);
    window.addEventListener("pointerdown", alTocar);
    return () => {
      window.removeEventListener("keydown", alTeclear, true);
      window.removeEventListener("pointerdown", alTocar);
    };
  }, [abierto]);

  const elegir = (v: InboxView) => {
    cerrar();
    onElegir(v);
  };

  return (
    <div ref={raiz}>
      <button
        ref={disparador}
        type="button"
        aria-expanded={abierto}
        aria-controls={abierto ? "panel-de-filtros" : undefined}
        onClick={() => setAbierto((a) => !a)}
        className="flex h-11 w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 text-left transition hover:bg-surface-2"
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand text-brand-foreground">
          <Activa className="size-4" />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-[11px] font-medium text-muted">Filtrando por</span>
          <span className="truncate text-sm font-bold">{VIEW_LABEL[vista]}</span>
        </span>
        {listaActiva ? <span className="ml-auto max-w-[40%] truncate rounded-full bg-foreground px-2 py-0.5 text-[11px] font-semibold text-background">{listaActiva}</span> : null}
        {cantidad(vista) > 0 ? <span className={cn(!listaActiva && "ml-auto", "tabular text-xs font-bold", vista === "overdue" ? "text-danger" : "text-muted")}>{cantidad(vista)}</span> : listaActiva ? null : <span className="ml-auto" />}
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", abierto && "rotate-180")} />
      </button>
      {abierto ? (
        <div id="panel-de-filtros" className="scroll-thin mt-2 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-surface p-1.5">
          <ContenidoDeFiltros vista={vista} permitidas={permitidas} conteo={conteo} listas={listas} onElegir={elegir} onArchivadas={onArchivadas} onBloqueados={onBloqueados} />
        </div>
      ) : null}
    </div>
  );
}

type PropsContenido = {
  vista: InboxView;
  permitidas: readonly InboxView[];
  conteo: InboxCounts | undefined;
  listas: ReactNode;
  onElegir: (v: InboxView) => void;
  onArchivadas: () => void;
  onBloqueados: () => void;
  /** En la columna fija: la lista que se está viendo es la de archivados o la de bloqueados (entonces ninguna vista está activa). */
  aparte?: "archivadas" | "bloqueados";
};

/** Las vistas en sus dos grupos, las listas y, aparte, Archivadas y Bloqueados: lo mismo en el desplegable y en la columna fija. */
function ContenidoDeFiltros({ vista, permitidas, conteo, listas, onElegir, onArchivadas, onBloqueados, aparte }: PropsContenido) {
  const cantidad = (v: InboxView) => (conteo && v !== "all" ? conteo[v] : 0);
  return (
    <>
      <div role="group" aria-label="Vistas de la bandeja">
        {gruposPara(permitidas).map((g, i) => (
          <section key={g.titulo} className={cn(i > 0 && "mt-1 border-t border-border pt-1")}>
            <h2 className="px-2.5 pt-2 pb-1 text-[10.5px] font-extrabold tracking-wider text-muted uppercase">{g.titulo}</h2>
            {g.vistas.map((v) => {
              const Icono = ICONO[v];
              const activo = v === vista && !aparte;
              const n = cantidad(v);
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => onElegir(v)}
                  className={cn("flex h-10 w-full items-center gap-2.5 rounded-lg px-2 text-sm transition", activo ? "bg-brand/10 font-bold text-brand" : "font-semibold text-foreground hover:bg-surface-2")}
                >
                  <Chip icono={Icono} clave={v} activo={activo} />
                  {VIEW_LABEL[v]}
                  {n > 0 ? <span className={cn("ml-auto tabular text-[11px] font-bold", v === "overdue" ? "text-danger" : activo ? "text-brand" : "text-muted")}>{n}</span> : null}
                </button>
              );
            })}
          </section>
        ))}
      </div>
      <div className="mt-1 border-t border-border pt-1.5">
        <div className="px-1 pb-1">{listas}</div>
        <FilaAparte clave="archivadas" icono={Archive} texto="Archivadas" plural="archivados" n={conteo?.archived ?? 0} activa={aparte === "archivadas"} onClick={onArchivadas} />
        <FilaAparte clave="bloqueados" icono={ShieldBan} texto="Bloqueados" plural="bloqueados" n={conteo?.blocked ?? 0} activa={aparte === "bloqueados"} onClick={onBloqueados} />
      </div>
    </>
  );
}

/**
 * La misma lista de filtros como una columna fija a la izquierda de la lista de chats, siempre a la vista (pantallas desde
 * 1280 px). Ahí el menú oscuro de la aplicación se recorta a íconos para que todo quepa.
 */
export function ColumnaDeFiltros(props: PropsContenido) {
  return (
    <nav aria-label="Filtros de la bandeja" className="scroll-thin flex h-full w-[224px] shrink-0 flex-col overflow-y-auto border-r border-border bg-surface p-2">
      <p className="px-2 pt-2 pb-1 font-display text-2xl font-extrabold">Filtros</p>
      <ContenidoDeFiltros {...props} />
    </nav>
  );
}

function FilaAparte({ clave, icono: Icono, texto, plural, n, activa, onClick }: { clave: string; icono: LucideIcon; texto: string; plural: string; n: number; activa?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activa} onClick={onClick} className={cn("flex h-10 w-full items-center gap-2.5 rounded-lg px-2 text-sm transition", activa ? "bg-brand/10 font-bold text-brand" : "font-semibold text-foreground hover:bg-surface-2")}>
      <Chip icono={Icono} clave={clave} activo={activa} /> {texto}
      {n > 0 ? (
        <span aria-label={`${n} ${plural}`} className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white tabular">
          {n}
        </span>
      ) : (
        <ChevronRight className="ml-auto size-4 text-muted" />
      )}
    </button>
  );
}
