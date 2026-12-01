import { createHmac, timingSafeEqual } from 'node:crypto';

export type SignatureFailure =
  'missing_secret' | 'missing_header' | 'malformed_header' | 'mismatch';

export type SignatureResult =
  { ok: true; unsigned?: true } | { ok: false; reason: SignatureFailure };

export interface SignatureInput {
  rawBody: Buffer;
  header: string | undefined;
  secret: string;
  nodeEnv: string;
}

const HEADER_FORMAT = /^sha256=([0-9a-f]{64})$/i;

/**
 * Verifica la firma `X-Hub-Signature-256` que Meta pone a cada webhook (regla 9 de la constitución).
 * Falla cerrado: sin secreto en producción, sin cabecera, con formato raro o con firma distinta → rechazo.
 * Única excepción: fuera de producción y sin secreto se acepta, avisando que no se verificó (A5).
 */
export function verifyMetaSignature({
  rawBody,
  header,
  secret,
  nodeEnv,
}: SignatureInput): SignatureResult {
  if (!secret) {
    return nodeEnv === 'production'
      ? { ok: false, reason: 'missing_secret' }
      : { ok: true, unsigned: true };
  }
  if (header === undefined) return { ok: false, reason: 'missing_header' };
  const match = HEADER_FORMAT.exec(header);
  if (!match) return { ok: false, reason: 'malformed_header' };

  const received = Buffer.from(match[1]!, 'hex');
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  return timingSafeEqual(received, expected)
    ? { ok: true }
    : { ok: false, reason: 'mismatch' };
}
