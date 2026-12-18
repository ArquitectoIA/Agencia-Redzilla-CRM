/**
 * A9 · Lo que se acepta de lo que Facebook cuenta de la persona. Facebook no dice si el correo está verificado:
 * por eso aquí solo se lee, y quien decide si sirve es el código que llega a ese buzón (nunca se une una cuenta por este correo).
 */
export interface FacebookProfile {
  /** Identificador estable de la persona en Facebook (solo dígitos). El correo puede cambiar; este número no. */
  subject: string;
  name: string;
  /** Correo en minúsculas, o `null` si Facebook no entregó ninguno. */
  email: string | null;
}

const ID_DE_FACEBOOK = /^\d{1,32}$/;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readFacebookProfile(body: unknown): FacebookProfile | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { id, name, email } = body as Record<string, unknown>;
  if (typeof id !== 'string' || !ID_DE_FACEBOOK.test(id)) return null;
  const correo = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const nombre = typeof name === 'string' ? name.trim() : '';
  const valido = correo.length <= 254 && CORREO.test(correo) ? correo : null;
  return { subject: id, name: (nombre || valido?.split('@')[0] || 'Mi negocio').slice(0, 80), email: valido };
}
