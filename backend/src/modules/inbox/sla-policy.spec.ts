import { describe, expect, it } from 'vitest';
import { resolutionDueAt } from './sla-policy.js';

/** P2-3: además del plazo para responder (primera y siguientes respuestas), una cuenta puede fijar un plazo para resolver. */
const ABIERTA = new Date('2026-12-01T10:00:00.000Z');

describe('Plazo de resolución', () => {
  it('es la hora en que se abrió el chat más las horas de la política', () => {
    expect(resolutionDueAt(ABIERTA, 24, 'OPEN')?.toISOString()).toBe('2026-12-02T10:00:00.000Z');
    expect(resolutionDueAt(ABIERTA, 48, 'BOT')?.toISOString()).toBe('2026-12-03T10:00:00.000Z');
  });

  it('sin política configurada no hay plazo', () => {
    expect(resolutionDueAt(ABIERTA, null, 'OPEN')).toBeNull();
    expect(resolutionDueAt(ABIERTA, undefined, 'OPEN')).toBeNull();
  });

  it('un chat resuelto ya no tiene plazo pendiente', () => {
    expect(resolutionDueAt(ABIERTA, 24, 'RESOLVED')).toBeNull();
  });
});
