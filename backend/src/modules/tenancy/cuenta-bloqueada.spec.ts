import { describe, expect, it } from 'vitest';
import { cuentaAlDia, planVencido } from './cuenta-bloqueada.js';

const ahora = new Date('2026-12-16T15:00:00Z');

describe('cuenta bloqueada por fecha (A4)', () => {
  it('sin fecha nunca se bloquea', () => {
    expect(planVencido(null, ahora)).toBe(false);
    expect(planVencido(undefined, ahora)).toBe(false);
  });
  it('se bloquea el mismo día del vencimiento, sin días de gracia', () => {
    expect(planVencido(new Date('2026-12-16T15:00:00Z'), ahora)).toBe(true);
    expect(planVencido(new Date('2026-12-15T00:00:00Z'), ahora)).toBe(true);
  });
  it('con la fecha por llegar sigue al día; al pagar (fecha nueva) vuelve sola', () => {
    expect(planVencido(new Date('2026-12-16T15:00:01Z'), ahora)).toBe(false);
    expect(planVencido(new Date('2027-01-16T15:00:00Z'), ahora)).toBe(false);
  });
  it('el filtro de Prisma deja pasar sin fecha o con fecha futura', () => {
    expect(cuentaAlDia(ahora)).toEqual({ OR: [{ planVenceEl: null }, { planVenceEl: { gt: ahora } }] });
  });
});
