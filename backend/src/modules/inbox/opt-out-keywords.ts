/**
 * Palabras con las que un contacto pide no recibir más difusiones (spec difusiones D11, D12, D41).
 * Solo cuentan cuando son el mensaje completo: una palabra de baja dentro de una frase no es una baja.
 */

/** Valen siempre. */
const ALWAYS = new Set(['baja', 'stop']);
/** Solo valen si la persona recibió una difusión en los últimos 7 días: fuera de ese contexto son palabras corrientes. */
const AFTER_BROADCAST = new Set(['parar', 'cancelar', 'no mas']);
/** Ninguna palabra de baja, con sus signos, llega a este largo (sin contar espacios de relleno): un mensaje mayor no es una baja. */
const MAX_LENGTH = 64;

/** Sin mayúsculas, tildes, espacios repetidos ni signos al principio o al final. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/\s+/g, ' ');
}

export function match(text: string | null | undefined, context: { receivedBroadcastWithin7Days: boolean }): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (trimmed.length > MAX_LENGTH) return false;
  const word = normalize(trimmed);
  return ALWAYS.has(word) || (context.receivedBroadcastWithin7Days && AFTER_BROADCAST.has(word));
}
