import { createHash } from 'node:crypto';

/** Formato de la cabecera `Idempotency-Key`: 8 a 64 caracteres entre letras, números, `-`, `_`, `.` y `:`. */
export const IDEMPOTENCY_KEY_FORMAT = /^[A-Za-z0-9_.:-]{8,64}$/;

/** Cuánto se recuerda una llave de idempotencia. Pasado ese tiempo se puede reutilizar. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** Una petición «en curso» más vieja que esto se considera abandonada (el proceso pudo caerse a mitad). */
export const STALE_IN_PROGRESS_MS = 2 * 60 * 1000;

/** JSON con las claves ordenadas, para que el orden en que llegan no cambie la huella. */
function canonical(value: unknown): string {
  if (value === undefined) return 'undefined'; // distinto de null
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const object = value as Record<string, unknown>;
  const entries = Object.keys(object)
    .filter((key) => object[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`);
  return `{${entries.join(',')}}`;
}

/**
 * Huella de una petición: método, ruta (como patrón) y cuerpo con las claves ordenadas, con SHA-256.
 * Dos peticiones con la misma huella se consideran la misma; una llave de idempotencia con otra huella es un choque.
 */
export function requestFingerprint(method: string, route: string, body: unknown): string {
  return createHash('sha256').update(`${method.toUpperCase()} ${JSON.stringify(route)}\n${canonical(body)}`).digest('hex');
}
