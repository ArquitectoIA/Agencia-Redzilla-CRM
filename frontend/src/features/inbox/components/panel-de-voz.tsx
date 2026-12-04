"use client";

import { useRef, useState } from "react";
import { Loader2, Mic, Pause, Play, SendHorizontal, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { useEnviarArchivo } from "../hooks/use-inbox";
import type { Grabadora } from "../hooks/use-grabadora";
import { MAX_GRABACION_MS, tiempoLegible } from "../lib/grabacion";

/**
 * Lo que se ve en lugar de la caja de texto mientras se graba una nota de voz: contador y botón de terminar; al terminar,
 * un reproductor para escucharla y los botones de enviar o descartar. El servidor la convierte a nota de voz de WhatsApp.
 */
export function PanelDeVoz({ conversationId, grabadora, onEnviada }: { conversationId: string; grabadora: Grabadora; onEnviada: () => void }) {
  const { estado, ms, archivo, vista, pausada, pausar, reanudar, detener, descartar } = grabadora;
  const enviar = useEnviarArchivo(conversationId);
  const [progreso, setProgreso] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const control = useRef<AbortController | null>(null);
  // El mismo identificador en cada reintento de esta grabación: el servidor no la manda dos veces.
  const idDeEnvio = useRef<string | null>(null);

  async function enviarNota(listo: File | null = archivo) {
    if (!listo || enviando) return;
    idDeEnvio.current ??= crypto.randomUUID();
    const abortar = new AbortController();
    control.current = abortar;
    setEnviando(true);
    setProgreso(0);
    try {
      await enviar.mutateAsync({ file: listo, clientId: idDeEnvio.current, notaDeVoz: true, signal: abortar.signal, onProgress: setProgreso });
      idDeEnvio.current = null;
      descartar();
      onEnviada();
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      if (e instanceof ApiError && e.code === "WINDOW_CLOSED") toast.error("La ventana de 24 h cerró", { description: "Envía una plantilla aprobada para retomar la conversación." });
      else toast.error((e as Error).message);
    } finally {
      control.current = null;
      setEnviando(false);
    }
  }

  /** Termina de grabar y la manda de una vez, sin pasar por escucharla. */
  async function terminarYEnviar() {
    const f = await detener();
    if (f) await enviarNota(f);
  }

  function quitar() {
    // Si se está subiendo, se corta la subida: el mensaje no llega a crearse.
    control.current?.abort();
    idDeEnvio.current = null;
    descartar();
  }

  if (estado === "pidiendo") {
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl border border-border bg-surface-2/60 px-3 py-3 text-[13px] text-muted">
        <Loader2 className="size-4 animate-spin" /> Esperando el permiso del micrófono…
      </div>
    );
  }

  if (estado === "grabando") {
    return (
      <div data-testid="grabando-voz" className="flex items-center gap-3 rounded-xl border border-danger/40 bg-danger/5 px-3 py-2">
        <Button size="icon-sm" variant="ghost" onClick={quitar} aria-label="Descartar la grabación">
          <Trash2 />
        </Button>
        <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", pausada ? "bg-muted" : "animate-pulse bg-danger")} />
        <p className="flex-1 text-[13.5px] font-medium tabular-nums" role="timer" aria-label="Tiempo grabado">
          {tiempoLegible(ms)} <span className="text-[11.5px] font-normal text-muted">{pausada ? "en pausa" : `de ${tiempoLegible(MAX_GRABACION_MS)}`}</span>
        </p>
        <Button size="icon-sm" variant="ghost" onClick={pausada ? reanudar : pausar} aria-label={pausada ? "Seguir grabando" : "Pausar la grabación"}>
          {pausada ? <Play /> : <Pause />}
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => void detener()} aria-label="Terminar la grabación">
          <Square />
        </Button>
        <Button size="icon-sm" variant="primary" onClick={() => void terminarYEnviar()} disabled={enviando} aria-label="Enviar ahora">
          {enviando ? <Loader2 className="animate-spin" /> : <SendHorizontal />}
        </Button>
      </div>
    );
  }

  return (
    <div data-testid="voz-lista" className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/60 px-3 py-2">
      <Button size="icon-sm" variant="ghost" onClick={quitar} aria-label={enviando ? "Cancelar el envío" : "Descartar la grabación"}>
        <Trash2 />
      </Button>
      <Mic className="size-4 shrink-0 text-brand" aria-hidden />
      <div className="min-w-0 flex-1">
        {vista ? <audio src={vista} controls preload="metadata" aria-label="Escuchar la grabación" className="h-9 w-full" /> : null}
        {enviando ? (
          <div role="progressbar" aria-label="Avance del envío" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progreso * 100)} className="mt-1 h-1.5 overflow-hidden rounded-full bg-border">
            <div className="h-full bg-brand transition-[width]" style={{ width: `${Math.round(progreso * 100)}%` }} />
          </div>
        ) : (
          <p className="text-[11.5px] text-muted">Dura {tiempoLegible(ms)} · se envía como nota de voz</p>
        )}
      </div>
      <Button size="icon-sm" variant="primary" onClick={() => void enviarNota()} disabled={enviando} aria-label="Enviar la nota de voz">
        <SendHorizontal />
      </Button>
    </div>
  );
}
