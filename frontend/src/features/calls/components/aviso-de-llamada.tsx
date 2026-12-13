"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { useLlamadasStore } from "../store/llamadas.store";
import { useLlamadaWebRtc } from "../hooks/use-llamada-webrtc";
import { VIDA_MAXIMA_MS, edadDeLlamada, reloj } from "../lib/llamadas-activas";
import type { LlamadaActiva } from "../types";

function Duracion({ desde }: { desde: number }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span data-testid="llamada-duracion" className="tabular-nums">{reloj((ahora - desde) / 1000)}</span>;
}

/** Una llamada que suena o está en curso: contestar o rechazar; ya contestada, silenciar y colgar. */
function TarjetaDeLlamada({ llamada }: { llamada: LlamadaActiva }) {
  const router = useRouter();
  const audio = useRef<HTMLAudioElement | null>(null);
  const quita = useLlamadasStore((s) => s.quita);
  const contesta = useLlamadasStore((s) => s.contesta);
  const { estado, mensaje, silenciada, enCursoDesde, contestar, silenciar, colgar, rechazar } = useLlamadaWebRtc(llamada.callId, audio);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState(false);

  // Terminó (la colgué yo o el servidor ya la cerró): la tarjeta se va.
  useEffect(() => {
    if (estado === "terminada") quita(llamada.callId);
  }, [estado, llamada.callId, quita]);

  // Una llamada que suena no dura más que esto: si se perdió el aviso de que terminó (se cayó la conexión), la tarjeta se va sola.
  useEffect(() => {
    if (estado !== "sonando") return;
    const t = setTimeout(() => quita(llamada.callId), Math.max(1_000, VIDA_MAXIMA_MS - edadDeLlamada(llamada.desde, Date.now())));
    return () => clearTimeout(t);
  }, [estado, llamada.callId, llamada.desde, quita]);

  const sonando = estado === "sonando" || estado === "error-microfono";
  const hayError = sonando && !!mensaje;

  function alContestar() {
    contesta(llamada.callId);
    void contestar();
  }

  async function alRechazar() {
    setOcupada(true);
    setAviso(null);
    try {
      await rechazar();
      quita(llamada.callId);
    } catch (e) {
      // 409: ya terminó o la tomó otra persona; no hay nada que rechazar.
      if (e instanceof ApiError && e.status === 409) {
        quita(llamada.callId);
        return;
      }
      setAviso(e instanceof ApiError ? e.message : "No se pudo rechazar la llamada.");
      setOcupada(false);
    }
  }

  return (
    <div role="alertdialog" aria-label={`Llamada de ${llamada.nombre}`} className="pointer-events-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-4 shadow-lg">
      <audio ref={audio} autoPlay />
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-700">
          <Phone className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="overflow-hidden text-ellipsis whitespace-nowrap text-[14px] font-semibold">{llamada.nombre}</p>
          <p className="text-[12.5px] text-muted" data-testid="llamada-estado">
            {estado === "en-curso" && enCursoDesde ? (
              <>
                En llamada · <Duracion desde={enCursoDesde} />
              </>
            ) : estado === "conectando" ? (
              "Conectando el audio…"
            ) : (
              "Llamada de WhatsApp entrante"
            )}
          </p>
        </div>
      </div>
      {mensaje || aviso ? (
        <p role="alert" className="mt-2 text-[12.5px] text-danger">
          {mensaje ?? aviso}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        {sonando ? (
          <>
            <Button variant="danger" className="flex-1" onClick={alRechazar} disabled={ocupada}>
              <PhoneOff /> Rechazar
            </Button>
            <Button variant="primary" className="flex-1" onClick={alContestar} disabled={ocupada}>
              <Phone /> {hayError ? "Reintentar" : "Contestar"}
            </Button>
          </>
        ) : null}
        {estado === "conectando" ? (
          <Button variant="secondary" className="flex-1" disabled loading>
            Conectando…
          </Button>
        ) : null}
        {estado === "en-curso" ? (
          <>
            <Button variant="secondary" className="flex-1" onClick={silenciar} aria-pressed={silenciada}>
              {silenciada ? <MicOff /> : <Mic />} {silenciada ? "Activar micrófono" : "Silenciar"}
            </Button>
            <Button variant="danger" className="flex-1" onClick={() => void colgar()}>
              <PhoneOff /> Colgar
            </Button>
          </>
        ) : null}
        {estado === "error" ? (
          <Button variant="secondary" className="flex-1" onClick={() => quita(llamada.callId)}>
            Cerrar
          </Button>
        ) : null}
      </div>
      <Button variant="link" size="sm" className="mt-2 h-auto text-[12.5px]" onClick={() => router.push(`/bandeja/${llamada.conversationId}`)}>
        Abrir el chat
      </Button>
    </div>
  );
}

/** Las llamadas de WhatsApp que suenan o siguen en curso, desde cualquier pantalla. */
export function AvisoDeLlamada() {
  const llamadas = useLlamadasStore((s) => s.llamadas);
  const lista = Object.values(llamadas);
  if (lista.length === 0) return null;
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[70] flex flex-col gap-3">
      {lista.map((l) => (
        <TarjetaDeLlamada key={l.callId} llamada={l} />
      ))}
    </div>
  );
}
