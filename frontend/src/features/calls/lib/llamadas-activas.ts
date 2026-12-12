import type { AvisoDeCambioDeLlamada, AvisoDeLlamadaEntrante, LlamadaActiva } from "../types";

/** Las llamadas que suenan o están en curso, por id. Sin imports con alias: se prueba suelto. */
export type Llamadas = Record<string, LlamadaActiva>;

/** Una llamada de WhatsApp suena como mucho 75 s en el servidor: pasado esto, un aviso (o una tarjeta) ya es de una llamada muerta. */
export const VIDA_MAXIMA_MS = 90_000;

/** Cuánto lleva sonando una llamada, según la hora que trae el aviso. Sin hora válida, se cuenta desde ahora. */
export function edadDeLlamada(desde: string, ahora: number): number {
  const t = Date.parse(desde);
  return Number.isFinite(t) ? Math.max(0, ahora - t) : 0;
}

/**
 * Llega un aviso de llamada. Si el mismo aviso llega dos veces (un reintento del servidor) no se duplica, y uno ya viejo
 * (de una llamada que terminó mientras no había conexión) no resucita la tarjeta.
 */
export function alLlegarLlamada(actuales: Llamadas, aviso: AvisoDeLlamadaEntrante, ahora: number = Date.now()): Llamadas {
  if (actuales[aviso.callId]) return actuales;
  if (edadDeLlamada(aviso.desde, ahora) > VIDA_MAXIMA_MS) return actuales;
  return { ...actuales, [aviso.callId]: { callId: aviso.callId, conversationId: aviso.conversationId, personId: aviso.personId, nombre: aviso.nombre, desde: aviso.desde, mia: false } };
}

/** Esta pestaña empezó a contestar: solo así la llamada tomada por mí se queda aquí (en otra pestaña mía, se quita). */
export function marcarMia(actuales: Llamadas, callId: string): Llamadas {
  const llamada = actuales[callId];
  if (!llamada || llamada.mia) return actuales;
  return { ...actuales, [callId]: { ...llamada, mia: true } };
}

/**
 * La llamada cambió. Si la tomó otra persona, o terminó de cualquier forma, deja de sonar aquí. Si la tomé yo desde ESTA pestaña
 * se queda; si la tomé desde otra pestaña mía, aquí se quita. Un cambio de una llamada que esta pestaña no conoce se ignora.
 */
export function alCambiarLlamada(actuales: Llamadas, cambio: AvisoDeCambioDeLlamada, miId: string | undefined): Llamadas {
  const llamada = actuales[cambio.callId];
  if (!llamada) return actuales;
  if (cambio.estado === "ANSWERING" || cambio.estado === "ACCEPTED") {
    return miId && cambio.answeredById === miId && llamada.mia ? actuales : quitar(actuales, cambio.callId);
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
