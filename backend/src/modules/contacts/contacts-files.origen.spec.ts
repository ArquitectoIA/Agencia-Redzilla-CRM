import { describe, expect, it } from 'vitest';
import { importOptionsSchema } from './contacts-files.service.js';

const mapping = { phone: 0, name: 1, email: null, city: null, tags: null };

describe('origen de una carga', () => {
  it('se puede elegir Anuncio de Meta para toda la carga', () => {
    expect(importOptionsSchema.parse({ mapping, origin: 'META_AD' }).origin).toBe('META_AD');
  });
  it('sin origen queda como Importación (no se define)', () => {
    expect(importOptionsSchema.parse({ mapping }).origin).toBeUndefined();
  });
  it('se puede asignar la carga a un asesor', () => {
    expect(importOptionsSchema.parse({ mapping, ownerId: 'u9' }).ownerId).toBe('u9');
  });
  it('rechaza un origen que no existe, y «API» (solo lo pone el sistema)', () => {
    expect(() => importOptionsSchema.parse({ mapping, origin: 'OTRO' })).toThrow();
    expect(() => importOptionsSchema.parse({ mapping, origin: 'API' })).toThrow();
  });
});
