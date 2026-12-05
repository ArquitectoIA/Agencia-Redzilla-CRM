import { bogotaDate, dayWindow, nextDate, nextOpen, type HolidayCalendar } from './legal-hours.js';
import { broadcastDailyAllowance } from './quota.js';

/**
 * Días con horario abierto que tomará una difusión (spec difusiones D19, D25).
 * Supone el cupo de difusiones completo cada día permitido; domingos, festivos y un día de inicio ya cerrado no cuentan.
 * Si los festivos cargados se acaban antes, devuelve los días hasta donde alcanza el calendario.
 */
export function days(input: { recipients: number; limit: number; startAt: Date; holidays: HolidayCalendar }): number {
  // Al menos uno por día: con un cupo mínimo la cuenta avanza en vez de no terminar.
  const perDay = Math.max(1, broadcastDailyAllowance(input.limit) || 0);
  const firstDate = bogotaDate(input.startAt);
  const firstOpen = nextOpen(input.startAt, input.holidays);
  let remaining = input.recipients;
  let count = 0;
  for (let date = firstDate; remaining > 0 && date <= input.holidays.coveredThrough; date = nextDate(date)) {
    // El día de inicio solo envía si todavía le queda horario.
    const sends = date === firstDate ? firstOpen !== null && bogotaDate(firstOpen) === firstDate : dayWindow(date, input.holidays) !== null;
    if (!sends) continue;
    count++;
    remaining -= perDay;
  }
  return Math.max(1, count);
}
