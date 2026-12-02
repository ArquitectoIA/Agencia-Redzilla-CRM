import { API_KEY_SCOPES, generateApiKey, hashApiKeySecret, parseApiKey, verifyApiKeySecret } from './api-key.js';

describe('Formato de la llave de API (B1, B9, B20)', () => {
  it('genera rzk_<prefijo>_<secreto> y se puede leer de vuelta', () => {
    const { key, prefix, hash } = generateApiKey();
    expect(key).toMatch(/^rzk_[a-f0-9]{8}_[A-Za-z0-9_-]{43}$/);
    const parsed = parseApiKey(key);
    expect(parsed?.prefix).toBe(prefix);
    expect(hashApiKeySecret(parsed!.secret)).toBe(hash);
  });

  it('dos llaves nunca coinciden', () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a.key).not.toBe(b.key);
    expect(a.prefix).not.toBe(b.prefix);
    expect(a.hash).not.toBe(b.hash);
  });

  it('el hash no contiene el secreto ni la llave', () => {
    const { key, hash } = generateApiKey();
    const secret = parseApiKey(key)!.secret;
    expect(hash).not.toContain(secret);
    expect(hash).not.toContain(key);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it.each([
    ['vacía', ''],
    ['sin prefijo de producto', 'abc_12345678_' + 'a'.repeat(43)],
    ['prefijo corto', 'rzk_1234567_' + 'a'.repeat(43)],
    ['prefijo no hexadecimal', 'rzk_zzzzzzzz_' + 'a'.repeat(43)],
    ['secreto corto', 'rzk_12345678_' + 'a'.repeat(42)],
    ['secreto largo', 'rzk_12345678_' + 'a'.repeat(44)],
    ['un token JWT', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.firma'],
    ['con espacios', 'rzk_12345678_' + 'a'.repeat(42) + ' '],
  ])('rechaza una llave mal formada: %s', (_name, raw) => {
    expect(parseApiKey(raw)).toBeNull();
  });

  it('verifica el secreto en tiempo constante: acepta el bueno y rechaza el malo', () => {
    const { key, hash } = generateApiKey();
    const secret = parseApiKey(key)!.secret;
    expect(verifyApiKeySecret(secret, hash)).toBe(true);
    expect(verifyApiKeySecret(secret + 'x', hash)).toBe(false);
    expect(verifyApiKeySecret(secret, 'a'.repeat(64))).toBe(false);
    expect(verifyApiKeySecret(secret, 'corto')).toBe(false);
  });

  it('B7: los permisos válidos son exactamente estos; escribir no implica leer', () => {
    expect([...API_KEY_SCOPES]).toEqual(['people:read', 'people:write', 'tags:read', 'opportunities:read', 'conversations:read']);
  });
});
