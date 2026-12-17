import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../common/decorators/auth.decorators.js';
import { ChannelsController, guiadaSchema } from './channels.controller.js';

/** B1 · Quién puede usar la conexión guiada y qué se acepta del navegador. */
describe('ChannelsController: conexión guiada', () => {
  const roles = (metodo: 'configGuiada' | 'conectarGuiada') => Reflect.getMetadata(ROLES, ChannelsController.prototype[metodo]) as string[];

  it('solo el propietario y el administrador la usan: el gerente, el asesor y el observador no entran', () => {
    expect(roles('configGuiada')).toEqual(['OWNER', 'ADMIN']);
    expect(roles('conectarGuiada')).toEqual(['OWNER', 'ADMIN']);
  });

  it('pasa al servicio solo el cuerpo ya validado; la cuenta sale de la sesión, no del cuerpo', async () => {
    const service = { configGuiada: vi.fn(() => ({ disponible: false })), conectarWhatsappGuiado: vi.fn(async () => 'canal') };
    const c = new ChannelsController(service as never);
    expect(c.configGuiada()).toEqual({ disponible: false });
    const cuerpo = guiadaSchema.parse({ code: 'CODIGO-LARGO-DE-META', wabaId: '555', accountId: 'OTRA' });
    expect(cuerpo).not.toHaveProperty('accountId');
    expect(await c.conectarGuiada(cuerpo)).toBe('canal');
    expect(service.conectarWhatsappGuiado).toHaveBeenCalledWith({ code: 'CODIGO-LARGO-DE-META', wabaId: '555' });
  });

  it('rechaza un código corto o identificadores que no son números', () => {
    expect(guiadaSchema.safeParse({ code: 'corto', wabaId: '555' }).success).toBe(false);
    expect(guiadaSchema.safeParse({ code: 'CODIGO-LARGO-DE-META', wabaId: 'abc' }).success).toBe(false);
    expect(guiadaSchema.safeParse({ code: 'CODIGO-LARGO-DE-META', wabaId: '555', phoneNumberId: 'x1' }).success).toBe(false);
    expect(guiadaSchema.safeParse({ code: 'CODIGO-LARGO-DE-META', wabaId: '555', phoneNumberId: '111', coexistencia: true }).success).toBe(true);
  });
});
