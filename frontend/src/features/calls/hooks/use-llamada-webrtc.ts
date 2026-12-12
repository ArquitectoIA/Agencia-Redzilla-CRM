"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { callsService } from "../api/calls.service";

export type EstadoDeAudio = "sonando" | "conectando" | "en-curso" | "error-microfono" | "error" | "terminada";

const ESPERA_ICE_MS = 4_000;
const ESPERA_AUDIO_MS = 12_000;

/** Espera a que el navegador junte sus rutas de red (ICE): Meta necesita la respuesta ya completa, no por goteo. */
function esperarRutas(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const fin = () => {
      clearTimeout(t);
      pc.removeEventListener("icegatheringstatechange", alCambiar);
      resolve();
    };
    const alCambiar = () => {
      if (pc.iceGatheringState === "complete") fin();
    };
    const t = setTimeout(fin, ESPERA_ICE_MS);
    pc.addEventListener("icegatheringstatechange", alCambiar);
  });
}

function esperarAudio(pc: RTCPeerConnection): Promise<boolean> {
  if (pc.connectionState === "connected") return Promise.resolve(true);
  return new Promise((resolve) => {
    const fin = (ok: boolean) => {
      clearTimeout(t);
      pc.removeEventListener("connectionstatechange", alCambiar);
      resolve(ok);
    };
    const alCambiar = () => {
      if (pc.connectionState === "connected") fin(true);
      if (pc.connectionState === "failed" || pc.connectionState === "closed") fin(false);
    };
    const t = setTimeout(() => fin(false), ESPERA_AUDIO_MS);
    pc.addEventListener("connectionstatechange", alCambiar);
  });
}

function mensajeDeError(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return "No se pudo conectar el audio de la llamada.";
}

/**
 * El audio de una llamada entre este navegador y WhatsApp (WebRTC directo, sin servidor de audio de por medio).
 * Contestar: micrófono → oferta de Meta → respuesta → `responder` → esperar a que el audio conecte → `audio-conectado`.
 * Si no hay micrófono, la llamada sigue sonando para poder reintentar o rechazar.
 */
export function useLlamadaWebRtc(callId: string, audio: { current: HTMLAudioElement | null }) {
  const [estado, setEstado] = useState<EstadoDeAudio>("sonando");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [silenciada, setSilenciada] = useState(false);
  const [enCursoDesde, setEnCursoDesde] = useState<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const ocupado = useRef(false);

  const soltar = useCallback(() => {
    micRef.current?.getTracks().forEach((t) => t.stop());
    micRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
  }, []);

  useEffect(() => soltar, [soltar]);

  const contestar = useCallback(async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setMensaje(null);
    setEstado("conectando");
    try {
      let mic: MediaStream;
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        setEstado("error-microfono");
        setMensaje("No pudimos usar tu micrófono. Dale permiso en el navegador y vuelve a intentar; la llamada sigue sonando.");
        return;
      }
      micRef.current = mic;
      const { sdp: oferta } = await callsService.oferta(callId);
      const pc = new RTCPeerConnection();
      pcRef.current = pc;
      mic.getTracks().forEach((t) => pc.addTrack(t, mic));
      pc.ontrack = (ev) => {
        if (audio.current) {
          audio.current.srcObject = ev.streams[0] ?? new MediaStream([ev.track]);
          void audio.current.play().catch(() => undefined);
        }
      };
      await pc.setRemoteDescription({ type: "offer", sdp: oferta });
      await pc.setLocalDescription(await pc.createAnswer());
      await esperarRutas(pc);
      const respuesta = pc.localDescription?.sdp;
      if (!respuesta) throw new Error("sin respuesta de audio");
      await callsService.responder(callId, respuesta);
      if (!(await esperarAudio(pc))) {
        await callsService.colgar(callId).catch(() => undefined);
        soltar();
        setEstado("error");
        setMensaje("El audio no llegó a conectarse. La llamada se cortó; puedes devolverla desde WhatsApp.");
        return;
      }
      await callsService.audioConectado(callId, respuesta);
      setEnCursoDesde(Date.now());
      setEstado("en-curso");
    } catch (e) {
      soltar();
      setEstado("error");
      setMensaje(mensajeDeError(e));
    } finally {
      ocupado.current = false;
    }
  }, [audio, callId, soltar]);

  const silenciar = useCallback(() => {
    const mic = micRef.current;
    if (!mic) return;
    const ahora = !silenciada;
    mic.getAudioTracks().forEach((t) => (t.enabled = !ahora));
    setSilenciada(ahora);
  }, [silenciada]);

  const colgar = useCallback(async () => {
    try {
      await callsService.colgar(callId);
    } catch {
      /* Si el servidor ya la dio por terminada, igual se suelta el audio. */
    }
    soltar();
    setEstado("terminada");
  }, [callId, soltar]);

  const rechazar = useCallback(async () => {
    await callsService.rechazar(callId);
  }, [callId]);

  return { estado, mensaje, silenciada, enCursoDesde, contestar, silenciar, colgar, rechazar };
}
