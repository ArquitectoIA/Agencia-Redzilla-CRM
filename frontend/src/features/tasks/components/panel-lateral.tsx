"use client";

import { format, formatDistanceToNowStrict } from "date-fns";
import { es } from "date-fns/locale";
import { Check, PartyPopper, Pencil } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { TIPOS, tipoDe } from "../agenda";
import { useTaskMutations } from "../hooks/use-tasks";
import type { Task, TaskKind } from "../types";

/** La tarjeta que se ve primero: qué sigue, en cuánto tiempo y el botón para darlo por hecho. */
export function ProximaTarea({ t, onEdit }: { t?: Task; onEdit?: (t: Task) => void }) {
  const { complete } = useTaskMutations();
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
      <p className="flex items-center justify-between gap-2 text-[12px] font-semibold opacity-90">
        <span>Tu próxima tarea</span>
        <span className="rounded-full bg-white/20 px-2 py-0.5">{formatDistanceToNowStrict(new Date(t.dueAt), { locale: es, addSuffix: true })}</span>
      </p>
      <p className="mt-2 font-display text-lg leading-snug font-bold">{t.title}</p>
      <p className="mt-1 flex items-center gap-1.5 text-[13px] opacity-90">
        <Icono className="size-3.5" aria-hidden /> {tipo.texto}
        {t.person?.name ? ` · ${t.person.name}` : ""}
      </p>
      <p className="text-[13px] opacity-90 first-letter:uppercase">{format(new Date(t.dueAt), "EEEE d · HH:mm", { locale: es })}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => complete.mutate({ id: t.id })} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-[13px] font-semibold text-brand transition hover:bg-white/90">
          <Check className="size-4" strokeWidth={3} /> Hecha
        </button>
        {onEdit ? (
          <button type="button" onClick={() => onEdit(t)} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/50 px-3 py-2 text-[13px] font-semibold transition hover:bg-white/10">
            <Pencil className="size-3.5" /> Cambiar
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Cuánto hay pendiente de cada tipo; tocar uno filtra la agenda y tocarlo otra vez la deja completa. */
export function PorTipo({ pendientes, elegido, onElegir }: { pendientes: Task[]; elegido: TaskKind | null; onElegir: (k: TaskKind | null) => void }) {
  const mayor = Math.max(1, ...(Object.keys(TIPOS) as TaskKind[]).map((k) => pendientes.filter((t) => tipoDe(t) === k).length));
  return (
    <Card className="p-3">
      <p className="px-1 pb-1 text-[13px] font-semibold">Pendientes por tipo</p>
      {(Object.keys(TIPOS) as TaskKind[]).map((k) => {
        const { texto, icono: Icono, color } = TIPOS[k];
        const n = pendientes.filter((t) => tipoDe(t) === k).length;
        return (
          <button key={k} type="button" aria-pressed={elegido === k} onClick={() => onElegir(elegido === k ? null : k)} className={cn("block w-full rounded-lg px-1 py-1.5 text-left transition hover:bg-surface-2", elegido && elegido !== k && "opacity-45")}>
            <span className="flex items-center gap-2 text-[13px]">
              <Icono className="size-3.5" style={{ color }} aria-hidden />
              <span className={cn(elegido === k && "font-semibold")}>{texto}</span>
              <span className="ml-auto font-semibold tabular-nums">{n}</span>
            </span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
              <span className="block h-full rounded-full transition-all" style={{ width: `${(n / mayor) * 100}%`, background: color }} />
            </span>
          </button>
        );
      })}
    </Card>
  );
}
