"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

interface Reconocimiento {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

const crear = (): Reconocimiento | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocimiento; webkitSpeechRecognition?: new () => Reconocimiento };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
};

const sinSuscripcion = () => () => {};
/** ¿Este navegador ofrece reconocimiento de voz? En el servidor, no. */
const hayDictado = () => typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

/**
 * Dictado por voz con el reconocimiento del propio navegador (no se sube audio a Redzy ni cuesta IA).
 * `alTexto` recibe lo dictado hasta ahora. Si el navegador no lo ofrece, `disponible` es falso y la persona
 * puede usar el micrófono de su teclado.
 */
export function useDictado(alTexto: (texto: string) => void) {
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Reconocimiento | null>(null);
  const disponible = useSyncExternalStore(sinSuscripcion, hayDictado, () => false);
  const alTextoRef = useRef(alTexto);
  useEffect(() => {
    alTextoRef.current = alTexto;
  });
  useEffect(() => () => rec.current?.stop(), []);

  const parar = useCallback(() => rec.current?.stop(), []);

  const empezar = useCallback(() => {
    const r = crear();
    if (!r) return;
    setError(null);
    r.lang = "es-CO";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      let dicho = "";
      for (let i = 0; i < e.results.length; i++) dicho += e.results[i][0].transcript;
      alTextoRef.current(dicho.trim());
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? "Permite el micrófono para dictar." : "No pude escucharte. Intenta de nuevo.");
    r.onend = () => setEscuchando(false);
    rec.current = r;
    setEscuchando(true);
    r.start();
  }, []);

  return { disponible, escuchando, error, empezar, parar };
}
