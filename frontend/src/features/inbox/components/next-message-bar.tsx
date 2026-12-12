"use client";

import { useState } from "react";
import { CalendarClock, Check, Send, Sparkles, Timer } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/primitives";
import { useNextAction, useTaskMutations } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { useAccionesSiguienteMensaje, useSiguienteMensaje } from "../hooks/use-inbox";
import type { ConversationDetail } from "../types";
import { useVentanaCerrada } from "./window-countdown";

/** El texto libre tiene que salir 2 minutos antes de que cierre la ventana de 24 h (la misma regla del servidor). */
const MARGEN_DE_VENTANA_MS = 2 * 60 * 1000;
const MAX_TEXTO = 4096;
const FORMATO_LOCAL = "yyyy-MM-dd'T'HH:mm";

/** Última hora en la que se puede programar un texto libre; sin ventana de 24 h (otros canales), no hay tope. */
function topeDe(w: ConversationDetail["window"]): Date | null {
  return w.applies && w.expiresAt ? new Date(new Date(w.expiresAt).getTime() - MARGEN_DE_VENTANA_MS) : null;
}

/** La hora que se propone: en 2 horas, sin pasarse del tope; sin ventana, mañana a esta hora. */
function horaPropuesta(tope: Date | null): Date {
  const ahora = Date.now();
  const propuesta = new Date(ahora + (tope ? 2 : 24) * 3_600_000);
  propuesta.setMinutes(Math.floor(propuesta.getMinutes() / 5) * 5, 0, 0);
  if (tope && propuesta.getTime() > tope.getTime()) return new Date(Math.floor(tope.getTime() / 60_000) * 60_000);
  return propuesta;
}

/** El reloj, aparte del dibujo de la pantalla (solo se lee al tocar algo). */
const reloj = () => Date.now();

const cuando = (d: Date) => format(d, "EEE d MMM, HH:mm", { locale: es });

/**
 * Siguiente mensaje arriba de cada chat: el texto que saldrá solo hacia el cliente y a qué hora. Con ventana de 24 h, la
 * hora tiene que ser antes de que cierre. Si el cliente escribe antes, el mensaje se cancela solo.
 */
