"use client";

import Link from "next/link";
import { useState } from "react";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { AlertTriangle, GripVertical, MessageCircle } from "lucide-react";
import confetti from "./confetti";
import { Avatar } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMemberMap } from "@/features/team";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMoveOpportunity } from "../hooks/use-pipeline";
import type { Board, BoardCard } from "../types";
import { CloseDealDialog } from "./close-deal-dialog";

function Card({ card, overlay }: { card: BoardCard; overlay?: boolean }) {
  const account = useActiveAccount();
  const members = useMemberMap();
  const owner = card.ownerId ? members.get(card.ownerId) : undefined;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.id, data: card });
  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      className={cn(
        "group rounded-xl border bg-surface p-3 shadow-card transition",
        card.isStale ? "border-warning/50" : "border-border",
        isDragging && !overlay && "opacity-30",
        overlay && "rotate-2 shadow-pop",
      )}
    >
      <div className="flex items-start gap-2">
        <button {...(overlay ? {} : listeners)} {...(overlay ? {} : attributes)} className="mt-0.5 cursor-grab touch-none text-muted/50 hover:text-muted active:cursor-grabbing" aria-label="Arrastrar">
          <GripVertical className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <Link href={`/contactos/${card.personId}`} className="block truncate text-[13.5px] font-semibold hover:text-brand">
            {card.person.name ?? card.title}
          </Link>
          <p className="truncate text-[12px] text-muted">{card.title}</p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="font-display text-[15px] font-bold tabular">{formatMoney(card.value, account?.currency)}</span>
        {card.score != null ? <span className="rounded bg-surface-2 px-1.5 text-[11px] font-semibold text-muted">{card.score} pts</span> : null}
        <span className="ml-auto flex items-center gap-1.5">
          {card.conversationId ? (
            <Link href={`/bandeja/${card.conversationId}`} className="text-muted hover:text-brand" aria-label="Abrir chat">
              <MessageCircle className="size-4" />
            </Link>
          ) : null}
          {owner ? <Avatar name={owner.name} size={22} /> : null}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[11px]">
        {card.isStale ? (
          <span className="inline-flex items-center gap-1 font-semibold text-warning">
            <AlertTriangle className="size-3" /> Estancada · {card.daysInStage} días
          </span>
        ) : (
          <span className="text-muted">{card.daysInStage === 0 ? "Hoy en la etapa" : `${card.daysInStage} días en la etapa`}</span>
        )}
        {card.person.tags.slice(0, 1).map((t) => (
          <span key={t.tag.id} className="ml-auto truncate rounded px-1.5 py-0.5" style={{ background: `${t.tag.color}18`, color: t.tag.color }}>
            {t.tag.name}
          </span>
        ))}
      </div>
    </div>
  );
}

function Column({ col, children }: { col: Board["columns"][number]; children: React.ReactNode }) {
  const account = useActiveAccount();
  const { setNodeRef, isOver } = useDroppable({ id: col.stage.id });
  const kindTone = col.stage.kind === "WON" ? "bg-success/[0.05]" : col.stage.kind === "LOST" ? "bg-danger/[0.04]" : "bg-surface-2/50";
  return (
    <div className="flex w-[290px] shrink-0 flex-col">
      <div className="mb-2 px-1">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full" style={{ background: col.stage.color ?? "var(--muted)" }} />
          <h3 className="text-[13.5px] font-semibold">{col.stage.name}</h3>
          <span className="rounded-full bg-surface-2 px-2 text-[11px] font-semibold text-muted tabular">{col.count}</span>
          <span className="ml-auto text-[11px] text-muted">{col.stage.probability}%</span>
        </div>
        <p className="mt-0.5 text-[12px] text-muted tabular">
          {formatMoney(col.total, account?.currency, true)} {col.stage.kind === "OPEN" ? `· esperado ${formatMoney(col.expected, account?.currency, true)}` : ""}
        </p>
      </div>
      <div ref={setNodeRef} className={cn("scroll-thin flex-1 space-y-2 overflow-y-auto rounded-2xl p-2 transition", kindTone, isOver && "bg-brand-soft ring-2 ring-brand/30")}>
        {children}
        {col.cards.length === 0 ? <p className="py-6 text-center text-[12px] text-muted">Arrastra aquí</p> : null}
      </div>
    </div>
  );
}

export function KanbanBoard({ board, query }: { board: Board; query: object }) {
  const move = useMoveOpportunity(query);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const [active, setActive] = useState<BoardCard | null>(null);
  const [closing, setClosing] = useState<{ card: BoardCard; stageId: string; kind: "WON" | "LOST" } | null>(null);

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
      <div className="scroll-thin flex h-full gap-4 overflow-x-auto px-4 pb-4 md:px-8">
        {board.columns.map((col) => (
          <Column key={col.stage.id} col={col}>
            {col.cards.map((card) => (
              <Card key={card.id} card={card} />
            ))}
          </Column>
        ))}
      </div>
      <DragOverlay>{active ? <Card card={active} overlay /> : null}</DragOverlay>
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
