import { ROLES } from '../../common/decorators/auth.decorators.js';
import { ChannelsController } from './channels.controller.js';

/** Quién puede ver y cambiar el horario de llamadas (T019): la gerencia sí, el asesor y el observador no. */
describe('ChannelsController: horario de llamadas', () => {
  const roles = (metodo: 'ajustesDeLlamada' | 'guardarAjustesDeLlamada') => Reflect.getMetadata(ROLES, ChannelsController.prototype[metodo]) as string[];

  it('leer y guardar son solo de propietario, administrador y gerente', () => {
    expect(roles('ajustesDeLlamada')).toEqual(['OWNER', 'ADMIN', 'MANAGER']);
    expect(roles('guardarAjustesDeLlamada')).toEqual(['OWNER', 'ADMIN', 'MANAGER']);
  });

  it('pasan el id del número y el cuerpo ya validado al servicio', async () => {
    const service = { ajustesDeLlamada: vi.fn(async () => 'a'), guardarAjustesDeLlamada: vi.fn(async () => 'b') };
    const c = new ChannelsController(service as never);
    const cuerpo = { activo: true, zonaHoraria: 'America/Bogota', dias: [] };
    expect(await c.ajustesDeLlamada('c1')).toBe('a');
    expect(await c.guardarAjustesDeLlamada('c1', cuerpo)).toBe('b');
    expect(service.guardarAjustesDeLlamada).toHaveBeenCalledWith('c1', cuerpo);
  });
});
