"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { AlertTriangle, ChevronsLeftRight, Clock, MessageCircle, UserRound } from "lucide-react";
import confetti from "./confetti";
import { Avatar } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { CHANNEL_META, ChannelIcon } from "@/features/inbox/components/channel-icon";
import { useMemberMap } from "@/features/team";
import { formatMoney, formatPhone, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMoveOpportunity } from "../hooks/use-pipeline";
import type { Board, BoardCard, BoardQuery } from "../types";
import { CloseDealDialog } from "./close-deal-dialog";

interface AccionesDeTarjeta {
  /** Abre el chat en el panel lateral, sin salir del embudo. */
  onVerChat: (card: BoardCard) => void;
  /** Dónde lleva el nombre: la ficha del contacto, con la vuelta marcada para regresar a este embudo. */
  hrefContacto: (personId: string) => string;
  chatAbiertoId: string | null;
}

/**
 * La tarjeta se agarra desde cualquier parte para arrastrarla (el arrastre empieza al mover unos píxeles,
 * así que pulsar el nombre o «Ver chat» sigue funcionando como un clic normal).
 */
function Card({ card, overlay, acciones }: { card: BoardCard; overlay?: boolean; acciones: AccionesDeTarjeta }) {
  const account = useActiveAccount();
  const members = useMemberMap();
  const asesorId = card.conversation?.assigneeId ?? card.ownerId;
  const asesor = asesorId ? members.get(asesorId) : undefined;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.id, data: card });
  const telefono = formatPhone(card.person.identifiers.find((i) => i.type === "PHONE")?.value);
  const canal = card.conversation?.channelType;
  const nombre = card.person.name ?? card.title;
  const chatAbierto = !!card.conversation && acciones.chatAbiertoId === card.conversation.id;

  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : listeners)}
      {...(overlay ? {} : attributes)}
      data-card={card.id}
      className={cn(
        "group cursor-grab rounded-xl border bg-surface p-3.5 shadow-card transition select-none hover:border-brand/40 hover:shadow-pop active:cursor-grabbing",
        card.isStale ? "border-warning/60" : "border-border-input/50",
        chatAbierto && "border-brand ring-2 ring-brand/25",
        isDragging && !overlay && "opacity-30",
        overlay && "rotate-2 cursor-grabbing shadow-pop",
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="relative shrink-0">
          <Avatar name={card.person.name ?? card.title} size={36} />
          {canal ? (
            <span className="absolute -right-1 -bottom-1">
              <ChannelIcon type={canal} badge />
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <Link href={acciones.hrefContacto(card.personId)} className="block truncate text-[14px] leading-tight font-bold hover:text-brand hover:underline" title={nombre}>
            {nombre}
          </Link>
          {card.waUsername ? (
            <p className="truncate text-[12px] font-medium text-[#128C7E]" title="Usuario de WhatsApp">
              @{card.waUsername}
            </p>
          ) : telefono ? (
            <p className="truncate text-[12px] text-muted">{telefono}</p>
          ) : null}
          {card.title !== nombre ? <p className="truncate text-[12px] text-muted">{card.title}</p> : null}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <span className="font-display text-[16px] font-bold tabular">{formatMoney(card.value, account?.currency)}</span>
        {card.score != null ? <span className="rounded bg-surface-2 px-1.5 text-[11px] font-semibold text-muted">{card.score} pts</span> : null}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
        {canal ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-1 font-medium" title={card.conversation?.channelName}>
            <ChannelIcon type={canal} className="size-3.5" /> {CHANNEL_META[canal].label}
          </span>
        ) : null}
        <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-surface-2 px-1.5 py-1 font-medium" title={asesor ? `Asesor: ${asesor.name}` : "Sin asesor asignado"}>
          {asesor ? <Avatar name={asesor.name} size={16} /> : <UserRound className="size-3.5 text-muted" />}
          <span className={cn("truncate", !asesor && "text-muted")}>{asesor ? asesor.name.split(" ")[0] : "Sin asesor"}</span>
        </span>
        {card.person.tags.slice(0, 1).map((t) => (
          <span key={t.tag.id} className="max-w-[110px] truncate rounded-md px-1.5 py-1 font-medium" style={{ background: `${t.tag.color}1f`, color: t.tag.color }}>
            {t.tag.name}
          </span>
        ))}
      </div>

      <div className="mt-2.5 space-y-0.5 text-[11.5px] text-muted">
        {card.isStale ? (
          <p className="inline-flex items-center gap-1 font-semibold text-warning">
            <AlertTriangle className="size-3" /> Estancada · {card.daysInStage} días en la etapa
          </p>
        ) : (
          <p>{card.daysInStage === 0 ? "Hoy en la etapa" : `${card.daysInStage} días en la etapa`}</p>
        )}
        {card.conversation ? (
          <p className="inline-flex items-center gap-1">
            <Clock className="size-3" /> Último mensaje {timeAgo(card.conversation.lastMessageAt)}
          </p>
        ) : null}
      </div>

      {card.conversation ? (
        <button
          type="button"
          onClick={() => acciones.onVerChat(card)}
          className={cn(
            "mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[12.5px] font-semibold transition",
            chatAbierto ? "border-brand bg-brand text-brand-foreground" : "border-border-input/60 bg-surface text-foreground hover:border-brand hover:bg-brand-soft hover:text-brand",
          )}
        >
          <MessageCircle className="size-4" /> {chatAbierto ? "Chat abierto" : "Ver chat"}
        </button>
      ) : (
        <p className="mt-3 rounded-lg bg-surface-2 py-1.5 text-center text-[12px] text-muted">Sin chat vinculado</p>
      )}
    </div>
  );
}

function Column({ col, children }: { col: Board["columns"][number]; children: React.ReactNode }) {
  const account = useActiveAccount();
  const { setNodeRef, isOver } = useDroppable({ id: col.stage.id });
  const kindTone = col.stage.kind === "WON" ? "bg-success/[0.09]" : col.stage.kind === "LOST" ? "bg-danger/[0.07]" : "bg-foreground/[0.055]";
  const color = col.stage.color ?? "var(--muted)";
  return (
    <div className="flex w-[304px] shrink-0 flex-col overflow-hidden rounded-2xl border border-border-input/40 bg-surface shadow-card" data-columna={col.stage.name}>
      <div className="border-t-[5px] px-3.5 pt-3 pb-2.5" style={{ borderTopColor: color }}>
        <div className="flex items-center gap-2">
          <h3 className="text-[14px] font-bold">{col.stage.name}</h3>
          <span className="rounded-full px-2 py-0.5 text-[11.5px] font-bold text-white tabular" style={{ background: color }}>
            {col.count}
          </span>
          <span className="ml-auto text-[11px] font-medium text-muted">{col.stage.probability}%</span>
        </div>
        <p className="mt-1 text-[12px] text-muted tabular">
          {formatMoney(col.total, account?.currency, true)} {col.stage.kind === "OPEN" ? `· esperado ${formatMoney(col.expected, account?.currency, true)}` : ""}
        </p>
      </div>
      <div ref={setNodeRef} className={cn("scroll-thin min-h-0 flex-1 space-y-2.5 overflow-y-auto border-t border-border p-2.5 transition", kindTone, isOver && "bg-brand-soft ring-2 ring-brand/40 ring-inset")}>
        {children}
        {col.cards.length === 0 ? <p className="rounded-xl border border-dashed border-border-input/60 py-8 text-center text-[12.5px] text-muted">Arrastra aquí</p> : null}
      </div>
    </div>
  );
}

export function KanbanBoard({ board, query, onVerChat, hrefContacto, chatAbiertoId }: { board: Board; query: BoardQuery } & AccionesDeTarjeta) {
  const move = useMoveOpportunity(query);
  // Ratón: arrastra al mover 6 píxeles. Dedo: hay que mantener pulsado un momento, para que deslizar siga desplazando la pantalla.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }));
  const [active, setActive] = useState<BoardCard | null>(null);
  const [closing, setClosing] = useState<{ card: BoardCard; stageId: string; kind: "WON" | "LOST" } | null>(null);
  const acciones: AccionesDeTarjeta = { onVerChat, hrefContacto, chatAbiertoId };

  // Con el ratón fuera de las columnas (en el espacio entre ellas o a los lados), la rueda desplaza el tablero de lado a lado:
  // hacia abajo, a la derecha; hacia arriba, a la izquierda. Sobre una columna, la rueda sigue moviendo sus tarjetas de arriba abajo.
  const franja = useRef<HTMLDivElement>(null);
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

  function onDragStart(e: DragStartEvent) {
    setActive(e.active.data.current as BoardCard);
  }
  function onDragEnd(e: DragEndEvent) {
    setActive(null);
    const card = e.active.data.current as BoardCard;
    const stageId = e.over?.id as string | undefined;
    if (!stageId || stageId === card.stageId) return;
    const stage = board.columns.find((c) => c.stage.id === stageId)?.stage;
    if (stage?.kind === "WON" || stage?.kind === "LOST") setClosing({ card, stageId, kind: stage.kind });
    else move.mutate({ id: card.id, stageId });
  }

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
      <div className="relative h-full">
        {/* Franja libre entre los filtros y las columnas: con el ratón aquí, la rueda mueve el tablero de lado a lado sin chocar con ninguna columna. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 flex h-14 items-center gap-2 px-4 text-[12px] text-muted md:px-8">
          <ChevronsLeftRight className="size-4" /> Pasa el ratón por esta franja y usa la rueda para moverte entre las columnas
        </div>
        <div ref={franja} data-franja-tablero className="scroll-thin flex h-full gap-8 overflow-x-auto px-4 pt-14 pb-4 md:px-8">
          {board.columns.map((col) => (
            <Column key={col.stage.id} col={col}>
              {col.cards.map((card) => (
                <Card key={card.id} card={card} acciones={acciones} />
              ))}
            </Column>
          ))}
          <div aria-hidden className="w-4 shrink-0" />
        </div>
      </div>
      <DragOverlay>{active ? <Card card={active} overlay acciones={acciones} /> : null}</DragOverlay>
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
                  if (closing.kind === "WON") confetti();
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
