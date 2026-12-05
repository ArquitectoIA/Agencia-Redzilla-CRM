/**
 * Horario legal para mensajes comerciales en Colombia (spec difusiones D22, D24).
 * Lunes a viernes de 07:00 a 19:00, sábados de 08:00 a 15:00, domingos y festivos cerrado, en hora de Bogotá.
 * Funciones puras: los festivos llegan como dato.
 */

/** Festivos cargados y último día que cubren. Pasado ese día no se sabe si hay festivo: se trata como cerrado. */
export type HolidayCalendar = {
  /** Fechas `AAAA-MM-DD` en hora de Bogotá. */
  dates: ReadonlySet<string>;
  /** Último día (`AAAA-MM-DD`) hasta el que hay festivos cargados. */
  coveredThrough: string;
};

/** Bogotá va cinco horas detrás de UTC todo el año: no tiene horario de verano. */
const BOGOTA_OFFSET_MS = -5 * 3_600_000;
const DAY_MS = 24 * 3_600_000;
const HOUR_MS = 3_600_000;
/** Tope de días a recorrer buscando el siguiente día permitido. */
const MAX_DAYS_AHEAD = 366;

/** Reloj de Bogotá leído con los campos UTC de la fecha devuelta. */
const toBogota = (instant: Date) => new Date(instant.getTime() + BOGOTA_OFFSET_MS);
const dateKey = (bogota: Date) => bogota.toISOString().slice(0, 10);

/** Fecha del calendario de Bogotá (`AAAA-MM-DD`) de un instante. */
export function bogotaDate(instant: Date): string {
  return dateKey(toBogota(instant));
}

/** Día siguiente en el calendario. */
export function nextDate(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

/** Franja permitida de un día, en milisegundos desde la medianoche de Bogotá; `null` si ese día no se envía. */
export function dayWindow(date: string, calendar: HolidayCalendar): { open: number; close: number } | null {
  if (date > calendar.coveredThrough || calendar.dates.has(date)) return null;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (weekday === 0) return null;
  return weekday === 6 ? { open: 8 * HOUR_MS, close: 15 * HOUR_MS } : { open: 7 * HOUR_MS, close: 19 * HOUR_MS };
}

export function isOpen(instant: Date, calendar: HolidayCalendar): boolean {
  const bogota = toBogota(instant);
  const window = dayWindow(dateKey(bogota), calendar);
  const sinceMidnight = bogota.getTime() % DAY_MS;
  return window !== null && sinceMidnight >= window.open && sinceMidnight < window.close;
}

/**
 * Siguiente instante permitido: el mismo si ya está abierto.
 * `null` cuando no queda ningún día permitido dentro de los festivos cargados.
 */
export function nextOpen(instant: Date, calendar: HolidayCalendar): Date | null {
  if (isOpen(instant, calendar)) return new Date(instant.getTime());
  const bogota = toBogota(instant);
  const sinceMidnight = bogota.getTime() % DAY_MS;
  let date = dateKey(bogota);
  for (let i = 0; i <= MAX_DAYS_AHEAD && date <= calendar.coveredThrough; i++, date = nextDate(date)) {
    const window = dayWindow(date, calendar);
    // El primer día solo sirve si todavía no ha abierto; los siguientes, siempre que abran.
    if (window && (i > 0 || sinceMidnight < window.open)) return new Date(Date.parse(`${date}T00:00:00Z`) - BOGOTA_OFFSET_MS + window.open);
  }
  return null;
}
