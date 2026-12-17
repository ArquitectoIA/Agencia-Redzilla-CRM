/**
 * A8 · Lo que se exige de la identidad que entrega Google antes de dejar entrar a alguien.
 * El token llega directo desde Google, por una conexión segura, en respuesta al código que este servidor le cambió con su
 * secreto: por eso basta revisar sus datos (quién lo emite, para quién es, que no venció, que es de ESTA petición y que
 * el correo está verificado). No se vuelve a verificar la firma (OpenID Connect Core, 3.1.3.7).
 */
export interface GoogleIdentity {
  /** Identificador estable de la persona en Google. El correo puede cambiar; este número no. */
  subject: string;
  /** Correo en minúsculas y sin espacios. */
  email: string;
  name: string;
}

export type GoogleClaimsError = 'invalido' | 'correo-sin-verificar';

export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

interface Expected {
  clientId: string;
  nonce: string;
  now?: number;
  issuers?: string[];
}

/** Lee la parte del medio de un JWT sin confiar en ella: la confianza la dan las comprobaciones de `readGoogleClaims`. */
export function decodeJwtPayload(jwt: unknown): Record<string, unknown> | null {
  if (typeof jwt !== 'string') return null;
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function readGoogleClaims(payload: Record<string, unknown> | null, expected: Expected): { ok: true; identity: GoogleIdentity } | { ok: false; error: GoogleClaimsError } {
  if (!payload) return { ok: false, error: 'invalido' };
  const now = (expected.now ?? Date.now()) / 1000;
  const issuers = expected.issuers ?? GOOGLE_ISSUERS;
  const audience = payload.aud;
  const paraNosotros = Array.isArray(audience) ? audience.includes(expected.clientId) : audience === expected.clientId;
  if (typeof payload.iss !== 'string' || !issuers.includes(payload.iss)) return { ok: false, error: 'invalido' };
  if (!paraNosotros) return { ok: false, error: 'invalido' };
  if (typeof payload.exp !== 'number' || payload.exp <= now) return { ok: false, error: 'invalido' };
  // El nonce viaja en la cookie de quien empezó; si no coincide, la identidad es de otra petición (repetida o ajena).
  if (typeof payload.nonce !== 'string' || payload.nonce !== expected.nonce) return { ok: false, error: 'invalido' };
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 255) return { ok: false, error: 'invalido' };
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) return { ok: false, error: 'invalido' };
  // Google a veces manda el booleano como texto.
  const verificado = payload.email_verified === true || payload.email_verified === 'true';
  if (!verificado) return { ok: false, error: 'correo-sin-verificar' };
  const email = payload.email.trim().toLowerCase();
  const nombre = typeof payload.name === 'string' ? payload.name.trim() : '';
  return { ok: true, identity: { subject: payload.sub, email, name: (nombre || email.split('@')[0]!).slice(0, 80) } };
}
