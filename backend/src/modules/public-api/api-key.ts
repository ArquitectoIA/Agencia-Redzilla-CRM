import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Permisos por recurso que una llave puede llevar. Se amplía con cada recurso nuevo de /v1. */
export const API_KEY_SCOPES = ['people:read', 'people:write', 'tags:read', 'opportunities:read', 'conversations:read'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** Una cuenta puede tener como máximo esta cantidad de llaves activas. */
export const MAX_ACTIVE_KEYS = 25;

const KEY_FORMAT = /^rzk_([a-f0-9]{8})_([A-Za-z0-9_-]{43})$/;

/** SHA-256 del secreto. Es un secreto aleatorio de 256 bits, por eso no hace falta un hash lento. */
export function hashApiKeySecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

/** Crea una llave nueva: rzk_<prefijo>_<secreto>. Solo `key` contiene el secreto; no se guarda. */
export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const prefix = randomBytes(4).toString('hex');
  const secret = randomBytes(32).toString('base64url');
  return { key: `rzk_${prefix}_${secret}`, prefix, hash: hashApiKeySecret(secret) };
}

/** Separa prefijo y secreto, o devuelve null si el texto no tiene el formato exacto. */
export function parseApiKey(raw: string): { prefix: string; secret: string } | null {
  const match = KEY_FORMAT.exec(raw);
  return match ? { prefix: match[1], secret: match[2] } : null;
}

/** Compara el secreto con el hash guardado en tiempo constante. */
export function verifyApiKeySecret(secret: string, storedHash: string): boolean {
  const given = Buffer.from(hashApiKeySecret(secret), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return given.length === stored.length && timingSafeEqual(given, stored);
}
