import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../common/decorators/auth.decorators.js';
import { ChannelsController } from './channels.controller.js';

/** E4 · Quién usa el generador del botón y que el canal viene de la ruta (la cuenta, de la sesión). */
describe('ChannelsController: botón de WhatsApp para la web', () => {
  it('el asesor y el observador no entran', () => {
    for (const m of ['numerosBotonWeb', 'botonWeb'] as const) expect(Reflect.getMetadata(ROLES, ChannelsController.prototype[m]) as string[]).toEqual(['OWNER', 'ADMIN', 'MANAGER']);
  });

  it('cada ruta llama a su método del servicio', async () => {
    const service = { numerosParaBotonWeb: vi.fn(async () => 'n'), botonWeb: vi.fn(async () => 'b') };
    const c = new ChannelsController(service as never);
    expect([await c.numerosBotonWeb(), await c.botonWeb('c1', { mensaje: 'Hola' })]).toEqual(['n', 'b']);
    expect(service.botonWeb).toHaveBeenCalledWith('c1', 'Hola');
  });
});
