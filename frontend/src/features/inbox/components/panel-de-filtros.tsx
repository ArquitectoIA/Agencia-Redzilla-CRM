  "use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Archive, Bot, ChevronDown, Clock, Hand, Inbox, Mail, Reply, ShieldBan, UserCheck, UserX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { gruposPara } from "../lib/filters";
import { Cantidad, FILA, Seccion } from "./panel-de-filtros-base";
import { VIEW_LABEL, type InboxCounts, type InboxView } from "../types";

/** Las vistas de «Atención»: lo que está esperando a una persona. Su número va en rojo, como el de «Vencidas». */
const ATENCION = new Set<InboxView>(["unanswered", "unread", "handoff", "overdue"]);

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

/** Lo que se arma fuera del panel: «Favoritos» (fila suelta) y las secciones de asesores, etiquetas y canales. */
export type Secciones = { favoritos: ReactNode; asesores: ReactNode; etiquetas: ReactNode; sistema: ReactNode; embudos: ReactNode; etapas: ReactNode; canales: ReactNode };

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
  secciones,
  onElegir,
  onArchivadas,
  onBloqueados,
}: {
  vista: InboxView;
  permitidas: readonly InboxView[];
  conteo: InboxCounts | undefined;
  /** Lo que filtran las listas, si algo («Favoritos», «Interesados», «2 etiquetas»): se ve aunque el panel esté cerrado. */
  listaActiva?: string;
  /** Favoritos, asesores, etiquetas, embudos y canales: llegan armados, cada uno con sus datos. */
  secciones: Secciones;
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
          <ContenidoDeFiltros vista={vista} permitidas={permitidas} conteo={conteo} secciones={secciones} onElegir={elegir} onArchivadas={onArchivadas} onBloqueados={onBloqueados} />
        </div>
      ) : null}
    </div>
  );
}

type PropsContenido = {
  vista: InboxView;
  permitidas: readonly InboxView[];
  conteo: InboxCounts | undefined;
  secciones: Secciones;
  onElegir: (v: InboxView) => void;
  onArchivadas: () => void;
  onBloqueados: () => void;
  /** En la columna fija: la lista que se está viendo es la de archivados o la de bloqueados (entonces ninguna vista está activa). */
  aparte?: "archivadas" | "bloqueados";
};

/** Las vistas en sus dos grupos, las listas y, aparte, Archivadas y Bloqueados: lo mismo en el desplegable y en la columna fija. */
function ContenidoDeFiltros({ vista, permitidas, conteo, secciones, onElegir, onArchivadas, onBloqueados, aparte }: PropsContenido) {
  const cantidad = (v: InboxView) => (conteo && v !== "all" ? conteo[v] : 0);
  const fila = (v: InboxView) => {
    const activo = v === vista && !aparte;
    const n = cantidad(v);
    return (
      <button key={v} type="button" aria-pressed={activo} onClick={() => onElegir(v)} className={FILA}>
        <IconoDeFiltro icono={ICONO[v]} />
        {VIEW_LABEL[v]}
        {n > 0 ? <Cantidad n={n} peligro={ATENCION.has(v)} /> : null}
      </button>
    );
  };
  return (
    <>
      <div role="group" aria-label="Vistas de la bandeja">
        {/* «Todas» va primero y siempre a la vista (no se cierra): es el punto de partida; lo demás son recortes de ella. */}
        {permitidas.includes("all") ? <div className="pb-1">{fila("all")}</div> : null}
        {secciones.canales}
        {secciones.asesores}
        {gruposPara(permitidas).map((g) => (
          <Seccion key={g.titulo} id={g.titulo === "Atención" ? "atencion" : "reparto"} titulo={g.titulo}>
            {g.vistas.map(fila)}
          </Seccion>
        ))}
        {secciones.sistema}
        {secciones.etiquetas}
        {secciones.embudos}
        {secciones.etapas}
      </div>
      {/* Lo que no es un filtro de trabajo: Favoritos, Archivadas y Bloqueados, todos como filas iguales a las demás. */}
      <Seccion id="otros" titulo="Otros">
        {secciones.favoritos}
        <FilaAparte icono={Archive} texto="Archivadas" plural="archivados" n={conteo?.archived ?? 0} activa={aparte === "archivadas"} onClick={onArchivadas} />
        <FilaAparte icono={ShieldBan} texto="Bloqueados" plural="bloqueados" n={conteo?.blocked ?? 0} activa={aparte === "bloqueados"} onClick={onBloqueados} />
      </Seccion>
    </>
  );
}

/**
 * La misma lista de filtros como una columna fija a la izquierda de la lista de chats, siempre a la vista (pantallas desde
 * 1280 px). Ahí el menú oscuro de la aplicación se recorta a íconos para que todo quepa.
 */
export function ColumnaDeFiltros(props: PropsContenido) {
  return (
    <nav aria-label="Filtros de la bandeja" className="scroll-thin flex h-full w-[272px] shrink-0 flex-col overflow-y-auto border-r border-border bg-surface p-2 pt-3">
      <ContenidoDeFiltros {...props} />
    </nav>
  );
}

function FilaAparte({ icono: Icono, texto, plural, n, activa, onClick }: { icono: LucideIcon; texto: string; plural: string; n: number; activa?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activa} onClick={onClick} className={FILA}>
      <IconoDeFiltro icono={Icono} /> {texto}
      {n > 0 ? <Cantidad n={n} etiqueta={`${n} ${plural}`} /> : null}
    </button>
  );
}
