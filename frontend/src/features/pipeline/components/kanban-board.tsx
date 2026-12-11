"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { closestCenter, DndContext, DragOverlay, MouseSensor, rectIntersection, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { arrayMove, horizontalListSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, Archive, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ArrowUpDown, ChevronsRight, PanelLeftClose, PanelLeftOpen, Plus, Star, UserRound } from "lucide-react";
import confetti from "./confetti";
import campanita, { sonidoColumna, sonidoSoltar } from "./sonido";
import { Avatar } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { ChannelIcon } from "@/features/inbox/components/channel-icon";
import { useMemberMap } from "@/features/team";
import { formatMoney, formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMoveOpportunity, usePipelineMutations } from "../hooks/use-pipeline";
import type { Board, BoardCard, BoardQuery, Stage } from "../types";
import { CloseDealDialog } from "./close-deal-dialog";
import { BotonAgregarColumna, MenuDeColumna } from "./menu-de-columna";
import { MenuDeTarjeta } from "./menu-de-tarjeta";
import { BarraDeSeleccion } from "./barra-de-seleccion";
import { avisosDeTarjeta } from "./ultimo-mensaje";
import { Bandera } from "./bandera";
import { paisDeTelefono } from "../lib/pais";
import { useAjusteLocal } from "../hooks/use-ajuste-local";

interface AccionesDeTarjeta {
  /** Abre el chat en el panel lateral, sin salir del embudo. */
  onVerChat: (card: BoardCard) => void;
  /** Abre el chat con la ficha del contacto desplegada (o la página del contacto si no tiene chat). */
  onInfo: (card: BoardCard) => void;
  /** Cuándo terminó el último arrastre: un clic justo después de soltar no abre el chat. */
  ultimoArrastre: () => number;
  /** Dónde lleva el nombre: la ficha del contacto, con la vuelta marcada para regresar a este embudo. */
  hrefContacto: (personId: string) => string;
  chatAbiertoId: string | null;
  /** Contactos marcados con la casilla (para actuar sobre varios a la vez). */
  marcados: Set<string>;
  onMarcar: (id: string) => void;
  /** La tarjeta que acaba de cambiar de columna: cae con una animación breve. */
  recienMovida: string | null;
  /** Vista compacta: cada tarjeta ocupa solo un par de líneas. */
  compacta: boolean;
}

/**
 * La tarjeta se agarra desde cualquier parte para arrastrarla (el arrastre empieza al mover unos píxeles,
 * así que pulsar el nombre o «Ver chat» sigue funcionando como un clic normal).
 */
