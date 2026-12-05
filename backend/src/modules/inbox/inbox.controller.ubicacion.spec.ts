import { describe, expect, it } from 'vitest';
import { sendSchema } from './inbox.controller.js';

/** Lo que acepta el servidor cuando el asesor envía una ubicación. */
const ok = { type: 'LOCATION', latitude: 4.6533, longitude: -74.0836 };

describe('Enviar una ubicación: lo que acepta el servidor', () => {
  it('acepta coordenadas con nombre y dirección opcionales', () => {
    expect(sendSchema.safeParse(ok).success).toBe(true);
    expect(sendSchema.safeParse({ ...ok, name: 'Oficina', address: 'Calle 1 # 2-3', clientId: 'cid-12345678' }).success).toBe(true);
  });

  it('los extremos del mapa son válidos', () => {
    for (const [latitude, longitude] of [[90, 180], [-90, -180], [0, 0]]) expect(sendSchema.safeParse({ type: 'LOCATION', latitude, longitude }).success).toBe(true);
  });

  it('rechaza coordenadas fuera del mapa', () => {
    for (const mala of [{ latitude: 90.0001 }, { latitude: -91 }, { longitude: 180.5 }, { longitude: -181 }]) expect(sendSchema.safeParse({ ...ok, ...mala }).success).toBe(false);
  });

  it('rechaza coordenadas que no son números finitos o que faltan', () => {
    for (const mala of [{ latitude: '4.6' }, { longitude: null }, { latitude: Number.NaN }, { longitude: Number.POSITIVE_INFINITY }]) expect(sendSchema.safeParse({ ...ok, ...mala }).success).toBe(false);
    expect(sendSchema.safeParse({ type: 'LOCATION', latitude: 4.6 }).success).toBe(false);
    expect(sendSchema.safeParse({ type: 'LOCATION', longitude: -74 }).success).toBe(false);
  });

  it('rechaza un nombre o una dirección demasiado largos', () => {
    expect(sendSchema.safeParse({ ...ok, name: 'x'.repeat(201) }).success).toBe(false);
    expect(sendSchema.safeParse({ ...ok, address: 'x'.repeat(501) }).success).toBe(false);
  });

  it('el identificador reservado de las difusiones tampoco vale aquí', () => {
    expect(sendSchema.safeParse({ ...ok, clientId: 'bc:persona-1' }).success).toBe(false);
  });
});
