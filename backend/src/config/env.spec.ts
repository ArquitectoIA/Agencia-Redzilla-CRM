import { parseEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://x:x@localhost:5433/x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('parseEnv: secreto de firma de Meta (A4, A5)', () => {
  it('A4: en producción sin META_APP_SECRET se niega a arrancar con un mensaje claro', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production' })).toThrow(/META_APP_SECRET/);
  });

  it('A4: en producción con un META_APP_SECRET de solo espacios también se niega a arrancar', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', META_APP_SECRET: '   ' })).toThrow(/META_APP_SECRET/);
  });

  it('A4: en producción con META_APP_SECRET arranca y lo guarda sin espacios sobrantes', () => {
    const parsed = parseEnv({ ...base, NODE_ENV: 'production', META_APP_SECRET: ' s3cret ' });
    expect(parsed.META_APP_SECRET).toBe('s3cret');
  });

  it('A4: en producción se niega a arrancar si alguien activa ALLOW_UNSIGNED_WEBHOOKS', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', META_APP_SECRET: 's3cret', ALLOW_UNSIGNED_WEBHOOKS: 'true' })).toThrow(
      /ALLOW_UNSIGNED_WEBHOOKS/,
    );
  });

  it('A5: en desarrollo sin secreto arranca, y el opt-in queda apagado si no se pide', () => {
    const parsed = parseEnv({ ...base, NODE_ENV: 'development' });
    expect(parsed.ALLOW_UNSIGNED_WEBHOOKS).toBe(false);
  });

  it('A5: sin NODE_ENV (vale development) el opt-in sigue apagado', () => {
    expect(parseEnv({ ...base }).ALLOW_UNSIGNED_WEBHOOKS).toBe(false);
  });

  it('A5: cualquier valor distinto de "true" deja el opt-in apagado (false, 0, TRUE, vacío)', () => {
    for (const value of ['false', '0', 'TRUE', 'no', '']) {
      const parsed = parseEnv({ ...base, NODE_ENV: 'development', ALLOW_UNSIGNED_WEBHOOKS: value });
      expect(parsed.ALLOW_UNSIGNED_WEBHOOKS, `valor: "${value}"`).toBe(false);
    }
  });

  it('A5: en desarrollo el opt-in explícito queda activo', () => {
    expect(parseEnv({ ...base, NODE_ENV: 'development', ALLOW_UNSIGNED_WEBHOOKS: 'true' }).ALLOW_UNSIGNED_WEBHOOKS).toBe(true);
  });

  it('A5: en pruebas sin secreto arranca', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'test' })).not.toThrow();
  });
});
