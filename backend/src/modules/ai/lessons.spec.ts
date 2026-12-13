import { describe, expect, it } from 'vitest';
import { MAX_ACTIVE, MAX_CHARS, MIN_FOR_IMPROVEMENT, capLessons, improvement, lessonKey } from './lessons.js';

describe('lessonKey', () => {
  it('trata igual lecciones que solo cambian en mayúsculas, signos o espacios', () => {
    expect(lessonKey('  Tutea al cliente. ')).toBe(lessonKey('tutea   al cliente'));
    expect(lessonKey('¡Nunca prometas descuentos!')).toBe(lessonKey('nunca prometas descuentos'));
  });
  it('distingue lecciones distintas', () => {
    expect(lessonKey('tutea al cliente')).not.toBe(lessonKey('trata de usted al cliente'));
  });
});

describe('capLessons (tope de cantidad y de tamaño)', () => {
  const l = (n: number, len = 10) => ({ text: 'x'.repeat(len) + n });
  it('deja pasar las más recientes hasta el tope de cantidad', () => {
    const rows = Array.from({ length: MAX_ACTIVE + 5 }, (_, i) => l(i));
    expect(capLessons(rows)).toHaveLength(MAX_ACTIVE);
    expect(capLessons(rows)[0]).toBe(rows[0]!.text); // la primera es la más reciente
  });
  it('corta al pasar el tope de caracteres', () => {
    const rows = [l(1, 900), l(2, 900), l(3, 900)];
    const out = capLessons(rows);
    expect(out.join('').length).toBeLessThanOrEqual(MAX_CHARS);
    expect(out).toHaveLength(2);
  });
  it('el tope de caracteres es exactamente MAX_CHARS: 2000 entra, 2001 no', () => {
    expect(MAX_CHARS).toBe(2000);
    // cada texto mide su largo más un dígito: 1000 + 1000 = 2000 entra; 1001 + 1000 = 2001 no
    expect(capLessons([l(1, 999), l(2, 999)])).toHaveLength(2);
    expect(capLessons([l(1, 1000), l(2, 999)])).toHaveLength(1);
  });
  it('sin lecciones no devuelve nada', () => {
    expect(capLessons([])).toEqual([]);
  });
});

describe('improvement (acierto antes y después de la primera lección activa)', () => {
  const activated = new Date('2026-12-10T00:00:00Z');
  const hit = (d: string) => ({ status: 'SENT_AS_IS' as const, similarity: 1, resolvedAt: new Date(d) });
  const miss = (d: string) => ({ status: 'UNUSED' as const, similarity: 0, resolvedAt: new Date(d) });
  const many = (n: number, f: (d: string) => { status: "SENT_AS_IS" | "UNUSED"; similarity: number; resolvedAt: Date }, d: string) => Array.from({ length: n }, () => f(d));

  it('sin ninguna lección activada todavía no hay comparación', () => {
    expect(improvement(many(30, hit, '2026-12-01T00:00:00Z'), null)).toEqual({ before: null, after: null, needed: MIN_FOR_IMPROVEMENT, activatedAt: null });
  });
  it('compara el acierto de antes y de después', () => {
    const rows = [...many(10, hit, '2026-12-01T00:00:00Z'), ...many(10, miss, '2026-12-02T00:00:00Z'), ...many(18, hit, '2026-12-11T00:00:00Z'), ...many(2, miss, '2026-12-12T00:00:00Z')];
    const r = improvement(rows, activated);
    expect(r.before).toEqual({ resolved: 20, hits: 10, accuracy: 0.5 });
    expect(r.after).toEqual({ resolved: 20, hits: 18, accuracy: 0.9 });
  });
  it('si a un lado le faltan resueltas, ese lado dice «sin datos»', () => {
    const rows = [...many(25, hit, '2026-12-01T00:00:00Z'), ...many(3, hit, '2026-12-11T00:00:00Z')];
    const r = improvement(rows, activated);
    expect(r.before?.resolved).toBe(25);
    expect(r.after).toBeNull();
  });
  it('hacen falta exactamente 20 resueltas por lado: con 15 y 15 no hay comparación', () => {
    expect(MIN_FOR_IMPROVEMENT).toBe(20);
    const rows = [...many(15, hit, '2026-12-01T00:00:00Z'), ...many(15, hit, '2026-12-11T00:00:00Z')];
    const r = improvement(rows, activated);
    expect(r.before).toBeNull();
    expect(r.after).toBeNull();
  });
  it('el acierto de después mira las 50 más recientes', () => {
    const rows = [...many(60, miss, '2026-12-11T00:00:00Z').map((r, i) => ({ ...r, resolvedAt: new Date(Date.UTC(2026, 11, 11, 0, 0, i)) })), ...many(20, hit, '2026-12-01T00:00:00Z')];
    expect(improvement(rows, activated).after?.resolved).toBe(50);
  });
  it('antes también cuentan solo las 50 más recientes', () => {
    // llegan de la más nueva a la más vieja: 10 aciertos recientes y 50 fallos viejos
    const rows = [...Array.from({ length: 10 }, () => hit('2026-12-09T00:00:00Z')), ...Array.from({ length: 50 }, () => miss('2026-12-01T00:00:00Z'))];
    expect(improvement(rows, activated).before).toEqual({ resolved: 50, hits: 10, accuracy: 0.2 });
  });
  it('las pendientes no cuentan', () => {
    const rows = [...many(25, hit, '2026-12-01T00:00:00Z'), { status: 'PENDING' as const, similarity: null, resolvedAt: null }];
    expect(improvement(rows, activated).before?.resolved).toBe(25);
  });
});
