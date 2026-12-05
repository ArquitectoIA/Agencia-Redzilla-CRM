/** Si faltan menos de esto para estar al día, se considera al día (así correrlo dos veces seguidas no vuelve a mover nada). */
export const TOLERANCIA_DEMO_MS = 60_000;

/** Cuánto hace del último mensaje recibido más reciente justo después de sembrar (el seed lo deja a 3 minutos). */
export const FRESCURA_DEMO_MS = 3 * 60_000;

/**
 * Cuántos milisegundos hay que mover hacia adelante las horas de los mensajes recibidos de la demo para que el más reciente
 * vuelva a tener la edad de recién sembrado. 0 si no hay datos o si ya están al día (nunca mueve hacia atrás).
 */
export function desplazamientoDeDemo(masReciente: Date | null, ahora: Date): number {
  if (!masReciente) return 0;
  const mover = ahora.getTime() - masReciente.getTime() - FRESCURA_DEMO_MS;
  return mover > TOLERANCIA_DEMO_MS ? mover : 0;
}
