import { parseEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://x:x@localhost:5433/x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('parseEnv: secreto de firma de Meta (A4, A5)', () => {
  it('A4: en producción sin META_APP_SECRET se niega a arrancar con un mensaje claro', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /META_APP_SECRET/,
    );
  });

  it('A4: en producción con META_APP_SECRET arranca', () => {
    const parsed = parseEnv({
      ...base,
      NODE_ENV: 'production',
      META_APP_SECRET: 's3cret',
    });
    expect(parsed.META_APP_SECRET).toBe('s3cret');
  });

  it('A5: en desarrollo sin secreto arranca', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'development' })).not.toThrow();
  });

  it('A5: en pruebas sin secreto arranca', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'test' })).not.toThrow();
  });
});
