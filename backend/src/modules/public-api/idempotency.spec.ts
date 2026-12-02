import { IDEMPOTENCY_KEY_FORMAT, requestFingerprint } from './idempotency.js';

describe('Formato de la llave de idempotencia (D8)', () => {
  it.each(['12345678', 'a'.repeat(64), 'order-2026_12.02:abc', 'f47ac10b-58cc-4372-a567-0e02b2c3d479'])('acepta %s', (key) => {
    expect(IDEMPOTENCY_KEY_FORMAT.test(key)).toBe(true);
  });

  it.each([
    ['vacía', ''],
    ['muy corta', '1234567'],
    ['muy larga', 'a'.repeat(65)],
    ['con espacios', 'clave con espacios'],
    ['con barra', 'a/b/c/d/e/f/g/h'],
    ['con salto de línea', 'abcdefgh\nijkl'],
    ['con acentos', 'clavé-válida-1'],
  ])('rechaza una llave %s', (_name, key) => {
    expect(IDEMPOTENCY_KEY_FORMAT.test(key)).toBe(false);
  });
});

describe('requestFingerprint (D9, D10)', () => {
  const route = '/v1/people';

  it('es el mismo para el mismo método, ruta y cuerpo', () => {
    expect(requestFingerprint('POST', route, { name: 'Ana', phone: '3001112233' })).toBe(
      requestFingerprint('POST', route, { name: 'Ana', phone: '3001112233' }),
    );
  });

  it('no depende del orden de las claves, tampoco en objetos anidados', () => {
    expect(requestFingerprint('POST', route, { name: 'Ana', phone: '1' })).toBe(requestFingerprint('POST', route, { phone: '1', name: 'Ana' }));
    expect(requestFingerprint('POST', route, { a: { x: 1, y: 2 }, b: 1 })).toBe(requestFingerprint('POST', route, { b: 1, a: { y: 2, x: 1 } }));
  });

  it('cambia si cambia cualquier valor del cuerpo', () => {
    expect(requestFingerprint('POST', route, { name: 'Ana' })).not.toBe(requestFingerprint('POST', route, { name: 'Ana ' }));
    expect(requestFingerprint('POST', route, { name: 'Ana', phone: '1' })).not.toBe(requestFingerprint('POST', route, { name: 'Ana', phone: '2' }));
  });

  it('cambia si cambia el método o la ruta', () => {
    const body = { name: 'Ana' };
    expect(requestFingerprint('POST', route, body)).not.toBe(requestFingerprint('PUT', route, body));
    expect(requestFingerprint('POST', route, body)).not.toBe(requestFingerprint('POST', '/v1/tags', body));
  });

  it('el orden de los elementos de una lista sí cuenta', () => {
    expect(requestFingerprint('POST', route, { tags: ['a', 'b'] })).not.toBe(requestFingerprint('POST', route, { tags: ['b', 'a'] }));
  });

  it('distingue un valor ausente de uno vacío o nulo, y un número de un texto', () => {
    const empty = requestFingerprint('POST', route, { name: 'Ana', phone: '' });
    expect(requestFingerprint('POST', route, { name: 'Ana' })).not.toBe(empty);
    expect(requestFingerprint('POST', route, { name: 'Ana', phone: null })).not.toBe(empty);
    expect(requestFingerprint('POST', route, { n: 1 })).not.toBe(requestFingerprint('POST', route, { n: '1' }));
  });

  it('un cuerpo ausente o vacío da una huella estable y válida (sha256 en hexadecimal)', () => {
    const none = requestFingerprint('POST', route, undefined);
    expect(none).toMatch(/^[a-f0-9]{64}$/);
    expect(none).toBe(requestFingerprint('POST', route, undefined));
    expect(none).not.toBe(requestFingerprint('POST', route, {}));
  });

  it('el cuerpo no puede hacerse pasar por la ruta (separación entre campos)', () => {
    expect(requestFingerprint('POST', '/v1/people', 'x')).not.toBe(requestFingerprint('POST', '/v1/people"x', undefined));
  });
});
