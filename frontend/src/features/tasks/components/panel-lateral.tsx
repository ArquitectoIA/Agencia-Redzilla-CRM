"use client";

import { format, formatDistanceToNowStrict } from "date-fns";
import { es } from "date-fns/locale";
import { Check, PartyPopper, Pencil } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { TIPOS, tipoDe } from "../agenda";
import { useTaskMutations } from "../hooks/use-tasks";
import type { Task } from "../types";

/** La tarjeta que se ve primero: qué sigue, en cuánto tiempo y el botón para darlo por hecho. */
export function ProximaTarea({ t, onEdit, onHecha }: { t?: Task; onEdit?: (t: Task) => void; onHecha?: (t: Task) => void }) {
  const { complete } = useTaskMutations();
  // Sin permiso para cambiarla (observador) no se ofrece ningún botón.
  if (!t)
    return (
      <Card className="flex items-center gap-3 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success/10 text-success">
          <PartyPopper className="size-5" aria-hidden />
        </span>
        <p className="text-[13px] text-muted">
          <strong className="block text-foreground">Nada en camino</strong>No tienes tareas por venir.
        </p>
      </Card>
    );
  const tipo = TIPOS[tipoDe(t)];
  const Icono = tipo.icono;
  return (
    <div className="rounded-2xl bg-brand p-4 text-brand-foreground shadow-pop">
      <p className="flex items-center justify-between gap-2 text-[12px] font-semibold">
        <span className="opacity-90">Tu próxima tarea</span>
        <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-brand">{formatDistanceToNowStrict(new Date(t.dueAt), { locale: es, addSuffix: true })}</span>
      </p>
      <p className="mt-2 font-display text-lg leading-snug font-bold">{t.title}</p>
      <p className="mt-1 flex items-center gap-1.5 text-[13px] opacity-90">
        <Icono className="size-3.5" aria-hidden /> {tipo.texto}
        {t.person?.name ? ` · ${t.person.name}` : ""}
      </p>
      <p className="text-[13px] opacity-90 first-letter:uppercase">{format(new Date(t.dueAt), "EEEE d · HH:mm", { locale: es })}</p>
      <div className="mt-3 flex gap-2">
        {onEdit ? (
        <button type="button" disabled={complete.isPending} onClick={() => complete.mutateAsync({ id: t.id }).then(() => onHecha?.(t), () => {})} className="disabled:opacity-60 inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-[13px] font-semibold text-brand transition hover:bg-white/90">
          <Check className="size-4" strokeWidth={3} /> Hecha
        </button>
        ) : null}
        {onEdit ? (
          <button type="button" onClick={() => onEdit(t)} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/50 px-3 py-2 text-[13px] font-semibold transition hover:bg-white/10">
            <Pencil className="size-3.5" /> Cambiar
          </button>
        ) : null}
      </div>
    </div>
  );
}
