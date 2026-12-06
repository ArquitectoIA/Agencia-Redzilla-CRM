import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ROLES } from '../../common/decorators/auth.decorators.js';
import { InboxResourcesController, savedPlaceSchema } from './inbox.controller.js';

/** Lugares guardados: lo que acepta el servidor y quién puede crear o borrar. */
const ok = { name: 'Oficina', latitude: 4.6533, longitude: -74.0836 };

describe('Guardar un lugar: lo que acepta el servidor', () => {
  it('acepta nombre y coordenadas, con dirección opcional', () => {
    expect(savedPlaceSchema.safeParse(ok).success).toBe(true);
    expect(savedPlaceSchema.safeParse({ ...ok, address: 'Calle 1 # 2-3' }).success).toBe(true);
  });

  it('los extremos del mapa y el cero valen', () => {
    for (const [latitude, longitude] of [[90, 180], [-90, -180], [0, 0]]) expect(savedPlaceSchema.safeParse({ name: 'X', latitude, longitude }).success).toBe(true);
  });

  it('rechaza coordenadas fuera del mapa, que no son números o que faltan', () => {
    for (const mala of [{ latitude: 91 }, { latitude: -91 }, { longitude: 181 }, { longitude: -181 }, { latitude: Number.NaN }, { longitude: '4.5' }, { latitude: undefined }]) {
      expect(savedPlaceSchema.safeParse({ ...ok, ...mala }).success, JSON.stringify(mala)).toBe(false);
    }
  });

  it('rechaza un nombre vacío, ausente o de más de 60 letras', () => {
    expect(savedPlaceSchema.safeParse({ ...ok, name: '' }).success).toBe(false);
    expect(savedPlaceSchema.safeParse({ ...ok, name: undefined }).success).toBe(false);
    expect(savedPlaceSchema.safeParse({ ...ok, name: 'a'.repeat(61) }).success).toBe(false);
  });

  it('rechaza una dirección de más de 500 letras', () => {
    expect(savedPlaceSchema.safeParse({ ...ok, address: 'a'.repeat(501) }).success).toBe(false);
  });
});

describe('Lugares guardados: quién puede qué', () => {
  const rolesDe = (metodo: string) => Reflect.getMetadata(ROLES, (InboxResourcesController.prototype as unknown as Record<string, object>)[metodo]);

  it('ver la lista: cualquier miembro de la cuenta', () => {
    expect(rolesDe('listSavedPlaces')).toEqual([]);
  });

  it('guardar y borrar: solo dueño, administrador y gerente', () => {
    expect(rolesDe('createSavedPlace')).toEqual(['OWNER', 'ADMIN', 'MANAGER']);
    expect(rolesDe('removeSavedPlace')).toEqual(['OWNER', 'ADMIN', 'MANAGER']);
  });
});
