/**
 * Medida del acierto de la IA (plan ia-entrenamiento, T002): funciones puras, sin base de datos ni reloj.
 * «Acierto» = la persona envió lo propuesto tal cual, o con un cambio pequeño.
 */

/** Por debajo de este parecido, lo enviado se considera otra cosa y la propuesta queda «no usada». */
export const SIMILARITY_EDITED_MIN = 0.3;
/** Una propuesta editada cuenta como acierto con este parecido o más. */
export const SIMILARITY_HIT_MIN = 0.8;
/** Cuántas de las últimas propuestas resueltas entran en el cálculo. */
export const HIT_WINDOW = 50;
/** Mínimo de propuestas resueltas para recomendar pasar a modo activo. */
export const MIN_RESOLVED = 30;
/** Acierto mínimo para recomendar pasar a modo activo. */
export const HIT_TARGET = 0.9;

export type SuggestionStatus = 'PENDING' | 'SENT_AS_IS' | 'EDITED' | 'UNUSED' | 'SUPERSEDED';
export interface SuggestionRow {
  status: SuggestionStatus;
  similarity: number | null;
}

/** Quita espacios de los bordes y junta los repetidos; no cambia mayúsculas. */
export function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function bigrams(text: string): Map<string, number> {
  const grams = new Map<string, number>();
  const chars = [...text];
  // Un texto de un solo carácter es su propio «par».
  const parts = chars.length < 2 ? [text] : chars.slice(0, -1).map((c, i) => c + chars[i + 1]);
  for (const g of parts) grams.set(g, (grams.get(g) ?? 0) + 1);
  return grams;
}

/** Coeficiente de Dice sobre pares de caracteres, sin distinguir mayúsculas ni espacios de más. 0 si alguno está vacío. */
export function similarity(a: string, b: string): number {
  const x = normalize(a).toLowerCase();
  const y = normalize(b).toLowerCase();
  if (!x || !y) return 0;
  const gx = bigrams(x);
  const gy = bigrams(y);
  let shared = 0;
  for (const [g, n] of gx) shared += Math.min(n, gy.get(g) ?? 0);
  const total = [...gx.values()].reduce((s, n) => s + n, 0) + [...gy.values()].reduce((s, n) => s + n, 0);
  return (2 * shared) / total;
}

/** Qué hizo la persona con la propuesta, según lo que envió. */
export function classify(proposed: string, sent: string): { status: 'SENT_AS_IS' | 'EDITED' | 'UNUSED'; similarity: number } {
  if (normalize(proposed) === normalize(sent)) return { status: 'SENT_AS_IS', similarity: 1 };
  const s = similarity(proposed, sent);
  return { status: s >= SIMILARITY_EDITED_MIN ? 'EDITED' : 'UNUSED', similarity: s };
}

export function isHit(row: SuggestionRow): boolean {
  if (row.status === 'SENT_AS_IS') return true;
  return row.status === 'EDITED' && row.similarity !== null && row.similarity >= SIMILARITY_HIT_MIN;
}

/** Resumen sobre las filas más recientes (el que llama las pasa de la más nueva a la más vieja). Las pendientes no cuentan. */
export function summarize(rows: SuggestionRow[]): { resolved: number; hits: number; accuracy: number | null; ready: boolean } {
  const resolvedRows = rows.filter((r) => r.status !== 'PENDING').slice(0, HIT_WINDOW);
  const resolved = resolvedRows.length;
  const hits = resolvedRows.filter(isHit).length;
  const accuracy = resolved ? hits / resolved : null;
  return { resolved, hits, accuracy, ready: resolved >= MIN_RESOLVED && accuracy !== null && accuracy >= HIT_TARGET };
}
