/**
 * Lecciones de la cuenta (plan ia-aprende-de-verdad): funciones puras, sin base de datos ni reloj.
 * Una lección es una regla corta y general que una persona aprobó y que la IA de atención usa al responder.
 */
import { HIT_WINDOW, isHit, type SuggestionRow } from './suggestion-metrics.js';

/** Lecciones activas que entran al contexto de la IA como máximo. */
export const MAX_ACTIVE = 20;
/** Tamaño total, en caracteres, de las lecciones que entran al contexto. */
export const MAX_CHARS = 2000;
/** Largo máximo de una sola lección. */
export const MAX_LESSON_LENGTH = 300;
/** Resueltas mínimas de cada lado para comparar el acierto de antes y de después. */
export const MIN_FOR_IMPROVEMENT = 20;

/** Clave para no repetir lecciones: sin mayúsculas, signos ni espacios de más. */
export function lessonKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** De las lecciones activas (la más reciente primero) deja las que caben en el tope de cantidad y de tamaño. */
export function capLessons(lessons: { text: string }[]): string[] {
  const out: string[] = [];
  let chars = 0;
  for (const l of lessons) {
    if (out.length >= MAX_ACTIVE || chars + l.text.length > MAX_CHARS) break;
    out.push(l.text);
    chars += l.text.length;
  }
  return out;
}

export interface Rate {
  resolved: number;
  hits: number;
  accuracy: number;
}
export interface Improvement {
  before: Rate | null;
  after: Rate | null;
  needed: number;
  activatedAt: Date | null;
}

type Dated = SuggestionRow & { resolvedAt: Date | null };

function rate(rows: Dated[]): Rate | null {
  const resolved = rows.length;
  if (resolved < MIN_FOR_IMPROVEMENT) return null;
  const hits = rows.filter(isHit).length;
  return { resolved, hits, accuracy: hits / resolved };
}

/**
 * Acierto antes y después de la primera lección activa. `rows` viene de la más nueva a la más vieja;
 * cada lado usa las últimas `HIT_WINDOW` resueltas. Un lado con pocas resueltas queda en `null`.
 */
export function improvement(rows: Dated[], activatedAt: Date | null): Improvement {
  const base = { needed: MIN_FOR_IMPROVEMENT, activatedAt };
  if (!activatedAt) return { before: null, after: null, ...base };
  const resolved = rows.filter((r) => r.status !== 'PENDING' && r.resolvedAt);
  const after = resolved.filter((r) => r.resolvedAt! >= activatedAt).slice(0, HIT_WINDOW);
  const before = resolved.filter((r) => r.resolvedAt! < activatedAt).slice(0, HIT_WINDOW);
  return { before: rate(before), after: rate(after), ...base };
}
