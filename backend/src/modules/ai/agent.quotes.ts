/**
 * La ficha solo muestra frases que dijo el cliente (U2). El «[Contexto del CRM]» viaja pegado a su primer mensaje, así que
 * cualquier IA puede citarlo o repetirlo: aquí se quita, y cada cita se comprueba contra lo que la persona escribió.
 */
export const CRM_CONTEXT_OPEN = '[Contexto del CRM]';
export const CRM_CONTEXT_CLOSE = '[Fin del contexto]';

/** Quita el texto interno, entero o recortado (un resumen o una cita suelen traer solo el comienzo). */
export function withoutCrmContext(text: string): string {
  if (!text.includes(CRM_CONTEXT_OPEN)) return text;
  return text
    .replace(/\[Contexto del CRM\][\s\S]*?\[Fin del contexto\]\s*/g, '')
    .replace(/ ?Último mensaje: «\[Contexto del CRM\][^»]*»\.?/g, '')
    .replace(/\[Contexto del CRM\][^»]*/g, '')
    .replace(/«\s*»/g, '')
    .trim();
}

/** Sin tildes, mayúsculas, comillas, puntuación de los bordes ni saltos de línea: así se compara lo que se citó. */
function comparable(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[«»"“”‘’']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

/** Lo que dijo el cliente, uniendo los mensajes seguidos igual que se los ve la IA. */
export function clientTurns(history: { type: string; direction: string; body?: string | null }[]): string[] {
  const turns: string[] = [];
  let open = false;
  for (const m of history) {
    if (m.type === 'NOTE' || !m.body) continue;
    if (m.direction !== 'INBOUND') open = false;
    else if (open) turns[turns.length - 1] += `\n${m.body}`;
    else {
      turns.push(m.body);
      open = true;
    }
  }
  return turns;
}

/** La cita si el cliente de verdad la dijo (palabras completas); si no, vacía. */
export function realQuote(quote: string, said: string[]): string {
  const wanted = comparable(withoutCrmContext(quote));
  if (!wanted) return '';
  const found = said.map(comparable).some((text) => {
    for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
      if (!isWordChar(text[at - 1]) && !isWordChar(text[at + wanted.length])) return true;
    }
    return false;
  });
  return found ? withoutCrmContext(quote).replace(/^[«"“\s]+|[»"”\s]+$/g, '') : '';
}

export interface QualificationEntry {
  key: string;
  answer: string;
  quote: string;
  source?: string;
}

/**
 * Une la precalificación nueva con la que ya tenía la ficha. Una cita vacía no pisa la buena anterior de la misma
 * respuesta; si la respuesta cambió, la cita vieja no se arrastra (contradiría el dato).
 */
export function mergeQualification(previous: QualificationEntry[], incoming: QualificationEntry[], said: string[]): QualificationEntry[] {
  const merged = previous.map((p) => ({ ...p, quote: withoutCrmContext(p.quote ?? '') }));
  for (const q of incoming) {
    const idx = merged.findIndex((p) => p.key === q.key);
    const answer = withoutCrmContext(q.answer);
    if (!answer) continue;
    const before = merged[idx];
    const quote = realQuote(q.quote, said) || (before && comparable(before.answer) === comparable(answer) ? before.quote : '');
    const entry = { key: q.key, answer, quote, source: 'ai' };
    if (idx >= 0) merged[idx] = entry;
    else merged.push(entry);
  }
  return merged;
}
