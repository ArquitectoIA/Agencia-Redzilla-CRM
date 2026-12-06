import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../common/decorators/auth.decorators.js';
import { InboxResourcesController, placeSearchSchema } from './inbox.controller.js';

/** Buscar una dirección escrita: lo que acepta el servidor y quién puede. */
describe('Buscar dirección: lo que acepta el servidor', () => {
  const ok = { address: 'Calle 9 # 22-57', city: 'Bogotá' };

  it('acepta dirección y ciudad', () => {
    expect(placeSearchSchema.safeParse(ok).success).toBe(true);
  });

  it('rechaza dirección o ciudad ausentes, demasiado cortas o demasiado largas', () => {
    for (const mala of [{ address: undefined }, { address: 'ab' }, { address: 'a'.repeat(201) }, { city: undefined }, { city: 'a' }, { city: 'a'.repeat(81) }]) {
      expect(placeSearchSchema.safeParse({ ...ok, ...mala }).success, JSON.stringify(mala)).toBe(false);
    }
  });

  it('los límites exactos valen', () => {
    expect(placeSearchSchema.safeParse({ address: 'abc', city: 'ab' }).success).toBe(true);
    expect(placeSearchSchema.safeParse({ address: 'a'.repeat(200), city: 'a'.repeat(80) }).success).toBe(true);
  });
});

describe('Buscar dirección: quién puede y a quién llama', () => {
  it('pueden dueño, administrador, gerente y asesor; no el observador', () => {
    const metodo = (InboxResourcesController.prototype as unknown as Record<string, object>).searchPlaces;
    expect(Reflect.getMetadata(ROLES, metodo)).toEqual(['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR']);
  });

  it('pasa la dirección y la ciudad al servicio de búsqueda', async () => {
    const search = vi.fn().mockResolvedValue([{ address: 'x', latitude: 1, longitude: 2, exact: true }]);
    const c = new InboxResourcesController({} as never, {} as never, {} as never, { search } as never);
    const r = await c.searchPlaces({ address: 'Calle 9 # 22-57', city: 'Bogotá' });
    expect(search).toHaveBeenCalledWith('Calle 9 # 22-57', 'Bogotá');
    expect(r).toHaveLength(1);
  });
});
