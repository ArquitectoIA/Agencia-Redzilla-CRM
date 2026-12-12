import { describe, expect, it } from 'vitest';
import { ContactsFilesService, importOptionsSchema } from './contacts-files.service.js';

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

describe('asesor y etiquetas de una carga', () => {
  const crear = (prisma: unknown) => new ContactsFilesService(prisma as never, {} as never, {} as never, {} as never, {} as never) as unknown as {
    loadOwner(a: string, me: string, o?: string | null): Promise<string | null>;
    loadTags(a: string, ids: string[]): Promise<{ id: string; name: string }[]>;
  };

  it('«sin asesor» (null) deja los contactos sin dueño; sin el dato, a quien importa', async () => {
    const s = crear({});
    expect(await s.loadOwner('a1', 'yo', null)).toBeNull();
    expect(await s.loadOwner('a1', 'yo', undefined)).toBe('yo');
  });

  it('varias etiquetas: juntas y sin repetir, en el orden pedido', async () => {
    const todas = [{ id: 't1', name: 'Uno' }, { id: 't2', name: 'Dos' }];
    const s = crear({ tag: { findMany: async () => todas } });
    expect((await s.loadTags('a1', ['t2', 't1', 't2'])).map((t) => t.id)).toEqual(['t2', 't1']);
  });

  it('rechaza una etiqueta que no es de la cuenta', async () => {
    const s = crear({ tag: { findMany: async () => [{ id: 't1', name: 'Uno' }] } });
    await expect(s.loadTags('a1', ['t1', 'ajena'])).rejects.toThrow('no existe');
  });
});
