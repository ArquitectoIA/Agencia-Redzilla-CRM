import { createHmac } from 'node:crypto';
import { verifyMetaSignature } from './meta-signature.js';

const secret = 'app-secret-de-prueba';
const rawBody = Buffer.from(
  JSON.stringify({ object: 'whatsapp_business_account', entry: [] }),
);
const sign = (body: Buffer, key = secret) =>
  `sha256=${createHmac('sha256', key).update(body).digest('hex')}`;

describe('verifyMetaSignature (A1-A5)', () => {
  it('A1: acepta una firma válida', () => {
    const result = verifyMetaSignature({
      rawBody,
      header: sign(rawBody),
      secret,
      nodeEnv: 'production',
    });
    expect(result).toEqual({ ok: true });
  });

  it('A2: rechaza una firma hecha con otro secreto', () => {
    const result = verifyMetaSignature({
      rawBody,
      header: sign(rawBody, 'otro-secreto'),
      secret,
      nodeEnv: 'production',
    });
    expect(result).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('A2: rechaza si el cuerpo cambió después de firmar', () => {
    const header = sign(rawBody);
    const result = verifyMetaSignature({
      rawBody: Buffer.from('{"alterado":true}'),
      header,
      secret,
      nodeEnv: 'production',
    });
    expect(result).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('A3: rechaza si falta la cabecera y hay secreto', () => {
    const result = verifyMetaSignature({
      rawBody,
      header: undefined,
      secret,
      nodeEnv: 'development',
    });
    expect(result).toEqual({ ok: false, reason: 'missing_header' });
  });

  it('A3: rechaza una cabecera con formato inválido', () => {
    expect(
      verifyMetaSignature({
        rawBody,
        header: 'sha1=abc',
        secret,
        nodeEnv: 'production',
      }),
    ).toEqual({ ok: false, reason: 'malformed_header' });
    expect(
      verifyMetaSignature({
        rawBody,
        header: 'sha256=',
        secret,
        nodeEnv: 'production',
      }),
    ).toEqual({ ok: false, reason: 'malformed_header' });
    expect(
      verifyMetaSignature({
        rawBody,
        header: 'sha256=zz',
        secret,
        nodeEnv: 'production',
      }),
    ).toEqual({ ok: false, reason: 'malformed_header' });
  });

  it('A4: en producción sin secreto rechaza todo, aunque traiga una firma', () => {
    const result = verifyMetaSignature({
      rawBody,
      header: sign(rawBody, ''),
      secret: '',
      nodeEnv: 'production',
    });
    expect(result).toEqual({ ok: false, reason: 'missing_secret' });
  });

  it('A5: en desarrollo sin secreto acepta y avisa que no verificó', () => {
    const result = verifyMetaSignature({
      rawBody,
      header: undefined,
      secret: '',
      nodeEnv: 'development',
    });
    expect(result).toEqual({ ok: true, unsigned: true });
  });

  it('A5: en pruebas sin secreto acepta y avisa que no verificó', () => {
    const result = verifyMetaSignature({
      rawBody,
      header: undefined,
      secret: '',
      nodeEnv: 'test',
    });
    expect(result).toEqual({ ok: true, unsigned: true });
  });
});
