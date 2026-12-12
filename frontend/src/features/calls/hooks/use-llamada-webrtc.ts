"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api/client";
import { callsService } from "../api/calls.service";

/**
 * - sonando: todavía no se contestó (o falló un paso antes de tomarla y se puede reintentar; ver `mensaje`).
 * - error-microfono: no hubo micrófono; la llamada sigue sonando.
 * - error: ya se había tomado y se cortó (el audio no conectó o se cayó).
 */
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

/** Espera a que el audio conecte. Si la tarjeta se cierra mientras tanto (`sigue()` da falso), deja de esperar. */
function esperarAudio(pc: RTCPeerConnection, sigue: () => boolean): Promise<boolean> {
  if (pc.connectionState === "connected") return Promise.resolve(true);
  return new Promise((resolve) => {
    const fin = (ok: boolean) => {
      clearTimeout(t);
      clearInterval(vigia);
      pc.removeEventListener("connectionstatechange", alCambiar);
      resolve(ok);
    };
    const alCambiar = () => {
      if (pc.connectionState === "connected") fin(true);
      if (pc.connectionState === "failed" || pc.connectionState === "closed") fin(false);
    };
    const t = setTimeout(() => fin(false), ESPERA_AUDIO_MS);
    const vigia = setInterval(() => {
      if (!sigue()) fin(false);
    }, 250);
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
 * Si algo falla ANTES de tomar la llamada, sigue sonando para reintentar o rechazar. Si falla DESPUÉS, se cuelga.
 * Si la tarjeta se cierra a mitad de camino, el micrófono y la conexión se sueltan igual.
 */
export function useLlamadaWebRtc(callId: string, audio: { current: HTMLAudioElement | null }) {
  const [estado, setEstado] = useState<EstadoDeAudio>("sonando");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [silenciada, setSilenciada] = useState(false);
  const [enCursoDesde, setEnCursoDesde] = useState<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const ocupado = useRef(false);
  const vivo = useRef(true);

  const soltar = useCallback(() => {
    micRef.current?.getTracks().forEach((t) => t.stop());
    micRef.current = null;
    if (pcRef.current) pcRef.current.onconnectionstatechange = null;
    pcRef.current?.close();
    pcRef.current = null;
  }, []);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      soltar();
    };
  }, [soltar]);

  const contestar = useCallback(async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setMensaje(null);
    setEstado("conectando");
    let respondido = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstado("error-microfono");
        setMensaje("Este navegador no deja usar el micrófono en esta conexión (hace falta una página segura, con https). La llamada sigue sonando.");
        return;
      }
      let mic: MediaStream;
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        setEstado("error-microfono");
        setMensaje("No pudimos usar tu micrófono. Dale permiso en el navegador y vuelve a intentar; la llamada sigue sonando.");
        return;
      }
      if (!vivo.current) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      micRef.current = mic;
      const { sdp: oferta } = await callsService.oferta(callId);
      if (!vivo.current) return soltar();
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
      if (!vivo.current) return soltar();
      const respuesta = pc.localDescription?.sdp;
      if (!respuesta) throw new Error("sin respuesta de audio");
      await callsService.responder(callId, respuesta);
      respondido = true;
      if (!vivo.current) return soltar();
      if (!(await esperarAudio(pc, () => vivo.current))) {
        if (!vivo.current) return soltar();
        throw new Error("El audio no llegó a conectarse.");
      }
      await callsService.audioConectado(callId, respuesta);
      if (!vivo.current) return soltar();
      // Si el audio se cae ya en plena llamada, se suelta el micrófono y se avisa (el servidor cierra la llamada por su lado).
      pc.onconnectionstatechange = () => {
        if (pc.connectionState !== "failed" || !vivo.current) return;
        void callsService.colgar(callId).catch(() => undefined);
        soltar();
        setEstado("error");
        setMensaje("Se cayó el audio de la llamada.");
        toast.error("Se cayó el audio de la llamada.");
      };
      setEnCursoDesde(Date.now());
      setEstado("en-curso");
    } catch (e) {
      soltar();
      if (!vivo.current) return;
      if (respondido) {
        // Ya estaba tomada a mi nombre: se corta para no dejarla colgando en silencio.
        await callsService.colgar(callId).catch(() => undefined);
        const motivo = e instanceof ApiError ? e.message : "El audio no llegó a conectarse. La llamada se cortó; puedes devolverla desde WhatsApp.";
        setEstado("error");
        setMensaje(motivo);
        // Al colgar, el servidor cierra la llamada y la tarjeta se va: el motivo queda también como aviso.
        toast.error(motivo);
      } else if (e instanceof ApiError && e.status === 409) {
        // Otra persona la tomó o ya terminó: no hay nada que reintentar.
        setEstado("terminada");
      } else {
        setEstado("sonando");
        setMensaje(`${mensajeDeError(e)} Puedes volver a intentarlo.`);
      }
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
    } catch (e) {
      // Solo si el servidor dice que ya no hay nada que colgar se da por terminada; con otro error la llamada sigue viva.
      if (!(e instanceof ApiError && e.status === 409)) {
        setMensaje("No se pudo colgar la llamada. Intenta de nuevo.");
        return;
      }
    }
    soltar();
    setEstado("terminada");
  }, [callId, soltar]);

  const rechazar = useCallback(async () => {
    await callsService.rechazar(callId);
  }, [callId]);

  return { estado, mensaje, silenciada, enCursoDesde, contestar, silenciar, colgar, rechazar };
}
