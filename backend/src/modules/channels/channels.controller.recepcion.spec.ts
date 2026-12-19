import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../common/decorators/auth.decorators.js';
import { ChannelsController } from './channels.controller.js';

/** B3 · Quién puede probar el número y que el canal siempre viene de la ruta (la cuenta, de la sesión). */
describe('ChannelsController: comprobar recepción', () => {
  const metodos = ['compartir', 'iniciarPrueba', 'estadoDePrueba'] as const;

  it('el asesor y el observador no entran', () => {
    for (const m of metodos) expect(Reflect.getMetadata(ROLES, ChannelsController.prototype[m]) as string[]).toEqual(['OWNER', 'ADMIN', 'MANAGER']);
  });

  it('cada ruta llama a su método del servicio con el canal', async () => {
    const service = { datosParaCompartir: vi.fn(async () => 'c'), iniciarPruebaDeRecepcion: vi.fn(async () => 'i'), estadoDeLaPrueba: vi.fn(async () => 'e') };
    const c = new ChannelsController(service as never);
    expect([await c.compartir('c1'), await c.iniciarPrueba('c1'), await c.estadoDePrueba('c1')]).toEqual(['c', 'i', 'e']);
    expect(service.datosParaCompartir).toHaveBeenCalledWith('c1');
    expect(service.iniciarPruebaDeRecepcion).toHaveBeenCalledWith('c1');
    expect(service.estadoDeLaPrueba).toHaveBeenCalledWith('c1');
  });
});