function Card({ card, overlay, acciones, abierta, libre }: { card: BoardCard; overlay?: boolean; acciones: AccionesDeTarjeta; /** Columna libre (de proceso): la tarjeta no muestra dinero. */ libre?: boolean; /** ¿Está en una columna abierta? (en Ganado y Perdido no hay avisos) */ abierta: boolean }) {
  const account = useActiveAccount();
  const members = useMemberMap();
  const asesorId = card.conversation?.assigneeId ?? card.ownerId;
  const asesor = asesorId ? members.get(asesorId) : undefined;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.id, data: card });
  const telefono = formatPhone(card.person.identifiers.find((i) => i.type === "PHONE")?.value);
  const canal = card.conversation?.channelType;
  // Solo el nombre del cliente y, si tiene, su usuario de WhatsApp. El teléfono solo sale cuando no hay ni nombre ni usuario.
  const usuario = card.waUsername ? `@${card.waUsername}` : null;
  const nombre = card.person.name ?? usuario ?? (telefono || card.title);
  const subUsuario = card.person.name ? usuario : null;
  const iso = paisDeTelefono(card.person.identifiers.find((i) => i.type === "PHONE")?.value);
  // La tarjeta del contacto cuya hoja de vida está abierta a la derecha.
  const chatAbierto = acciones.chatAbiertoId === card.personId;
  const [verEtiquetas, setVerEtiquetas] = useState(false);
  const etiquetas = card.person.tags;
  const marcado = acciones.marcados.has(card.id);
  const compacta = acciones.compacta;
  const hayMarcados = acciones.marcados.size > 0;
  const { avisos, nivel } = avisosDeTarjeta(card, abierta);

  // Un clic rápido en cualquier parte de la tarjeta abre su chat. Los enlaces, botones y menús conservan lo suyo.
  function abrir(e: { target: EventTarget | null }) {
    if (overlay) return;
    if ((e.target as HTMLElement).closest("a,button,input,label,[role=menuitem],[role=dialog]")) return;
    if (Date.now() - acciones.ultimoArrastre() < 300) return;
    // Con contactos marcados, un clic en la tarjeta la marca o desmarca en vez de abrir el chat.
    if (hayMarcados) return acciones.onMarcar(card.id);
    // Un clic abre la hoja de vida del contacto en un panel a la derecha; desde allí se abre el chat.
    acciones.onVerChat(card);
  }

  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : listeners)}
      {...(overlay ? {} : attributes)}
      data-card={card.id}
      onClick={abrir}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") abrir(e);
        // Espacio marca o desmarca la tarjeta (las flechas la recorren: ver el tablero).
        else if (e.key === " " && !overlay) {
          e.preventDefault();
          acciones.onMarcar(card.id);
        }
      }}
      className={cn(
        "group relative cursor-pointer rounded-lg border bg-surface p-2.5 shadow-sm transition select-none hover:border-brand/40 hover:shadow-pop active:cursor-grabbing",
        card.isStale ? "border-warning/60" : "border-border-input/50",
        nivel === 2 ? "border-l-[4px] border-l-danger" : nivel === 1 ? "border-l-[4px] border-l-warning" : "",
        marcado && "border-brand bg-brand-soft/40 ring-2 ring-brand/30",
        acciones.recienMovida === card.id && "animate-tarjeta-cae motion-reduce:animate-none",
        "outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
        chatAbierto && "border-brand ring-2 ring-brand/25",
        isDragging && !overlay && "opacity-30",
        overlay && "rotate-2 cursor-grabbing shadow-pop",
      )}
    >
      {overlay ? null : (
        <input
          type="checkbox"
          checked={marcado}
          onChange={() => acciones.onMarcar(card.id)}
          aria-label={`Marcar a ${nombre}`}
          className={cn("absolute -top-1.5 -left-1.5 z-10 size-5 bg-surface shadow-card outline-2 outline-surface cursor-pointer rounded accent-[var(--color-primary,#e11d2e)] transition", marcado || hayMarcados ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100")}
        />
      )}
      <div className="flex items-start gap-2.5">
        <div className="relative shrink-0">
          <Avatar name={nombre} size={30} />
          {canal ? (
            <span className="absolute -right-1 -bottom-1">
              <ChannelIcon type={canal} badge />
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link href={acciones.hrefContacto(card.personId)} className="block min-w-0 truncate text-[13.5px] leading-tight font-bold hover:text-brand hover:underline" title={nombre}>
              {nombre}
            </Link>
            {card.favorite ? <Star role="img" aria-label="Favorito" className="size-3.5 shrink-0 fill-warning text-warning" /> : null}
            <Bandera iso={iso} />
          </div>
          {subUsuario ? (
            <p className="truncate text-[12px] font-medium text-[#128C7E]" title="Usuario de WhatsApp">
              {subUsuario}
            </p>
          ) : null}
        </div>
        {overlay ? null : <MenuDeTarjeta card={card} sinValor={libre} onInfo={() => acciones.onInfo(card)} />}
      </div>

      {/* Todas las tarjetas traen lo mismo: valor, asesor y tiempo en la etapa. */}
      <div className="mt-2 flex items-center gap-2 text-[12px]">
        {libre ? null : <span className="font-display text-[14.5px] font-bold tabular">{formatMoney(card.value, account?.currency)}</span>}
        {card.score != null ? <span className="rounded bg-surface-2 px-1.5 text-[11px] font-semibold text-muted">{card.score} pts</span> : null}
        {compacta && avisos.some((a) => a.tono !== "gris") ? <span aria-label={avisos[0].texto} title={avisos.map((a) => a.texto).join(" · ")} className={cn("size-2 shrink-0 rounded-full", nivel === 2 ? "bg-danger" : "bg-warning")} /> : null}
        <span className="ml-auto flex items-center gap-1.5">
          {card.archived ? <Archive role="img" aria-label="Archivado" className="size-3.5 text-warning" /> : null}
          {asesor ? (
            <span title={`Asesor: ${asesor.name}`}>
              <Avatar name={asesor.name} size={20} />
            </span>
          ) : (
            <span title="Sin asesor" className="grid size-5 place-items-center rounded-full border border-dashed border-border-input text-muted">
              <UserRound className="size-3" />
            </span>
          )}
          <span className={cn("text-[11.5px]", card.isStale ? "font-semibold text-warning" : "text-muted")} title={card.isStale ? "Lleva más días de los esperados en esta etapa" : "Tiempo en esta etapa"}>
            {card.daysInStage === 0 ? "Hoy" : `${card.daysInStage} d`}<span className="sr-only"> en la etapa</span>
          </span>
        </span>
      </div>

      {compacta ? null : avisos.some((x) => x.tono !== "gris") || etiquetas.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px]">
          {avisos.filter((x) => x.tono !== "gris").map((x) => (
            <span key={x.texto} title={x.titulo} className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", x.tono === "rojo" ? "bg-danger/12 text-danger" : "bg-warning/15 text-warning")}>
              <AlertTriangle className="size-3" /> {x.texto}
            </span>
          ))}
          {(verEtiquetas ? etiquetas : etiquetas.slice(0, 2)).map((t) => (
            <span key={t.tag.id} className="max-w-[110px] truncate rounded-md px-1.5 py-0.5 font-semibold" style={{ background: `${t.tag.color}26`, color: t.tag.color }} title={t.tag.name}>
              {t.tag.name}
            </span>
          ))}
          {etiquetas.length > 2 ? (
            <button
              type="button"
              aria-expanded={verEtiquetas}
              aria-label={`Etiquetas (${etiquetas.length})`}
              onClick={() => setVerEtiquetas((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-0.5 rounded-md bg-surface-2 px-1.5 py-0.5 font-semibold text-muted hover:text-foreground"
            >
              {verEtiquetas ? "menos" : `+${etiquetas.length - 2}`} <ChevronDown className={cn("size-3 transition", verEtiquetas && "rotate-180")} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Dos formas de agarrar: la tarjeta se arrastra al mover unos píxeles; la columna, desde su franja «Mover columna»
 * (`data-manija-columna`), sin esperar. dnd-kit solo deja un sensor por tipo de evento, así que cada sensor decide su condición de
 * arranque según el punto pulsado.
 */
const enManija = (e: Event) => !!(e.target as HTMLElement | null)?.closest("[data-manija-columna]");
class RatonDelTablero extends MouseSensor {
  constructor(props: ConstructorParameters<typeof MouseSensor>[0]) {
    super({ ...props, options: { ...props.options, activationConstraint: { distance: enManija(props.event) ? 4 : 6 } } });
  }
}
class DedoDelTablero extends TouchSensor {
  constructor(props: ConstructorParameters<typeof TouchSensor>[0]) {
    super({ ...props, options: { ...props.options, activationConstraint: enManija(props.event) ? { distance: 4 } : { delay: 220, tolerance: 8 } } });
  }
}

/** Una tarjeta solo cae en una columna; una columna solo se coloca entre columnas. */
const colisiones: CollisionDetection = (args) => {
  const esColumna = args.active.data.current?.type === "column";
  const soloDelTipo = args.droppableContainers.filter((c) => (c.data.current?.type === "column") === esColumna);
  return esColumna ? closestCenter({ ...args, droppableContainers: soloDelTipo }) : rectIntersection({ ...args, droppableContainers: soloDelTipo });
};

/** Cómo se ordenan las tarjetas de una columna (por defecto, las que llevan más tiempo en la etapa van primero). */
const ORDENES = [
  { key: "antiguas", label: "Más antiguas en la etapa primero" },
  { key: "recientes", label: "Más recientes primero" },
  { key: "valor", label: "Mayor valor primero" },
  { key: "sinrespuesta", label: "Esperando respuesta primero" },
] as const;
type Orden = (typeof ORDENES)[number]["key"];

function ordenar(cards: BoardCard[], orden: Orden): BoardCard[] {
  if (orden === "antiguas") return cards;
  const copia = [...cards];
  if (orden === "recientes") return copia.sort((a, b) => +new Date(b.stageEnteredAt) - +new Date(a.stageEnteredAt));
  if (orden === "valor") return copia.sort((a, b) => b.value - a.value);
  // Los que escribieron y siguen sin respuesta, del que lleva más esperando al que menos; después, el resto.
  const espera = (c: BoardCard) => (c.lastMessage?.senderType === "CONTACT" && c.lastMessage.type !== "NOTE" ? +new Date(c.lastMessage.createdAt) : Infinity);
  return copia.sort((a, b) => espera(a) - espera(b));
}

function Column({ col, children, onAnadir, edicion, marcadas, onMarcarTodas, colapsada, onColapsar, orden, onOrden }: { /** Orden elegido para esta columna. */ orden: Orden; onOrden: (o: Orden) => void; /** Columna contraída a una barra angosta (se recuerda en este navegador). */ colapsada: boolean; onColapsar: () => void; col: Board["columns"][number]; /** Cuántas de sus tarjetas están marcadas. */ marcadas: number; onMarcarTodas: (marcar: boolean) => void; children: React.ReactNode; onAnadir?: () => void; /** Solo quien administra: el ⋮ y el arrastre para reordenar la columna. */ edicion?: { otrasAbiertas: Stage[]; abiertasEnTotal: number } }) {
  const account = useActiveAccount();
  const { setNodeRef, isOver } = useDroppable({ id: col.stage.id, data: { type: "stage" } });
  const { setNodeRef: setColumnaRef, listeners: manija, transform, transition, isDragging } = useSortable({ id: `col:${col.stage.id}`, data: { type: "column" }, disabled: !edicion });
  const kindTone = col.stage.kind === "WON" ? "bg-success/[0.09]" : col.stage.kind === "LOST" ? "bg-danger/[0.07]" : "bg-foreground/[0.055]";
  const color = col.stage.color ?? "var(--muted)";
  // El color de la columna tiñe su fondo (cabecera suave, cuerpo un poco más marcado) y además sigue el borde de color de arriba
  // y la línea que separa el título del resto.
  const tono = (p: number) => ({ backgroundImage: `linear-gradient(color-mix(in srgb, ${color} ${p}%, transparent), color-mix(in srgb, ${color} ${p}%, transparent))` });
  if (colapsada) {
    return (
      <div ref={setColumnaRef} style={{ transform: CSS.Translate.toString(transform), transition }} className="flex w-14 shrink-0 flex-col overflow-hidden rounded-2xl border border-border-input/40 bg-surface shadow-card" data-columna={col.stage.name} data-colapsada="">
        <div className="h-[5px] shrink-0" style={{ background: color }} />
        <div ref={setNodeRef} className={cn("flex flex-1 flex-col items-center gap-2.5 py-3 transition", kindTone, isOver && "bg-brand-soft ring-2 ring-brand/40 ring-inset")}>
          <button type="button" onClick={onColapsar} aria-label={`Expandir la columna ${col.stage.name}`} title="Expandir columna" className="grid size-8 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-foreground/10 hover:text-foreground">
            <PanelLeftOpen className="size-4" />
          </button>
          <span className="rounded-full px-2 py-0.5 text-[11.5px] font-bold text-white tabular" style={{ background: color }}>
            {col.count}
          </span>
          <span className="rotate-180 text-[13px] font-bold [writing-mode:vertical-rl]">{col.stage.name}</span>
        </div>
      </div>
    );
  }
  return (
    <div
      ref={setColumnaRef}
      style={{ transform: CSS.Translate.toString(transform), transition: transition }}
      className={cn("group/col flex w-[288px] shrink-0 flex-col overflow-hidden rounded-xl bg-surface-2/60 ring-1 ring-border/70", isDragging && "relative z-30 opacity-90 shadow-pop ring-2 ring-brand/40")}
      data-columna={col.stage.name}
    >
      {/* La cabecera entera sirve para mover la columna: se pulsa en un espacio libre y se arrastra, sin esperar. */}
      <div
        {...(edicion ? manija : {})}
        {...(edicion ? { "data-manija-columna": "", role: "button", "aria-label": `Mover la columna ${col.stage.name}`, title: "Arrastra la cabecera para mover la columna" } : {})}
        className={cn("border-t-[3px] px-3 pt-2.5 pb-2", edicion && "touch-none select-none", edicion && (isDragging ? "cursor-grabbing" : "cursor-grab"))}
        style={{ borderTopColor: color, ...tono(9) }}
      >
        <div className="flex items-center gap-2">
          {col.cards.length > 0 ? (
            <input
              type="checkbox"
              checked={marcadas > 0 && marcadas === col.cards.length}
              ref={(el) => {
                if (el) el.indeterminate = marcadas > 0 && marcadas < col.cards.length;
              }}
              onChange={() => onMarcarTodas(marcadas !== col.cards.length)}
              aria-label={`Marcar todos los de ${col.stage.name}`}
              title="Marcar todos los de esta columna"
              className={cn("size-[17px] shrink-0 cursor-pointer rounded accent-[var(--color-primary,#e11d2e)] transition", marcadas === 0 && "opacity-0 group-hover/col:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100")}
            />
          ) : null}
          <h3 className="min-w-0 truncate text-[14px] font-bold">{col.stage.name}</h3>
          <span className="rounded-full bg-foreground/10 px-1.5 text-[12px] font-bold text-muted tabular">
            {col.count}
          </span>
          {onAnadir ? (
            <button
              type="button"
              onClick={onAnadir}
              aria-label={`Añadir a ${col.stage.name}`}
              title="Añadir contactos a esta columna" className="ml-auto grid size-7 cursor-pointer place-items-center rounded-full bg-brand text-brand-foreground transition hover:bg-brand/90"
            >
              <Plus className="size-4" />
            </button>
          ) : null}
          <button type="button" onClick={onColapsar} aria-label={`Contraer la columna ${col.stage.name}`} title="Contraer columna" className={cn("grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted opacity-0 transition group-hover/col:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 [@media(hover:none)]:opacity-100", !onAnadir && "ml-auto")}>
            <PanelLeftClose className="size-4" />
          </button>
          {edicion ? <span><MenuDeColumna stage={col.stage} cards={col.cards} otrasAbiertas={edicion.otrasAbiertas} abiertasEnTotal={edicion.abiertasEnTotal} /></span> : null}
        </div>
        {/* Siempre dos líneas, para que todas las cabeceras midan lo mismo: el total con «Ordenar» y el esperado. */}
        <div className="mt-1 text-[12px] text-muted tabular">
          <div className="flex items-center justify-between gap-2">
            {col.stage.flow ? <b className="text-[15px] font-bold text-foreground">{col.count} {col.count === 1 ? "contacto" : "contactos"}</b> : <b className="text-[15px] font-bold text-foreground">{formatMoney(col.total, account?.currency, true)}</b>}
            <DropdownMenu>
                <DropdownTrigger asChild>
                  <button type="button" aria-label={`Ordenar la columna ${col.stage.name}`} title="Ordenar esta columna" className={cn("inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[12px] font-semibold transition hover:bg-foreground/10 hover:text-foreground", orden === "antiguas" ? "border-border-input bg-surface text-foreground/70" : "border-transparent bg-brand-soft text-brand")}>
                    <ArrowUpDown className="size-3.5" /> {orden === "antiguas" ? "Ordenar" : ORDENES.find((o) => o.key === orden)?.label.replace(" primero", "")}
                  </button>
                </DropdownTrigger>
                <DropdownContent align="end">
                  {ORDENES.map((o) => (
                    <DropdownItem key={o.key} onSelect={() => onOrden(o.key)}>
                      {o.key === orden ? "✓ " : ""}
                      {o.label}
                    </DropdownItem>
                  ))}
                </DropdownContent>
              </DropdownMenu>
          </div>
          <p className="mt-0.5 h-4 truncate" title={col.stage.kind === "OPEN" && !col.stage.flow ? "Lo que se espera vender: el total por la probabilidad de compra de esta etapa" : undefined}>
            {col.stage.flow ? "columna libre" : col.stage.kind === "OPEN" ? `esperado ${formatMoney(col.expected, account?.currency, true)} · ${col.stage.probability} %` : col.stage.kind === "WON" ? "ventas cerradas" : "no se concretaron"}
          </p>
        </div>
      </div>
      <div ref={setNodeRef} style={col.stage.color ? tono(24) : undefined}
        className={cn("scroll-thin min-h-0 flex-1 space-y-2.5 overflow-y-auto border-t border-border p-2.5 transition", !col.stage.color && kindTone, isOver && "bg-brand-soft ring-2 ring-brand/40 ring-inset")}>
        {children}
        {col.cards.length === 0 ? <p className="rounded-xl border border-dashed border-border-input/60 py-8 text-center text-[12.5px] text-muted">Arrastra aquí</p> : null}
      </div>
    </div>
  );
}

export function KanbanBoard({ board, query, onVerChat, onInfo, hrefContacto, chatAbiertoId, onAnadir, puedeEditarColumnas, compacta }: {
  /** Vista compacta (se recuerda en este navegador). */
  compacta: boolean;
  /** Dueño y administrador: agregar, renombrar y eliminar columnas. */
  puedeEditarColumnas?: boolean; board: Board; query: BoardQuery; /** Abre «Añadir» en la columna; sin él (observador) no hay botón. */ onAnadir?: (stage: Board["columns"][number]["stage"]) => void } & Omit<AccionesDeTarjeta, "ultimoArrastre" | "marcados" | "onMarcar" | "compacta" | "recienMovida">) {
  const move = useMoveOpportunity(query);
  // Ratón: arrastra al mover 6 píxeles. Dedo: hay que mantener pulsado un momento, para que deslizar siga desplazando la pantalla.
  const sensors = useSensors(useSensor(RatonDelTablero), useSensor(DedoDelTablero));
  const { reorderStages } = usePipelineMutations();
  const [active, setActive] = useState<BoardCard | null>(null);
  // Contactos marcados con la casilla; los que ya no están en el tablero (filtros, movidos) se descartan solos.
  const [marcadosIds, setMarcados] = useState<Set<string>>(new Set());
  const todas = board.columns.flatMap((c) => c.cards);
  const elegidas = todas.filter((c) => marcadosIds.has(c.id));
  const marcados = new Set(elegidas.map((c) => c.id));
  useEffect(() => {
    if (!marcadosIds.size) return;
    const alSoltarTecla = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog],[role=menu]") && setMarcados(new Set());
    window.addEventListener("keydown", alSoltarTecla);
    return () => window.removeEventListener("keydown", alSoltarTecla);
  }, [marcadosIds.size]);
  // Columnas contraídas: se recuerdan en este navegador, por columna.
  const [contraidasTxt, guardarContraidas] = useAjusteLocal("redzy.embudo.colapsadas", "[]");
  const contraidas = new Set<string>((() => { try { return JSON.parse(contraidasTxt) as string[]; } catch { return []; } })());
  const alternarColapso = (id: string) => {
    const n = new Set(contraidas);
    if (n.has(id)) n.delete(id); else n.add(id);
    guardarContraidas(JSON.stringify([...n]));
  };
  // Orden de cada columna: se recuerda en este navegador.
  const [ordenesTxt, guardarOrdenes] = useAjusteLocal("redzy.embudo.orden", "{}");
  const ordenes: Record<string, Orden> = (() => { try { return JSON.parse(ordenesTxt) as Record<string, Orden>; } catch { return {}; } })();
  // La tarjeta que acaba de caer en otra columna se anima un momento.
  const [recienMovida, setRecienMovida] = useState<string | null>(null);
  const destacar = (id: string) => {
    setRecienMovida(id);
    setTimeout(() => setRecienMovida((actual) => (actual === id ? null : actual)), 900);
  };
  const [sonido] = useAjusteLocal("redzy.embudo.sonido", "1");
  // Con una tarjeta enfocada (Tab), las flechas recorren el tablero: arriba/abajo dentro de la columna, izquierda/derecha entre columnas.
  function navegarConFlechas(e: React.KeyboardEvent<HTMLElement>) {
    const t = e.target as HTMLElement;
    if (!t.matches("[data-card]") || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const columna = t.closest<HTMLElement>("[data-columna]");
    if (!columna) return;
    e.preventDefault();
    const tarjetas = [...columna.querySelectorAll<HTMLElement>("[data-card]")];
    const i = tarjetas.indexOf(t);
    let destino: HTMLElement | undefined;
    if (e.key === "ArrowDown") destino = tarjetas[i + 1];
    else if (e.key === "ArrowUp") destino = tarjetas[i - 1];
    else {
      const columnas = [...(t.closest("[data-franja-tablero]")?.querySelectorAll<HTMLElement>("[data-columna]:not([data-colapsada])") ?? [])];
      const paso = e.key === "ArrowRight" ? 1 : -1;
      for (let k = columnas.indexOf(columna) + paso; k >= 0 && k < columnas.length; k += paso) {
        const lista = columnas[k].querySelectorAll<HTMLElement>("[data-card]");
        if (lista.length) {
          destino = lista[Math.min(i, lista.length - 1)];
          break;
        }
      }
    }
    destino?.focus();
    destino?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  const alternarMarca = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [closing, setClosing] = useState<{ card: BoardCard; stageId: string; kind: "WON" | "LOST" } | null>(null);
  const ultimoArrastre = useRef(0);
  const acciones: AccionesDeTarjeta = { onVerChat, onInfo, hrefContacto, chatAbiertoId, ultimoArrastre: () => ultimoArrastre.current, marcados, onMarcar: alternarMarca, recienMovida, compacta };

  const franja = useRef<HTMLDivElement>(null);

  // Flechas a las esquinas: la de la derecha lleva al final del tablero; ya en el final, aparece la de la izquierda que regresa al inicio.
  const [posicion, setPosicion] = useState({ desborda: false, alFinal: false });
  // La barrita de arriba: qué parte del tablero se ve (ancho) y dónde está (pos), de 0 a 1.
  const [barra, setBarra] = useState({ ancho: 1, pos: 0 });
  const pista = useRef<HTMLDivElement>(null);
  const filaDeLaBarra = useRef<HTMLDivElement>(null);
  const agarre = useRef<{ x: number; desde: number } | null>(null);
  useEffect(() => {
    const el = franja.current;
    if (!el) return;
    const medir = () => {
      const desborda = el.scrollWidth - el.clientWidth > 8;
      const resto = el.scrollWidth - el.clientWidth;
      setBarra((b) => {
        const ancho = Math.max(el.clientWidth / el.scrollWidth, 0.08);
        const pos = resto > 0 ? Math.min(Math.max(el.scrollLeft / resto, 0), 1) : 0;
        return Math.abs(b.ancho - ancho) < 0.001 && Math.abs(b.pos - pos) < 0.001 ? b : { ancho, pos };
      });
      setPosicion((p) => {
        const alFinal = desborda && el.scrollLeft >= el.scrollWidth - el.clientWidth - 8;
        return p.desborda === desborda && p.alFinal === alFinal ? p : { desborda, alFinal };
      });
    };
    medir();
    el.addEventListener("scroll", medir, { passive: true });
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => {
      el.removeEventListener("scroll", medir);
      observador.disconnect();
    };
  }, [board]);

  // Con el ratón fuera de las columnas (en el espacio entre ellas o a los lados), la rueda desplaza el tablero de lado a lado:
  // hacia abajo, a la derecha; hacia arriba, a la izquierda. Sobre una columna, la rueda sigue moviendo sus tarjetas de arriba abajo.
  useEffect(() => {
    const el = franja.current;
    if (!el) return;
    const alRodar = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-columna]") || e.ctrlKey) return;
      const paso = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!paso) return;
      e.preventDefault();
      el.scrollBy({ left: e.deltaMode === 1 ? paso * 32 : paso });
    };
    el.addEventListener("wheel", alRodar, { passive: false });
    return () => el.removeEventListener("wheel", alRodar);
  }, []);

  // Con el ratón sobre la barrita (o sus flechas), la rueda mueve el tablero de lado a lado.
  useEffect(() => {
    const fila = filaDeLaBarra.current;
    const el = franja.current;
    if (!fila || !el) return;
    const alRodar = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      const paso = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!paso) return;
      e.preventDefault();
      el.scrollBy({ left: e.deltaMode === 1 ? paso * 32 : paso });
    };
    fila.addEventListener("wheel", alRodar, { passive: false });
    return () => fila.removeEventListener("wheel", alRodar);
  }, [posicion.desborda]);

  // Un paso = una columna (con su separación).
  const paso = () => (franja.current?.querySelector<HTMLElement>("[data-columna]")?.offsetWidth ?? 280) + 10;
  const mover = (dir: 1 | -1) => franja.current?.scrollBy({ left: dir * paso(), behavior: "smooth" });

  // Teclado: ← y → mueven el tablero una columna cuando no estás escribiendo ni tienes una tarjeta enfocada (esa usa las flechas para recorrer las tarjetas).
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input,textarea,select,[contenteditable=true],[role=dialog],[role=menu],[role=listbox]")) return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      franja.current?.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * ((franja.current.querySelector<HTMLElement>("[data-columna]")?.offsetWidth ?? 280) + 10), behavior: "smooth" });
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, []);

  // Arrastrar la barrita: lo que se mueve la barrita es proporcional a lo que se mueve el tablero.
  function agarrar(e: React.PointerEvent<HTMLDivElement>) {
    const el = franja.current;
    if (!el) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    agarre.current = { x: e.clientX, desde: el.scrollLeft };
  }
  function arrastrarBarra(e: React.PointerEvent<HTMLDivElement>) {
    const el = franja.current;
    const a = agarre.current;
    const largo = pista.current?.clientWidth;
    if (!el || !a || !largo) return;
    const libre = largo - barra.ancho * largo;
    if (libre > 0) el.scrollLeft = a.desde + ((e.clientX - a.x) * (el.scrollWidth - el.clientWidth)) / libre;
  }
  function saltarEnPista(e: React.PointerEvent<HTMLDivElement>) {
    const el = franja.current;
    if (!el || e.target !== e.currentTarget) return;
    const caja = e.currentTarget.getBoundingClientRect();
    el.scrollTo({ left: ((e.clientX - caja.left) / caja.width) * el.scrollWidth - el.clientWidth / 2, behavior: "smooth" });
  }

  function onDragStart(e: DragStartEvent) {
    if (e.active.data.current?.type === "column") return;
    setActive(e.active.data.current as BoardCard);
  }
  function onDragEnd(e: DragEndEvent) {
    ultimoArrastre.current = Date.now();
    setActive(null);
    if (e.active.data.current?.type === "column") {
      // Columna soltada entre otras: se guarda el nuevo orden de todas.
      if (!e.over || e.active.id === e.over.id || !query.pipelineId) return;
      const ids = board.columns.map((c) => `col:${c.stage.id}`);
      const nuevo = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id))).map((id) => id.slice(4));
      reorderStages.mutate({ pipelineId: query.pipelineId, ids: nuevo });
      if (sonido === "1") sonidoColumna();
      return;
    }
    const card = e.active.data.current as BoardCard;
    const stageId = e.over?.id as string | undefined;
    if (!stageId || stageId === card.stageId) return;
    const stage = board.columns.find((c) => c.stage.id === stageId)?.stage;
    if (stage?.kind === "WON" || stage?.kind === "LOST") setClosing({ card, stageId, kind: stage.kind });
    else {
      destacar(card.id);
      if (sonido === "1") sonidoSoltar();
      move.mutate({ id: card.id, stageId });
    }
  }

  return (
    <DndContext sensors={sensors} collisionDetection={colisiones} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => {
        ultimoArrastre.current = Date.now();
        setActive(null);
      }}>
      <div className="relative flex h-full flex-col">
        {posicion.desborda && !posicion.alFinal ? (
          <button
            type="button"
            onClick={() => franja.current?.scrollTo({ left: franja.current.scrollWidth, behavior: "smooth" })}
            aria-label="Ir a la esquina derecha"
            title="Ir al final del embudo"
            className="absolute top-1/2 right-3 z-20 grid size-11 md:size-14 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-2 border-white bg-brand text-brand-foreground shadow-[0_6px_20px_rgb(0_0_0/0.3)] ring-4 ring-brand/25 transition hover:scale-110 hover:bg-brand/90"
          >
            <ChevronsRight className="size-8" strokeWidth={2.5} />
          </button>
        ) : null}
        {posicion.alFinal ? (
          <button
            type="button"
            onClick={() => franja.current?.scrollTo({ left: 0, behavior: "smooth" })}
            aria-label="Ir a la esquina izquierda"
            title="Volver al inicio del embudo"
            className="absolute top-1/2 left-3 z-20 grid size-11 md:size-14 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-2 border-white bg-brand text-brand-foreground shadow-[0_6px_20px_rgb(0_0_0/0.3)] ring-4 ring-brand/25 transition hover:scale-110 hover:bg-brand/90"
          >
            <ChevronsLeft className="size-8" strokeWidth={2.5} />
          </button>
        ) : null}
        <div ref={franja} onKeyDown={navegarConFlechas} data-franja-tablero className="relative flex min-h-0 flex-1 gap-2.5 overflow-x-auto px-4 pt-1 pb-4 md:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <SortableContext items={board.columns.map((c) => `col:${c.stage.id}`)} strategy={horizontalListSortingStrategy}>
          {board.columns.map((col) => (
            <Column
              key={col.stage.id}
              col={col}
              edicion={puedeEditarColumnas ? { otrasAbiertas: board.columns.filter((c) => c.stage.kind === "OPEN" && c.stage.id !== col.stage.id).map((c) => c.stage), abiertasEnTotal: board.columns.filter((c) => c.stage.kind === "OPEN").length } : undefined}
              orden={ordenes[col.stage.id] ?? "antiguas"}
              onOrden={(o) => guardarOrdenes(JSON.stringify({ ...ordenes, [col.stage.id]: o }))}
              colapsada={contraidas.has(col.stage.id)}
              onColapsar={() => alternarColapso(col.stage.id)}
              marcadas={col.cards.filter((c) => marcados.has(c.id)).length}
              onMarcarTodas={(marcar) => setMarcados((m) => { const n = new Set(m); for (const c of col.cards) { if (marcar) n.add(c.id); else n.delete(c.id); } return n; })}
              onAnadir={onAnadir ? () => onAnadir(col.stage) : undefined}>
              {ordenar(col.cards, ordenes[col.stage.id] ?? "antiguas").map((card) => (
                <Card key={card.id} card={card} acciones={acciones} abierta={col.stage.kind === "OPEN"} libre={!!col.stage.flow} />
              ))}
            </Column>
          ))}
          </SortableContext>
          {puedeEditarColumnas && query.pipelineId ? <BotonAgregarColumna pipelineId={query.pipelineId} libre={board.pipeline.kind === "FREE"} /> : null}
          <div aria-hidden className="w-4 shrink-0" />
        </div>
        {/* Barrita para recorrer el embudo (debajo de las columnas): se agarra y se arrastra; las flechas de los lados mueven una columna. */}
        {posicion.desborda ? (
          <div ref={filaDeLaBarra} className="flex shrink-0 items-center gap-1.5 px-4 pt-0.5 pb-2 md:px-8">
            <button type="button" onClick={() => mover(-1)} aria-label="Columna anterior" title="Una columna a la izquierda" className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border border-border-input bg-surface text-muted transition hover:bg-surface-2 hover:text-foreground">
              <ChevronLeft className="size-4" />
            </button>
            <div ref={pista} onPointerDown={saltarEnPista} className="relative h-3.5 min-w-0 flex-1 cursor-pointer rounded-full bg-foreground/10">
              <div
                role="slider"
                tabIndex={0}
                aria-label="Moverse por el embudo"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(barra.pos * 100)}
                onPointerDown={agarrar}
                onPointerMove={arrastrarBarra}
                onPointerUp={() => (agarre.current = null)}
                onPointerCancel={() => (agarre.current = null)}
                className="absolute inset-y-0 cursor-grab touch-none rounded-full bg-foreground/45 transition-colors hover:bg-foreground/60 active:cursor-grabbing active:bg-foreground/70"
                style={{ width: `${barra.ancho * 100}%`, left: `${barra.pos * (1 - barra.ancho) * 100}%` }}
              />
            </div>
            <button type="button" onClick={() => mover(1)} aria-label="Columna siguiente" title="Una columna a la derecha" className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border border-border-input bg-surface text-muted transition hover:bg-surface-2 hover:text-foreground">
              <ChevronRight className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
      {elegidas.length > 0 ? <BarraDeSeleccion elegidas={elegidas} etapasAbiertas={board.columns.filter((c) => c.stage.kind === "OPEN").map((c) => c.stage)} onLimpiar={() => setMarcados(new Set())} /> : null}
      <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.18, 0.67, 0.6, 1.22)" }}>{active ? <Card card={active} overlay acciones={acciones} abierta libre={!!board.columns.find((c) => c.stage.id === active.stageId)?.stage.flow} /> : null}</DragOverlay>
      {closing ? (
        <CloseDealDialog
          open
          kind={closing.kind}
          initialValue={closing.card.value}
          onOpenChange={(v) => !v && setClosing(null)}
          loading={move.isPending}
          onConfirm={(v) =>
            move.mutate(
              { id: closing.card.id, stageId: closing.stageId, ...v },
              {
                onSuccess: () => {
                  if (closing.kind === "WON") {
                    confetti();
                    if (sonido === "1") campanita();
                  } else if (sonido === "1") sonidoSoltar();
                  destacar(closing.card.id);
                  setClosing(null);
                },
              },
            )
          }
        />
      ) : null}
    </DndContext>
  );
}
