import { describe, expect, it } from 'vitest';
import { PUBLIC_DEV_PASSWORD, resolveSeedPassword } from './seed-password.js';

const PRIVATE = 'una-clave-privada-larga';

describe('resolveSeedPassword', () => {
  it('en producción devuelve la contraseña privada definida', () => {
    expect(resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: PRIVATE })).toBe(PRIVATE);
  });

  it('en producción rechaza que falte, esté vacía o sea corta', () => {
    expect(() => resolveSeedPassword({ NODE_ENV: 'production' })).toThrow(/SEED_PASSWORD/);
    expect(() => resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: '' })).toThrow(/SEED_PASSWORD/);
    expect(() => resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: 'x'.repeat(11) })).toThrow(/SEED_PASSWORD/);
  });

  it('en producción acepta justo 12 caracteres y rechaza 12 espacios', () => {
    expect(resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: 'x'.repeat(12) })).toBe('x'.repeat(12));
    expect(() => resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: ' '.repeat(12) })).toThrow(/SEED_PASSWORD/);
  });

  it('en producción nunca devuelve la contraseña pública', () => {
    // la pública mide 10 caracteres: no llega al mínimo, ni definida a mano ni por omisión
    expect(PUBLIC_DEV_PASSWORD.length).toBeLessThan(12);
    expect(() => resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: PUBLIC_DEV_PASSWORD })).toThrow(/SEED_PASSWORD/);
    expect(() => resolveSeedPassword({ NODE_ENV: 'production' })).toThrow(/SEED_PASSWORD/);
  });

  it('fuera de producción usa la definida o, si no, la pública de desarrollo', () => {
    expect(resolveSeedPassword({ NODE_ENV: 'development', SEED_PASSWORD: PRIVATE })).toBe(PRIVATE);
    expect(resolveSeedPassword({ NODE_ENV: 'development' })).toBe(PUBLIC_DEV_PASSWORD);
    expect(resolveSeedPassword({ NODE_ENV: 'development', SEED_PASSWORD: '' })).toBe(PUBLIC_DEV_PASSWORD);
    expect(resolveSeedPassword({})).toBe(PUBLIC_DEV_PASSWORD);
  });
});
