import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyBoldSignature, type BoldSignatureInput } from './bold-signature.js';

const secret = 'secreto-de-prueba';
const rawBody = Buffer.from(JSON.stringify({ id: 'evt-1', type: 'SALE_APPROVED', data: { amount: { total: 80000 } } }));
/** Bold firma con HMAC-SHA256 sobre el cuerpo en base64, con la llave secreta. */
const firma = (body: Buffer, key = secret) => createHmac('sha256', key).update(body.toString('base64')).digest('hex');

const verify = (o: Partial<BoldSignatureInput> = {}) =>
  verifyBoldSignature({ rawBody, header: firma(rawBody), secret, sandbox: false, nodeEnv: 'production', ...o });

describe('verifyBoldSignature (regla 9)', () => {
  it('acepta una firma válida', () => expect(verify()).toEqual({ ok: true }));
  it('acepta la firma en mayúsculas', () => expect(verify({ header: firma(rawBody).toUpperCase() })).toEqual({ ok: true }));
  it('rechaza una firma hecha con otro secreto', () => expect(verify({ header: firma(rawBody, 'otro') })).toEqual({ ok: false, reason: 'mismatch' }));
  it('rechaza si el cuerpo cambió después de firmar', () => expect(verify({ rawBody: Buffer.from('{"alterado":1}'), header: firma(rawBody) })).toEqual({ ok: false, reason: 'mismatch' }));
  it('rechaza sin cabecera', () => expect(verify({ header: undefined })).toEqual({ ok: false, reason: 'missing_header' }));
  it('rechaza una cabecera con formato raro', () => {
    for (const header of ['', 'abc', `sha256=${firma(rawBody)}`, `${firma(rawBody)}0`, 'g'.repeat(64)]) {
      expect(verify({ header }), header).toEqual({ ok: false, reason: 'malformed_header' });
    }
  });
  it('falla cerrado sin secreto, aunque la firma venga hecha con secreto vacío', () => {
    expect(verify({ secret: '', header: firma(rawBody, '') })).toEqual({ ok: false, reason: 'missing_secret' });
    expect(verify({ secret: '   ', nodeEnv: 'development' })).toEqual({ ok: false, reason: 'missing_secret' });
  });
  it('en modo de pruebas de Bold, fuera de producción, la firma se hace con secreto vacío', () => {
    expect(verify({ secret: '', sandbox: true, nodeEnv: 'development', header: firma(rawBody, '') })).toEqual({ ok: true });
    expect(verify({ secret: '', sandbox: true, nodeEnv: 'development', header: firma(rawBody, 'x') })).toEqual({ ok: false, reason: 'mismatch' });
  });
  it('el modo de pruebas nunca vale en producción', () => {
    expect(verify({ secret: '', sandbox: true, nodeEnv: 'production', header: firma(rawBody, '') })).toEqual({ ok: false, reason: 'missing_secret' });
  });
  it('con secreto real, el modo de pruebas no relaja la verificación', () => {
    expect(verify({ sandbox: true, nodeEnv: 'development', header: firma(rawBody, 'otro') })).toEqual({ ok: false, reason: 'mismatch' });
  });
});
