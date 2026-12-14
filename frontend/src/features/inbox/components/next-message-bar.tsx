"use client";

import { useState } from "react";
import { CalendarClock, Check, Send, Sparkles, Timer } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { useNextAction, useTaskMutations } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { useAccionesSiguienteMensaje, useSiguienteMensaje } from "../hooks/use-inbox";
import type { ChannelType, ConversationDetail } from "../types";
import { ProgramarDialogo } from "./programar-dialogo";
import { aunNoTeEscribio, useVentanaCerrada } from "./window-countdown";

const cuando = (d: Date) => format(d, "EEE d MMM, HH:mm", { locale: es });

/**
 * Franja de «Programar» arriba de cada chat: lo que sale solo hacia el cliente y a qué hora. Muestra el texto programado (con
 * Cambiar y Cancelar), la siguiente acción pendiente o el botón para programar. Todo se programa desde el mismo diálogo:
 * texto, plantilla o flujo.
 */
export function NextMessageBar({
  conversationId,
  channelType,
  nombre,
  window: ventana,
  abierto: abiertoFuera,
  onAbiertoChange,
}: {
  conversationId: string;
  channelType: ChannelType;
  nombre: string | null;
  window: ConversationDetail["window"];
  /** Si se pasa, la ventana se abre desde fuera (en el celular, «Programar» vive en el menú ⋮ del chat). */
  abierto?: boolean;
  onAbiertoChange?: (v: boolean) => void;
}) {
  const { data: programado, isLoading } = useSiguienteMensaje(conversationId);
  const { data: tarea } = useNextAction(conversationId);
  const { complete } = useTaskMutations();
  const { cancelar } = useAccionesSiguienteMensaje(conversationId);
  const cerrada = useVentanaCerrada(ventana);
  const [abiertoPropio, setAbiertoPropio] = useState(false);
  const abierto = abiertoFuera ?? abiertoPropio;
  const setAbierto = onAbiertoChange ?? setAbiertoPropio;
  const [inicial, setInicial] = useState<{ texto: string; hora: Date } | null>(null);

  const abrir = (texto?: string, hora?: Date) => {
    setInicial(texto ? { texto, hora: hora ?? new Date(Date.now() + 3_600_000) } : null);
    setAbierto(true);
  };

  const dialogo = <ProgramarDialogo conversationId={conversationId} channelType={channelType} nombre={nombre} window={ventana} open={abierto} onOpenChange={setAbierto} inicial={inicial} />;

  if (isLoading) return null;

  if (programado) {
    const sale = new Date(programado.runAt);
    const enviando = programado.status === "SENDING";
    return (
      <>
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
        {dialogo}
      </>
    );
  }

  // Una «siguiente acción» de antes (o la que sugiere la IA al entregar un chat) sigue a la vista hasta que se cierre.
  if (tarea) {
    const vence = new Date(tarea.dueAt);
    return (
      <>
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
            <Button size="sm" variant="secondary" onClick={() => abrir()}>
              Programar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => complete.mutate({ id: tarea.id })}>
              <Check /> Hecha
            </Button>
          </div>
        </div>
        {dialogo}
      </>
    );
  }

  return (
    <>
      <button
        onClick={() => abrir()}
        aria-label="Programar"
        className={cn("flex w-full items-center gap-2 border-b border-warning/30 bg-warning/10 py-2 pr-8 pl-4 text-left text-[13px] text-warning transition hover:bg-warning/15 max-sm:hidden")}
      >
        <CalendarClock className="size-4 shrink-0" />
        <span className="font-medium">Programar</span>
        <span className="text-warning/80 max-sm:hidden">
          {aunNoTeEscribio(ventana) ? (
            "· Aún no te ha escrito: programa una plantilla o un flujo."
          ) : cerrada ? (
            <>
              <Timer className="mr-1 inline size-3.5 align-text-bottom" />· La ventana de 24 h cerró: programa una plantilla o un flujo.
            </>
          ) : (
            "· Un texto, una plantilla o un flujo que se envía solo a la hora que elijas."
          )}
        </span>
      </button>
      {dialogo}
    </>
  );
}
