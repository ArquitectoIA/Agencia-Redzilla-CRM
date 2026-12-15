import { createHmac, timingSafeEqual } from 'node:crypto';

export type BoldSignatureFailure = 'missing_secret' | 'missing_header' | 'malformed_header' | 'mismatch';
export type BoldSignatureResult = { ok: true } | { ok: false; reason: BoldSignatureFailure };

export interface BoldSignatureInput {
  /** Cuerpo exacto que llegó, sin volver a armar. */
  rawBody: Buffer;
  /** Cabecera `x-bold-signature`. */
  header: string | undefined;
  secret: string;
  /** Llaves de pruebas de Bold: ahí la firma se hace con secreto vacío. Nunca vale en producción. */
  sandbox: boolean;
  nodeEnv: string;
}

const HEADER_FORMAT = /^[0-9a-f]{64}$/i;

/**
 * Verifica la firma del aviso de Bold (regla 9): HMAC-SHA256, en hexadecimal, del cuerpo en base64, con la llave secreta.
 * Falla cerrado: sin secreto (salvo el modo de pruebas fuera de producción), sin cabecera o con firma distinta, se rechaza.
 */
export function verifyBoldSignature({ rawBody, header, secret, sandbox, nodeEnv }: BoldSignatureInput): BoldSignatureResult {
  const key = secret.trim();
  const usaSecretoVacio = sandbox && nodeEnv !== 'production' && !key;
  if (!key && !usaSecretoVacio) return { ok: false, reason: 'missing_secret' };
  if (header === undefined) return { ok: false, reason: 'missing_header' };
  if (!HEADER_FORMAT.test(header)) return { ok: false, reason: 'malformed_header' };

  const received = Buffer.from(header, 'hex');
  const expected = createHmac('sha256', key).update(rawBody.toString('base64')).digest();
  return timingSafeEqual(received, expected) ? { ok: true } : { ok: false, reason: 'mismatch' };
}
