import { createHmac } from 'node:crypto';
import { verifyMetaSignature, type SignatureInput } from './meta-signature.js';

const secret = 'app-secret-de-prueba';
const rawBody = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }));
const hex = (body: Buffer, key = secret) => createHmac('sha256', key).update(body).digest('hex');
const sign = (body: Buffer, key = secret) => `sha256=${hex(body, key)}`;

const verify = (overrides: Partial<SignatureInput> = {}) =>
  verifyMetaSignature({ rawBody, header: sign(rawBody), secret, nodeEnv: 'production', allowUnsigned: false, ...overrides });

describe('verifyMetaSignature: con secreto (A1-A3)', () => {
  it('A1: acepta una firma válida', () => {
    expect(verify()).toEqual({ ok: true });
  });

  it('A1: acepta la firma en hexadecimal en mayúsculas', () => {
    expect(verify({ header: `sha256=${hex(rawBody).toUpperCase()}` })).toEqual({ ok: true });
  });

  it('A2: rechaza una firma hecha con otro secreto', () => {
    expect(verify({ header: sign(rawBody, 'otro-secreto') })).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('A2: rechaza si el cuerpo cambió después de firmar', () => {
    expect(verify({ rawBody: Buffer.from('{"alterado":true}'), header: sign(rawBody) })).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('A2: un allowUnsigned activo no relaja la verificación cuando hay secreto', () => {
    expect(verify({ allowUnsigned: true, nodeEnv: 'development', header: sign(rawBody, 'otro-secreto') })).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('A3: rechaza si falta la cabecera y hay secreto, en cualquier entorno', () => {
    expect(verify({ header: undefined, nodeEnv: 'development', allowUnsigned: true })).toEqual({ ok: false, reason: 'missing_header' });
  });

  it('A3: rechaza una cabecera vacía o con formato inválido', () => {
    const valid = hex(rawBody);
    const malformed = [
      '',
      'sha1=abc',
      'sha256=',
      'sha256=zz',
      'sha256=abcd', // demasiado corta
      `sha256=${valid}0`, // 65 caracteres
      `sha256=${valid.slice(0, 63)}`, // 63 caracteres
      `sha256=${valid}EXTRA`, // algo después de la firma
      ` sha256=${valid}`, // algo antes de la firma
      `${valid}`, // sin prefijo
      `sha256=${'g'.repeat(64)}`, // 64 caracteres, pero no hexadecimales
    ];
    for (const header of malformed) {
      expect(verify({ header }), `cabecera: "${header}"`).toEqual({ ok: false, reason: 'malformed_header' });
    }
  });
});

describe('verifyMetaSignature: sin secreto (A4, A5)', () => {
  it('A4: en producción sin secreto rechaza todo, aunque traiga una firma', () => {
    expect(verify({ secret: '', header: sign(rawBody, '') })).toEqual({ ok: false, reason: 'missing_secret' });
  });

  it('A4: en producción rechaza aunque alguien active el opt-in', () => {
    expect(verify({ secret: '', allowUnsigned: true })).toEqual({ ok: false, reason: 'missing_secret' });
  });

  it('A4: un secreto de solo espacios cuenta como vacío', () => {
    expect(verify({ secret: '   ', header: undefined })).toEqual({ ok: false, reason: 'missing_secret' });
  });

  it('A4: fuera de producción sin opt-in rechaza (NODE_ENV omitido vale development por defecto)', () => {
    expect(verify({ secret: '', header: undefined, nodeEnv: 'development' })).toEqual({ ok: false, reason: 'missing_secret' });
  });

  it('A5: en desarrollo, sin secreto y con opt-in explícito acepta y avisa que no verificó', () => {
    expect(verify({ secret: '', header: undefined, nodeEnv: 'development', allowUnsigned: true })).toEqual({ ok: true, unsigned: true });
  });

  it('A5: en pruebas, sin secreto y con opt-in explícito acepta y avisa que no verificó', () => {
    expect(verify({ secret: '', header: undefined, nodeEnv: 'test', allowUnsigned: true })).toEqual({ ok: true, unsigned: true });
  });
});
