import { describe, expect, it } from 'vitest';
import { rangoDelPeriodo } from './period.js';

const DAY = 86_400_000;
// 13 dic 2026, 10:30 en Bogotá (UTC-5) = 15:30 UTC
const AHORA = new Date('2026-12-13T15:30:00.000Z');

describe('rangoDelPeriodo', () => {
  it('«hoy» empieza a la medianoche de la zona de la cuenta, no 24 horas atrás', () => {
    const r = rangoDelPeriodo('today', 'America/Bogota', AHORA);
    expect(r.from.toISOString()).toBe('2026-12-13T05:00:00.000Z');
    expect(r.to).toEqual(AHORA);
    expect(r.days).toBe(1);
  });

  it('«hoy» respeta otra zona: en Madrid ya es la tarde del mismo día', () => {
    const r = rangoDelPeriodo('today', 'Europe/Madrid', AHORA);
    expect(r.from.toISOString()).toBe('2026-12-12T23:00:00.000Z');
  });

  it('«hoy» se compara con ayer hasta la misma hora', () => {
    const r = rangoDelPeriodo('today', 'America/Bogota', AHORA);
    expect(r.prevFrom.toISOString()).toBe('2026-12-12T05:00:00.000Z');
    expect(r.prevTo.toISOString()).toBe('2026-12-12T15:30:00.000Z');
  });

  it('7 y 30 días son ventanas móviles con su ventana anterior pegada', () => {
    for (const [p, dias] of [['7d', 7], ['30d', 30]] as const) {
      const r = rangoDelPeriodo(p, 'America/Bogota', AHORA);
      expect(r.days).toBe(dias);
      expect(r.to.getTime() - r.from.getTime()).toBe(dias * DAY);
      expect(r.prevTo).toEqual(r.from);
      expect(r.from.getTime() - r.prevFrom.getTime()).toBe(dias * DAY);
    }
  });
});
