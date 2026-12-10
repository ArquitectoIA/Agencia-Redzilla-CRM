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

/** Ícono de línea fina, sin recuadro ni color: en gris, y en el color de la marca solo en el filtro activo (para no hacer ruido). */
function IconoDeFiltro({ icono: Ic }: { icono: LucideIcon }) {
  return <Ic aria-hidden className="size-[18px] shrink-0 text-muted transition-colors group-hover:text-foreground group-aria-pressed:text-brand" strokeWidth={1.75} />;
}

/** Una fila de filtro: hover suave, y el activo con fondo tenue y una barrita de la marca a la izquierda. */
const FILA = "group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-transparent before:transition-colors aria-pressed:bg-brand/10 aria-pressed:font-semibold aria-pressed:text-brand aria-pressed:before:bg-brand font-medium text-foreground hover:bg-surface-2 aria-pressed:hover:bg-brand/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

/** La cantidad: un número sencillo a la derecha, sin bolita. En «Vencidas» va en rojo y en el filtro activo, en el color de la marca. */
function Cantidad({ n, peligro, etiqueta }: { n: number; peligro?: boolean; etiqueta?: string }) {
  return (
    <span aria-label={etiqueta} className={cn("ml-auto tabular text-xs font-semibold", peligro ? "text-danger" : "text-muted group-aria-pressed:text-brand")}>
      {n}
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
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
          <Activa className="size-[18px]" strokeWidth={1.75} />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-[11px] font-medium text-muted">Filtrando por</span>
          <span className="truncate text-sm font-bold">{VIEW_LABEL[vista]}</span>
        </span>
        {listaActiva ? <span className="ml-auto max-w-[40%] truncate rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">{listaActiva}</span> : null}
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
  const fila = (v: InboxView) => {
    const activo = v === vista && !aparte;
    const n = cantidad(v);
    return (
      <button key={v} type="button" aria-pressed={activo} onClick={() => onElegir(v)} className={FILA}>
        <IconoDeFiltro icono={ICONO[v]} />
        {VIEW_LABEL[v]}
        {n > 0 ? <Cantidad n={n} peligro={v === "overdue"} /> : null}
      </button>
    );
  };
  return (
    <>
      <div role="group" aria-label="Vistas de la bandeja">
        {/* «Todas» va primero y sola: es el punto de partida; lo demás son recortes de ella. */}
        {permitidas.includes("all") ? <div className="pb-1">{fila("all")}</div> : null}
        {gruposPara(permitidas).map((g, i) => (
          <section key={g.titulo} className={cn("mt-1 pt-1", (i > 0 || permitidas.includes("all")) && "border-t border-border")}>
            <h2 className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{g.titulo}</h2>
            {g.vistas.map(fila)}
          </section>
        ))}
      </div>
      <div className="mt-1 border-t border-border pt-1.5">
        <div className="px-1 pb-1">{listas}</div>
        <FilaAparte icono={Archive} texto="Archivadas" plural="archivados" n={conteo?.archived ?? 0} activa={aparte === "archivadas"} onClick={onArchivadas} />
        <FilaAparte icono={ShieldBan} texto="Bloqueados" plural="bloqueados" n={conteo?.blocked ?? 0} activa={aparte === "bloqueados"} onClick={onBloqueados} />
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
    <nav aria-label="Filtros de la bandeja" className="scroll-thin flex h-full w-[224px] shrink-0 flex-col overflow-y-auto border-r border-border bg-surface p-2 pt-3">
      <ContenidoDeFiltros {...props} />
    </nav>
  );
}

function FilaAparte({ icono: Icono, texto, plural, n, activa, onClick }: { icono: LucideIcon; texto: string; plural: string; n: number; activa?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activa} onClick={onClick} className={FILA}>
      <IconoDeFiltro icono={Icono} /> {texto}
      {n > 0 ? <Cantidad n={n} etiqueta={`${n} ${plural}`} /> : <ChevronRight className="ml-auto size-4 text-muted" />}
    </button>
  );
}
