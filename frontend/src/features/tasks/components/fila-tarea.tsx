"use client";

import { useState } from "react";
import Link from "next/link";
import { format, formatDistanceToNowStrict } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarClock, Check, Flag, MessageCircle, MoreHorizontal, Pencil, Repeat2, Sparkles, StickyNote, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/overlays";
import { ChannelIcon } from "@/features/inbox/components/channel-icon";
import { cn } from "@/lib/utils";
import { EQUIPOS, PRIORIDADES, REPETICIONES, TIPOS, equipoDe, tinte, tipoDe } from "../agenda";
import { FECHAS_RAPIDAS } from "../fechas-rapidas";
import { useTaskMutations } from "../hooks/use-tasks";
import type { Task } from "../types";

/** Una tarea de la agenda: la hora a la izquierda y una tarjeta con el color suave de su tipo. */
export function FilaTarea({ t, ahora, responsable, fotoResponsable, onEdit }: { t: Task; ahora: Date; responsable?: string; fotoResponsable?: string | null; /** Sin esto (observador o tarea cerrada) no se ofrece cambiarla. */ onEdit?: () => void }) {
  const { complete, update } = useTaskMutations();
  const abierta = t.status === "OPEN";
  const atrasada = abierta && new Date(t.dueAt) < ahora;
  const tipo = TIPOS[tipoDe(t)];
  const Icono = tipo.icono;
  const [cerrando, setCerrando] = useState(false);
  /** Primero se ve que quedó hecha (el chulo salta y la fila se va) y después se guarda. */
  function marcar() {
    setCerrando(true);
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => complete.mutate({ id: t.id }, { onError: () => setCerrando(false) }), quieto ? 0 : 550);
  }
  return (
    <li className={cn("grid grid-cols-[3.25rem_minmax(0,1fr)] gap-2 transition-all delay-200 duration-300 motion-reduce:transition-none sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-3", cerrando && "translate-x-6 opacity-0")}>
      <div className="pt-3 text-right">
        <span className={cn("block text-[14px] font-bold tabular-nums", atrasada ? "text-danger" : !abierta && "text-muted")}>{format(new Date(t.dueAt), "HH:mm")}</span>
        {atrasada ? <span className="block text-[11px] leading-tight text-danger">{formatDistanceToNowStrict(new Date(t.dueAt), { locale: es, addSuffix: true })}</span> : null}
      </div>
      <div className="flex items-center gap-2 rounded-2xl sm:gap-3 border border-l-4 border-border px-3 py-3 transition hover:shadow-card" style={abierta ? { background: tinte(tipo.color, 6), borderLeftColor: tipo.color } : { background: "var(--surface)" }}>
        <button
          type="button"
          onClick={marcar}
          disabled={!abierta || cerrando}
          className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 transition duration-300", cerrando && "scale-125", t.status === "DONE" || cerrando ? "border-success bg-success text-white" : "border-border-input bg-surface text-transparent enabled:hover:border-success enabled:hover:text-success")}
          aria-label="Marcar hecho"
          title={abierta ? "Marcar como hecha" : undefined}
        >
          <Check className="size-3.5" strokeWidth={3} />
        </button>
        {t.person ? (
          <Link href={`/contactos/${t.person.id}?volver=%2Fseguimientos`} className="relative shrink-0" aria-label={`Ver la ficha de ${t.person.name ?? "Sin nombre"}`}>
            <Avatar name={t.person.name} src={t.person.avatarUrl} size={34} />
            {t.person.canal ? (
              <span className="absolute -right-1 -bottom-1">
                <ChannelIcon type={t.person.canal} badge className="size-3" />
              </span>
            ) : null}
          </Link>
        ) : null}
        <div className="min-w-0 flex-1">
          {onEdit ? (
            <button type="button" onClick={onEdit} className="block max-w-full text-left text-[14.5px] font-semibold hover:text-brand sm:truncate">
              {t.title}
            </button>
          ) : (
            <p className={cn("text-[14.5px] font-semibold sm:truncate", !abierta && "text-muted line-through")}>{t.title}</p>
          )}
          {t.notes ? (
            <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted" title={t.notes}>
              <StickyNote className="size-3 shrink-0" aria-label="Nota" />
              <span className="truncate">{t.notes}</span>
            </p>
          ) : null}
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
            <span className="inline-flex items-center gap-1 font-medium" style={abierta ? { color: `color-mix(in oklab, ${tipo.color} 75%, var(--foreground))` } : undefined}>
              <Icono className="size-3" aria-hidden /> {tipo.texto}
            </span>
            {t.person ? (
              <Link href={`/contactos/${t.person.id}?volver=%2Fseguimientos`} className="inline-flex min-w-0 items-center gap-1 text-foreground/80 hover:text-brand hover:underline">
                <span className="truncate">{t.person.name ?? "Sin nombre"}</span>
              </Link>
            ) : null}
            <span className="rounded-full border border-border bg-surface px-2 py-px text-[11px] font-semibold">{EQUIPOS[equipoDe(t)]}</span>
            {t.priority && t.priority !== "MEDIA" ? (
              <span className={cn("inline-flex items-center gap-0.5 font-semibold", t.priority === "ALTA" && "text-danger")}>
                <Flag className="size-3" aria-hidden /> {PRIORIDADES[t.priority]}
              </span>
            ) : null}
            {t.repeat ? (
              <span className="inline-flex items-center gap-0.5">
                <Repeat2 className="size-3" aria-hidden /> {REPETICIONES[t.repeat]}
              </span>
            ) : null}
            {t.status === "DISMISSED" ? <span>Descartada</span> : null}
            {t.suggestedByAi ? (
              <span className="inline-flex items-center gap-0.5 text-brand">
                <Sparkles className="size-3" /> IA
              </span>
            ) : null}
          </p>
        </div>
        {t.conversationId ? (
          <Button size="icon-sm" variant="ghost" asChild>
            <Link href={`/bandeja/${t.conversationId}`} aria-label="Abrir conversación" title="Abrir conversación">
              <MessageCircle />
            </Link>
          </Button>
        ) : null}
        <span title={responsable ? `Responsable: ${responsable}` : undefined} className="hidden sm:block">
          <Avatar name={responsable} src={fotoResponsable} size={30} />
        </span>
        {onEdit ? (
          <DropdownMenu>
            <DropdownTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label="Más opciones" title="Más opciones">
                <MoreHorizontal />
              </Button>
            </DropdownTrigger>
            <DropdownContent align="end">
              {FECHAS_RAPIDAS.map((f) => (
                <DropdownItem key={f.texto} onSelect={() => update.mutate({ id: t.id, dueAt: f.aplicar(new Date(t.dueAt)).toISOString() })}>
                  <CalendarClock /> Pasar a: {f.texto.toLowerCase()}
                </DropdownItem>
              ))}
              <DropdownSeparator />
              <DropdownItem onSelect={onEdit}>
                <Pencil /> Editar
              </DropdownItem>
              <DropdownItem onSelect={() => complete.mutate({ id: t.id, status: "DISMISSED" })}>
                <X /> {t.repeat ? "Descartar y no repetir" : "Descartar"}
              </DropdownItem>
            </DropdownContent>
          </DropdownMenu>
        ) : null}
      </div>
    </li>
  );
}
