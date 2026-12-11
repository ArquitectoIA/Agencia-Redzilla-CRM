/**
 * Cuentas de los cobros recurrentes (suscripciones y mensualidades). Todo trabaja con fechas «AAAA-MM-DD», sin horas:
 * un corte es un día del calendario, no un instante.
 */

export type BillingState = 'PAID_UP' | 'DUE_SOON' | 'DUE_TODAY' | 'OVERDUE';

/** Aviso con anticipación: un cobro está «por vencer» cuando faltan este número de días o menos. */
export const DUE_SOON_DAYS = 5;
/** Tope de periodos que se cuentan juntos (evita cuentas absurdas si un cobro quedó olvidado años). */
export const MAX_CYCLES = 60;

const pad = (n: number) => String(n).padStart(2, '0');
const parts = (ymd: string) => ymd.split('-').map(Number) as [number, number, number];
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Hoy en Colombia (UTC-5, sin horario de verano), como «AAAA-MM-DD». */
export function todayBogota(now = new Date()): string {
  return new Date(now.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}

/** Suma meses respetando el día del corte; en un mes más corto cae en su último día (31 de enero + 1 mes = 28 o 29 de febrero). */
export function addMonths(ymd: string, months: number, dueDay: number): string {
  const [y, m] = parts(ymd);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(dueDay, daysInMonth(ny, nm)))}`;
}

/** Cuántos días faltan para `ymd` desde `today` (negativo si ya pasó). */
export function daysBetween(today: string, ymd: string): number {
  const [y1, m1, d1] = parts(today);
  const [y2, m2, d2] = parts(ymd);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export interface BillingPlanInput {
  amount: number;
  everyMonths: number;
  dueDay: number;
  nextDue: string;
  active: boolean;
}

export interface BillingStatus {
  state: BillingState;
  /** Días para el corte (negativo si ya pasó) */
  daysToDue: number;
  /** Periodos vencidos sin pagar (incluye el de hoy) */
  overdueCycles: number;
  /** Lo que se debe hoy: periodos vencidos por el valor del cobro */
  pending: number;
}

/** El estado de un cobro hoy: al día, por vencer, vence hoy o vencido, y cuánto se debe. Un cobro pausado no debe nada. */
export function billingStatus(plan: BillingPlanInput, today: string): BillingStatus {
  const daysToDue = daysBetween(today, plan.nextDue);
  if (!plan.active) return { state: 'PAID_UP', daysToDue, overdueCycles: 0, pending: 0 };
  let overdueCycles = 0;
  let due = plan.nextDue;
  while (daysBetween(today, due) <= 0 && overdueCycles < MAX_CYCLES) {
    overdueCycles += 1;
    due = addMonths(due, plan.everyMonths, plan.dueDay);
  }
  const state: BillingState = daysToDue < 0 ? 'OVERDUE' : daysToDue === 0 ? 'DUE_TODAY' : daysToDue <= DUE_SOON_DAYS ? 'DUE_SOON' : 'PAID_UP';
  return { state, daysToDue, overdueCycles, pending: Math.round(overdueCycles * plan.amount * 100) / 100 };
}

/** La nueva fecha de corte después de pagar `cycles` periodos. */
export function advanceDue(nextDue: string, cycles: number, everyMonths: number, dueDay: number): string {
  return addMonths(nextDue, cycles * everyMonths, dueDay);
}
