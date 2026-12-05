/**
 * Salud de una tanda (spec difusiones D27, D51): si falla más del 10 %, la difusión se pausa.
 * Los rechazos 131049 (Meta decide no entregar a esa persona) no son fallos y salen del total.
 */

/** Minutos que se esperan los resultados antes de decidir con lo que haya. */
export const BATCH_WAIT_MINUTES = 15;

export type BatchVerdict = 'WAIT' | 'OK' | 'PAUSE';

export function verdict(input: { size: number; failed: number; rejected131049: number; unresolved: number; minutesSinceSent: number }): BatchVerdict {
  if (input.unresolved > 0 && input.minutesSinceSent < BATCH_WAIT_MINUTES) return 'WAIT';
  const counted = input.size - input.rejected131049;
  if (counted <= 0) return 'OK';
  // failed / counted > 10 %, con enteros para no depender de decimales.
  return input.failed * 10 > counted ? 'PAUSE' : 'OK';
}
