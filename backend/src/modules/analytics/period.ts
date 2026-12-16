import { startOfDayInZone } from '../ai/ai-gateway.service.js';

const DAY = 86_400_000;

/** Los tres periodos del tablero de Informes. */
export const PERIODOS = ['today', '7d', '30d'] as const;
export type InformePeriodo = (typeof PERIODOS)[number];

export interface RangoDePeriodo {
  period: InformePeriodo;
  /** Cuántos días de tope diario de la IA incluida caben en el periodo («hoy» = 1). */
  days: number;
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
}

/**
 * Rango de un periodo y el rango con el que se compara.
 * - «Hoy» cuenta desde la medianoche de la zona horaria de la cuenta (no «las últimas 24 horas») y se compara con
 *   ayer hasta la misma hora, para que la variación no castigue al día que aún no termina.
 * - 7 y 30 días son ventanas móviles hacia atrás desde ahora, comparadas con la ventana anterior del mismo tamaño.
 */
export function rangoDelPeriodo(period: InformePeriodo, timezone: string, now = new Date()): RangoDePeriodo {
  if (period === 'today') {
    const from = startOfDayInZone(timezone, now);
    return { period, days: 1, from, to: now, prevFrom: new Date(from.getTime() - DAY), prevTo: new Date(now.getTime() - DAY) };
  }
  const days = period === '7d' ? 7 : 30;
  const from = new Date(now.getTime() - days * DAY);
  return { period, days, from, to: now, prevFrom: new Date(from.getTime() - days * DAY), prevTo: from };
}
