"use client";

import Link from "next/link";
import { format } from "date-fns";
import { CalendarClock, Check, MessageCircle, Pencil, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { EQUIPOS, TIPOS, equipoDe, tipoDe } from "../agenda";
import { FECHAS_RAPIDAS } from "../fechas-rapidas";
import { useTaskMutations } from "../hooks/use-tasks";
import type { Task } from "../types";

/** Columnas de la tabla en pantallas anchas; el encabezado y las filas usan la misma medida. */
export const COLUMNAS = "md:grid-cols-[1.5rem_3.5rem_minmax(0,1fr)_5.5rem_2rem_8.5rem]";

export function FilaTarea({ t, ahora, responsable, onEdit }: { t: Task; ahora: Date; responsable?: string; /** Sin esto (observador o tarea cerrada) no se ofrece cambiarla. */ onEdit?: () => void }) {
  const { complete, update } = useTaskMutations();
  const abierta = t.status === "OPEN";
  const atrasada = abierta && new Date(t.dueAt) < ahora;
  const tipo = TIPOS[tipoDe(t)];
  const Icono = tipo.icono;
  return (
    <li className={cn("relative grid grid-cols-[1.5rem_3.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-3 pr-3 pl-5 transition hover:bg-surface-2/60", COLUMNAS)}>
      <span className="absolute inset-y-2 left-1.5 w-1 rounded-full" style={{ background: abierta ? tipo.color : "var(--border)" }} aria-hidden />
      <button
        type="button"
        onClick={() => complete.mutate({ id: t.id })}
        disabled={!abierta}
        className={cn("grid size-6 place-items-center rounded-full border-2 transition", t.status === "DONE" ? "border-success bg-success text-white" : "border-border-input text-transparent enabled:hover:border-success enabled:hover:text-success")}
        aria-label="Marcar hecho"
        title={abierta ? "Marcar como hecha" : undefined}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </button>
      <span className={cn("text-[13.5px] font-semibold tabular-nums", atrasada ? "text-danger" : !abierta && "text-muted")}>{format(new Date(t.dueAt), "HH:mm")}</span>
      <div className="min-w-0">
        <p className={cn("text-[14px] font-semibold md:truncate", !abierta && "text-muted line-through")}>{t.title}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Icono className="size-3" style={{ color: tipo.color }} aria-hidden /> {tipo.texto}
          </span>
          {t.person ? (
            <span className="min-w-0 truncate">
              ·{" "}
              <Link href={`/contactos/${t.person.id}?volver=%2Fseguimientos`} className="font-medium text-foreground/80 hover:text-brand hover:underline">
                {t.person.name ?? "Sin nombre"}
              </Link>
            </span>
          ) : null}
          {t.status === "DISMISSED" ? <span>· Descartada</span> : null}
          {t.suggestedByAi ? (
            <span className="inline-flex items-center gap-0.5 text-brand">
              · <Sparkles className="size-3" /> IA
            </span>
          ) : null}
        </p>
      </div>
      <span className="col-start-3 w-fit rounded-md bg-surface-2 px-2 py-0.5 text-[11.5px] font-semibold text-foreground/70 md:col-start-auto">{EQUIPOS[equipoDe(t)]}</span>
      <span className="hidden md:block" title={responsable ? `Responsable: ${responsable}` : undefined}>
        <Avatar name={responsable} size={28} />
      </span>
      <div className="col-span-3 flex items-center justify-end gap-0.5 md:col-span-1">
        {t.conversationId ? (
          <Button size="icon-sm" variant="ghost" asChild>
            <Link href={`/bandeja/${t.conversationId}`} aria-label="Abrir conversación" title="Abrir conversación">
              <MessageCircle />
            </Link>
          </Button>
        ) : null}
        {onEdit ? (
          <>
            <DropdownMenu>
              <DropdownTrigger asChild>
                <Button size="icon-sm" variant="ghost" aria-label="Reprogramar" title="Reprogramar">
                  <CalendarClock />
                </Button>
              </DropdownTrigger>
              <DropdownContent align="end">
                {FECHAS_RAPIDAS.map((f) => (
                  <DropdownItem key={f.texto} onSelect={() => update.mutate({ id: t.id, dueAt: f.aplicar(new Date(t.dueAt)).toISOString() })}>
                    {f.texto}
                  </DropdownItem>
                ))}
                <DropdownItem onSelect={onEdit}>Elegir fecha…</DropdownItem>
              </DropdownContent>
            </DropdownMenu>
            <Button size="icon-sm" variant="ghost" onClick={onEdit} aria-label="Editar" title="Editar">
              <Pencil />
            </Button>
          </>
        ) : null}
        {abierta ? (
          <Button size="icon-sm" variant="ghost" onClick={() => complete.mutate({ id: t.id, status: "DISMISSED" })} aria-label="Descartar" title="Descartar">
            <X />
          </Button>
        ) : null}
      </div>
    </li>
  );
}
