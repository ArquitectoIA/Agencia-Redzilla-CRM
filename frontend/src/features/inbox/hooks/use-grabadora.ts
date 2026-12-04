"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { archivoDeGrabacion, elegirFormatoDeGrabacion, MAX_GRABACION_MS, MIN_GRABACION_MS, motivoSinMicrofono } from "../lib/grabacion";

export type EstadoGrabadora = "inactiva" | "pidiendo" | "grabando" | "lista";

export interface Grabadora {
  estado: EstadoGrabadora;
  /** Milisegundos grabados hasta ahora (mientras graba) o en total (cuando está lista). */
  ms: number;
  /** La grabación terminada, lista para escuchar y enviar. */
  archivo: File | null;
  /** Enlace temporal para escucharla antes de enviar. */
  vista: string | null;
  /** Último aviso (sin permiso, grabación muy corta…); se limpia al volver a empezar. */
  aviso: string | null;
  empezar: () => Promise<void>;
  /** Termina la grabación y la deja lista. */
  detener: () => void;
  /** Tira la grabación (o la cancela si todavía graba). */
  descartar: () => void;
}

/** Graba con el micrófono del navegador. Libera el micrófono siempre: al terminar, al descartar y al salir de la pantalla. */
export function useGrabadora(): Grabadora {
  const [estado, setEstado] = useState<EstadoGrabadora>("inactiva");
  const [ms, setMs] = useState(0);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const grabador = useRef<MediaRecorder | null>(null);
  const flujo = useRef<MediaStream | null>(null);
  const partes = useRef<Blob[]>([]);
  const inicio = useRef(0);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);
  // Si se descarta mientras graba, lo que el navegador entregue al parar se tira.
  const tirar = useRef(false);

  const liberar = useCallback(() => {
    if (reloj.current) clearInterval(reloj.current);
    reloj.current = null;
    flujo.current?.getTracks().forEach((t) => t.stop());
    flujo.current = null;
  }, []);

  useEffect(
    () => () => {
      tirar.current = true;
      if (grabador.current && grabador.current.state !== "inactive") grabador.current.stop();
      liberar();
    },
    [liberar],
  );
  // El enlace temporal se libera al cambiarlo o al salir.
  useEffect(() => (vista ? () => URL.revokeObjectURL(vista) : undefined), [vista]);

  const empezar = useCallback(async () => {
    if (estado !== "inactiva") return;
    setAviso(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setAviso("Este navegador no puede grabar audio. Usa uno actualizado y entra por una dirección segura (https).");
      return;
    }
    setEstado("pidiendo");
    let micro: MediaStream;
    try {
      micro = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setEstado("inactiva");
      setAviso(motivoSinMicrofono(e));
      return;
    }
    flujo.current = micro;
    partes.current = [];
    tirar.current = false;
    const formato = elegirFormatoDeGrabacion((t) => MediaRecorder.isTypeSupported(t));
    let rec: MediaRecorder;
    try {
      rec = formato ? new MediaRecorder(micro, { mimeType: formato }) : new MediaRecorder(micro);
    } catch (e) {
      liberar();
      setEstado("inactiva");
      setAviso(motivoSinMicrofono(e));
      return;
    }
    grabador.current = rec;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) partes.current.push(e.data);
    };
    rec.onstop = () => {
      const duracion = Date.now() - inicio.current;
      liberar();
      grabador.current = null;
      if (tirar.current) return;
      if (duracion < MIN_GRABACION_MS || partes.current.length === 0) {
        setEstado("inactiva");
        setMs(0);
        setAviso("La grabación fue muy corta. Mantén el micrófono un poco más.");
        return;
      }
      const f = archivoDeGrabacion(partes.current, rec.mimeType || formato || "");
      setArchivo(f);
      setVista(URL.createObjectURL(f));
      setMs(duracion);
      setEstado("lista");
    };
    rec.onerror = () => {
      tirar.current = true;
      liberar();
      setEstado("inactiva");
      setAviso("Se interrumpió la grabación. Inténtalo de nuevo.");
    };
    inicio.current = Date.now();
    setMs(0);
    rec.start(250);
    setEstado("grabando");
    reloj.current = setInterval(() => {
      const transcurrido = Date.now() - inicio.current;
      setMs(Math.min(transcurrido, MAX_GRABACION_MS));
      if (transcurrido >= MAX_GRABACION_MS && rec.state !== "inactive") rec.stop();
    }, 200);
  }, [estado, liberar]);

  const detener = useCallback(() => {
    if (grabador.current && grabador.current.state !== "inactive") grabador.current.stop();
  }, []);

  const descartar = useCallback(() => {
    tirar.current = true;
    if (grabador.current && grabador.current.state !== "inactive") grabador.current.stop();
    liberar();
    // El enlace temporal se libera solo al quedar en nulo (ver el efecto de arriba).
    setVista(null);
    setArchivo(null);
    setMs(0);
    setAviso(null);
    setEstado("inactiva");
  }, [liberar]);

  return { estado, ms, archivo, vista, aviso, empezar, detener, descartar };
}
