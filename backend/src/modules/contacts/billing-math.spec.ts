import { describe, expect, it } from 'vitest';
import { addMonths, advanceDue, billingStatus, daysBetween, todayBogota } from './billing-math.js';

const plan = { amount: 100_000, everyMonths: 1, dueDay: 15, nextDue: '2026-12-15', active: true };

describe('billing-math', () => {
  it('hoy es el día de Colombia, no el de UTC', () => {
    expect(todayBogota(new Date('2026-12-15T03:00:00Z'))).toBe('2026-12-14'); // 22:00 en Bogotá
    expect(todayBogota(new Date('2026-12-15T05:00:00Z'))).toBe('2026-12-15');
  });

  it('suma meses respetando el día del corte, también en meses cortos y años bisiestos', () => {
    expect(addMonths('2026-01-31', 1, 31)).toBe('2026-02-28');
    expect(addMonths('2026-02-28', 1, 31)).toBe('2026-03-31'); // no se queda en el 28
    expect(addMonths('2028-01-31', 1, 31)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', 3, 15)).toBe('2027-02-15');
    expect(addMonths('2026-12-15', 12, 15)).toBe('2027-12-15');
  });

  it('cuenta los días hasta el corte', () => {
    expect(daysBetween('2026-12-10', '2026-12-15')).toBe(5);
    expect(daysBetween('2026-12-10', '2026-12-10')).toBe(0);
    expect(daysBetween('2026-12-10', '2026-12-01')).toBe(-9);
  });

  it('al día: falta más de 5 días y no se debe nada', () => {
    expect(billingStatus(plan, '2026-12-01')).toMatchObject({ state: 'PAID_UP', pending: 0, overdueCycles: 0, daysToDue: 14 });
  });

  it('por vencer: faltan 5 días o menos', () => {
    expect(billingStatus(plan, '2026-12-10')).toMatchObject({ state: 'DUE_SOON', pending: 0, daysToDue: 5 });
  });

  it('vence hoy: ya se debe un periodo', () => {
    expect(billingStatus(plan, '2026-12-15')).toMatchObject({ state: 'DUE_TODAY', overdueCycles: 1, pending: 100_000 });
  });

  it('vencido: cada periodo sin pagar suma al saldo', () => {
    expect(billingStatus(plan, '2026-12-20')).toMatchObject({ state: 'OVERDUE', overdueCycles: 1, pending: 100_000 });
    expect(billingStatus({ ...plan, nextDue: '2026-10-15' }, '2026-12-20')).toMatchObject({ state: 'OVERDUE', overdueCycles: 3, pending: 300_000 });
  });

  it('un cobro pausado no debe nada', () => {
    expect(billingStatus({ ...plan, active: false, nextDue: '2026-01-15' }, '2026-12-20')).toMatchObject({ state: 'PAID_UP', pending: 0, overdueCycles: 0 });
  });

  it('un cobro olvidado por años no da una cuenta infinita', () => {
    expect(billingStatus({ ...plan, nextDue: '2000-01-15' }, '2026-12-20').overdueCycles).toBe(60);
  });

  it('al pagar se corre el corte uno o varios periodos', () => {
    expect(advanceDue('2026-12-15', 1, 1, 15)).toBe('2027-01-15');
    expect(advanceDue('2026-12-15', 3, 1, 15)).toBe('2027-03-15');
    expect(advanceDue('2026-12-15', 2, 3, 15)).toBe('2027-06-15');
  });
});