export function NextMessageBar({ conversationId, window: ventana }: { conversationId: string; window: ConversationDetail["window"] }) {
  const { data: programado, isLoading } = useSiguienteMensaje(conversationId);
  const { data: tarea } = useNextAction(conversationId);
  const { complete } = useTaskMutations();
  const { programar, cancelar } = useAccionesSiguienteMensaje(conversationId);
  const cerrada = useVentanaCerrada(ventana);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [hora, setHora] = useState("");
  /** El momento en que se abrió el formulario o se tocó por última vez: sirve de «ahora» al validar sin leer el reloj al dibujar. */
  const [ahora, setAhora] = useState(0);

  const tope = topeDe(ventana);
  const maximo = tope ? format(tope, FORMATO_LOCAL) : undefined;

  function abrir(textoInicial = "", horaInicial?: Date) {
    setTexto(textoInicial);
    setHora(format(horaInicial ?? horaPropuesta(tope), FORMATO_LOCAL));
    setAhora(reloj());
    setEditando(true);
  }

  const fecha = hora ? new Date(hora) : null;
  const fechaValida = !!fecha && !Number.isNaN(fecha.getTime());
  const errorDeHora = !fechaValida
    ? "Elige el día y la hora"
    : fecha.getTime() <= ahora
      ? "Elige una hora que todavía no haya pasado"
      : tope && fecha.getTime() > tope.getTime()
        ? `Elige una hora anterior al cierre de la ventana de 24 h (hasta ${cuando(tope)})`
        : null;
  const puedeProgramar = texto.trim().length > 0 && texto.length <= MAX_TEXTO && !errorDeHora;

  function enviar() {
    const t = reloj();
    setAhora(t);
    // Si mientras tanto la hora ya pasó, se actualiza «ahora» y el aviso aparece solo.
    if (!puedeProgramar || !fecha || fecha.getTime() <= t) return;
    programar.mutate({ body: texto.trim(), runAt: fecha.toISOString() }, { onSuccess: () => setEditando(false) });
  }

  if (isLoading) return null;

  if (editando) {
    const sinTiempo = !!tope && tope.getTime() <= ahora;
    return (
      <div className="flex flex-col gap-2 border-b border-border bg-surface px-4 py-2.5 max-sm:basis-full">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <CalendarClock className="size-4 text-brand" /> Siguiente mensaje
        </div>
        <Textarea
          aria-label="Mensaje para el cliente"
          placeholder="Escribe el mensaje que se enviará al cliente…"
          value={texto}
          maxLength={MAX_TEXTO}
          rows={2}
          autoFocus
          onChange={(e) => {
            setTexto(e.target.value);
            setAhora(reloj());
          }}
          className="min-h-14 resize-y"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="datetime-local"
            aria-label="Fecha y hora de envío"
            value={hora}
            min={format(ahora, FORMATO_LOCAL)}
            max={maximo}
            onChange={(e) => {
              setHora(e.target.value);
              setAhora(reloj());
            }}
            className="h-8 w-auto"
          />
          <Button size="sm" variant="primary" onClick={enviar} disabled={!puedeProgramar || sinTiempo} loading={programar.isPending}>
            Programar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditando(false)}>
            Cancelar
          </Button>
        </div>
        {tope ? (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Timer className="size-3.5" /> La ventana de 24 h cierra a las {format(new Date(ventana.expiresAt!), "HH:mm")}: el mensaje tiene que salir antes.
          </p>
        ) : null}
        {sinTiempo ? (
          <p role="alert" className="text-xs font-medium text-danger">
            La ventana de 24 h está por cerrar: ya no da tiempo de programar un texto.
          </p>
        ) : texto.trim() && errorDeHora ? (
          <p role="alert" className="text-xs font-medium text-danger">
            {errorDeHora}
          </p>
        ) : null}
      </div>
    );
  }

  if (programado) {
    const sale = new Date(programado.runAt);
    const enviando = programado.status === "SENDING";
    return (
      <div role="status" className="flex items-start gap-3 border-b border-border bg-surface px-4 py-2 text-[13px] max-sm:basis-full max-sm:flex-wrap max-sm:gap-y-1.5 max-sm:pr-8">
        <Send className="mt-0.5 size-4 shrink-0 text-brand" />
        <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-2rem)]">
          <div className="font-medium">
            {enviando ? "Enviando el mensaje…" : "Mensaje programado"}
            <span className="ml-2 font-normal text-muted">{enviando ? "" : cuando(sale)}</span>
          </div>
          <p className="line-clamp-2 whitespace-pre-wrap break-words text-muted">{programado.body}</p>
        </div>
        {enviando ? null : (
          <div className="flex shrink-0 gap-1.5 max-sm:ml-auto">
            <Button size="sm" variant="secondary" onClick={() => abrir(programado.body, sale)}>
              Cambiar
            </Button>
            <Button size="sm" variant="ghost" aria-label="Cancelar el mensaje programado" onClick={() => cancelar.mutate()} loading={cancelar.isPending}>
              Cancelar
            </Button>
          </div>
        )}
      </div>
    );
  }

  // Una «siguiente acción» de antes (o la que sugiere la IA al entregar un chat) sigue a la vista hasta que se cierre.
  if (tarea) {
    const vence = new Date(tarea.dueAt);
    return (
      <div className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2 text-[13px] max-sm:basis-full max-sm:flex-wrap max-sm:gap-y-1.5 max-sm:pr-8">
        <CalendarClock className="size-4 shrink-0 text-brand" />
        <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-2rem)]">
          <span className="font-medium">{tarea.title}</span>
          <span className="ml-2 text-muted">{cuando(vence)}</span>
          {tarea.suggestedByAi && tarea.reason ? (
            <span className="ml-2 inline-flex items-center gap-1 text-muted">
              <Sparkles className="size-3 text-brand" /> {tarea.reason}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 max-sm:ml-auto">
          {cerrada ? null : (
            <Button size="sm" variant="secondary" onClick={() => abrir()}>
              Escribir el mensaje
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => complete.mutate({ id: tarea.id })}>
            <Check /> Hecha
          </Button>
        </div>
      </div>
    );
  }

  if (cerrada) {
    return (
      <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-2 text-[13px] text-muted max-sm:hidden">
        <Timer className="size-4 shrink-0" />
        <span>La ventana de 24 h cerró: ya no se puede programar un texto libre. Para escribirle otra vez, envía una plantilla.</span>
      </div>
    );
  }

  return (
    <button
      onClick={() => abrir()}
      aria-label="Programa el siguiente mensaje"
      className={cn("flex w-full items-center gap-2 border-b border-warning/30 bg-warning/10 py-2 pr-8 pl-4 text-left text-[13px] text-warning transition hover:bg-warning/15 max-sm:ml-auto max-sm:w-auto max-sm:border-b-0 max-sm:bg-transparent max-sm:py-1.5 max-sm:pl-2")}
    >
      <CalendarClock className="size-4 shrink-0" />
      <span className="font-medium max-sm:hidden">Programa el siguiente mensaje</span>
      <span aria-hidden className="font-medium sm:hidden">Programar mensaje</span>
      <span className="text-warning/80 max-sm:hidden">· Se enviará solo al cliente a la hora que elijas.</span>
    </button>
  );
}
