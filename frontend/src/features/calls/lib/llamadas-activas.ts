import type { AvisoDeCambioDeLlamada, AvisoDeLlamadaEntrante, LlamadaActiva } from "../types";

/** Las llamadas que suenan o están en curso, por id. Sin imports con alias: se prueba suelto. */
export type Llamadas = Record<string, LlamadaActiva>;

/** Llega un aviso de llamada. Si el mismo aviso llega dos veces (un reintento del servidor), no se duplica. */
export function alLlegarLlamada(actuales: Llamadas, aviso: AvisoDeLlamadaEntrante): Llamadas {
  if (actuales[aviso.callId]) return actuales;
  return { ...actuales, [aviso.callId]: { callId: aviso.callId, conversationId: aviso.conversationId, personId: aviso.personId, nombre: aviso.nombre, desde: aviso.desde, mia: false } };
}

/**
 * La llamada cambió. Si la tomó otra persona, o terminó de cualquier forma, deja de sonar aquí. Si la tomé yo, queda marcada como mía.
 * Un cambio de una llamada que esta pestaña no conoce se ignora.
 */
export function alCambiarLlamada(actuales: Llamadas, cambio: AvisoDeCambioDeLlamada, miId: string | undefined): Llamadas {
  const llamada = actuales[cambio.callId];
  if (!llamada) return actuales;
  if (cambio.estado === "ANSWERING" || cambio.estado === "ACCEPTED") {
    if (!miId || cambio.answeredById !== miId) return quitar(actuales, cambio.callId);
    return llamada.mia ? actuales : { ...actuales, [cambio.callId]: { ...llamada, mia: true } };
  }
  if (cambio.estado === "RINGING") return actuales;
  return quitar(actuales, cambio.callId);
}

export function quitar(actuales: Llamadas, callId: string): Llamadas {
  if (!actuales[callId]) return actuales;
  const resto = { ...actuales };
  delete resto[callId];
  return resto;
}

/** «mm:ss» (o «h:mm:ss» pasada la hora). */
export function reloj(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const dos = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}` : `${dos(Math.floor(s / 60))}:${dos(s % 60)}`;
}
