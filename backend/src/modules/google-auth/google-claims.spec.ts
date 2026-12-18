import { decodeJwtPayload, readGoogleClaims } from './google-claims.js';
import { challengeOf, newFlow, parseFlow } from './google-state.js';

const AHORA = Date.UTC(2026, 11, 17, 12);
const bueno = { iss: 'https://accounts.google.com', aud: 'cliente-1', exp: AHORA / 1000 + 600, nonce: 'n-1', sub: '1234567890', email: ' Ana.Perez@Gmail.com ', email_verified: true, name: 'Ana Pérez' };
const leer = (cambios: Record<string, unknown> = {}, esperado: Partial<Parameters<typeof readGoogleClaims>[1]> = {}) =>
  readGoogleClaims({ ...bueno, ...cambios }, { clientId: 'cliente-1', nonce: 'n-1', now: AHORA, ...esperado });

describe('Identidad de Google (A8)', () => {
  it('acepta una identidad buena y deja el correo en minúsculas y sin espacios', () => {
    expect(leer()).toEqual({ ok: true, identity: { subject: '1234567890', email: 'ana.perez@gmail.com', name: 'Ana Pérez' } });
  });

  it('sin nombre usa lo de antes de la arroba', () => {
    expect(leer({ name: undefined })).toMatchObject({ ok: true, identity: { name: 'ana.perez' } });
  });

  it.each([
    ['otro emisor', { iss: 'https://evil.example' }],
    ['para otra aplicación', { aud: 'cliente-2' }],
    ['vencida', { exp: AHORA / 1000 - 1 }],
    ['sin vencimiento', { exp: undefined }],
    ['nonce de otra petición', { nonce: 'n-2' }],
    ['sin nonce', { nonce: undefined }],
    ['sin identificador', { sub: '' }],
    ['sin correo', { email: undefined }],
    ['correo sin arroba', { email: 'ana' }],
  ])('rechaza: %s', (_nombre, cambios) => {
    expect(leer(cambios)).toEqual({ ok: false, error: 'invalido' });
  });

  it('rechaza el correo que Google no da por verificado, también si llega como texto «false»', () => {
    expect(leer({ email_verified: false })).toEqual({ ok: false, error: 'correo-sin-verificar' });
    expect(leer({ email_verified: 'false' })).toEqual({ ok: false, error: 'correo-sin-verificar' });
    expect(leer({ email_verified: undefined })).toEqual({ ok: false, error: 'correo-sin-verificar' });
    expect(leer({ email_verified: 'true' })).toMatchObject({ ok: true });
  });

  it('acepta el emisor de pruebas solo si se le declara', () => {
    expect(leer({ iss: 'http://localhost:4403' })).toEqual({ ok: false, error: 'invalido' });
    expect(leer({ iss: 'http://localhost:4403' }, { issuers: ['http://localhost:4403'] })).toMatchObject({ ok: true });
  });

  it('un token mal formado no se lee', () => {
    expect(decodeJwtPayload('a.b')).toBeNull();
    expect(decodeJwtPayload('a.%%%.c')).toBeNull();
    expect(decodeJwtPayload(42)).toBeNull();
    expect(readGoogleClaims(null, { clientId: 'x', nonce: 'y' })).toEqual({ ok: false, error: 'invalido' });
    const payload = Buffer.from(JSON.stringify({ sub: '1' })).toString('base64url');
    expect(decodeJwtPayload(`a.${payload}.c`)).toEqual({ sub: '1' });
  });
});

describe('Lo que se recuerda de la ida a Google (A8)', () => {
  it('lo que se guarda se lee igual y el desafío PKCE es el SHA-256 del verificador', () => {
    const flow = newFlow('registro');
    expect(parseFlow([flow.state, flow.nonce, flow.verifier, flow.origen].join('.'))).toEqual(flow);
    expect(challengeOf('abc')).toBe('ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0');
  });

  it('cada ida lleva valores distintos', () => {
    expect(newFlow('login').state).not.toBe(newFlow('login').state);
  });

  it.each([
    ['vacía', ''],
    ['sin origen', 'aaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb.cccccccccccccccccccccccc'],
    ['origen que no es de Redzy', 'aaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb.cccccccccccccccccccccccc.https://evil.example'],
    ['con partes de más', 'aaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb.cccccccccccccccccccccccc.login.x'],
    ['valores cortos', 'a.b.c.login'],
  ])('descarta una cookie %s', (_n, valor) => {
    expect(parseFlow(valor)).toBeNull();
  });

  it('descarta lo que no es texto', () => {
    expect(parseFlow(undefined)).toBeNull();
    expect(parseFlow(['x'])).toBeNull();
  });
});
