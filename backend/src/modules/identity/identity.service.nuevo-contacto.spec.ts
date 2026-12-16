import { TenantContext } from '../../common/context/tenant-context.js';
import { IdentityService } from './identity.service.js';

/**
 * Alta manual desde la bandeja: nombre, apellidos y género se guardan por separado y son opcionales. El nombre para
 * mostrar (`name`) sigue siendo uno solo («nombre apellidos») para que toda la plataforma lo vea igual.
 */
function setup() {
  const prisma = { person: { update: vi.fn(async (_args: Record<string, unknown>) => ({})) } };
  const service = new IdentityService(prisma as never, {} as never, {} as never, {} as never);
  const resolve = vi.spyOn(service, 'resolvePerson').mockResolvedValue({ personId: 'p1', created: true });
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'user-7', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
  return { prisma, service, resolve, as };
}

describe('Alta manual con nombre, apellidos y género', () => {
  it('guarda nombre, apellidos y género por separado y arma el nombre para mostrar', async () => {
    const { service, prisma, resolve, as } = setup();
    await as(() => service.createManual({ firstName: 'Ana', lastName: 'Gómez Ruiz', gender: 'FEMALE', phone: '3001112233' }));
    expect(resolve.mock.calls[0][2]).toEqual({ name: 'Ana Gómez Ruiz', source: 'MANUAL', conTope: true });
    expect(prisma.person.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { ownerId: 'user-7', firstName: 'Ana', lastName: 'Gómez Ruiz', gender: 'FEMALE' } });
  });

  it('todo es opcional: sin nombre ni apellidos ni género, solo con teléfono, la persona queda sin nombre', async () => {
    const { service, prisma, resolve, as } = setup();
    await as(() => service.createManual({ phone: '3001112233' }));
    expect(resolve.mock.calls[0][2]).toEqual({ name: undefined, source: 'MANUAL', conTope: true });
    expect(prisma.person.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { ownerId: 'user-7' } });
  });

  it('solo nombre: el nombre para mostrar es ese y no se guardan apellidos ni género', async () => {
    const { service, prisma, resolve, as } = setup();
    await as(() => service.createManual({ firstName: '  Ana  ', email: 'ana@correo.co' }));
    expect(resolve.mock.calls[0][2]).toEqual({ name: 'Ana', source: 'MANUAL', conTope: true });
    expect(prisma.person.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { ownerId: 'user-7', firstName: 'Ana' } });
  });

  it('solo apellidos: se muestra el apellido', async () => {
    const { service, resolve, as } = setup();
    await as(() => service.createManual({ lastName: 'Gómez', phone: '3001112233' }));
    expect(resolve.mock.calls[0][2]).toEqual({ name: 'Gómez', source: 'MANUAL', conTope: true });
  });

  it('los textos en blanco se ignoran', async () => {
    const { service, prisma, resolve, as } = setup();
    await as(() => service.createManual({ firstName: '   ', lastName: '', phone: '3001112233' }));
    expect(resolve.mock.calls[0][2]).toEqual({ name: undefined, source: 'MANUAL', conTope: true });
    expect(prisma.person.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { ownerId: 'user-7' } });
  });

  it('si la persona ya existía no se le pisa nada (ni nombre, ni apellidos, ni género, ni dueño)', async () => {
    const { service, prisma, resolve, as } = setup();
    resolve.mockResolvedValueOnce({ personId: 'p9', created: false });
    const result = await as(() => service.createManual({ firstName: 'Ana', lastName: 'Gómez', gender: 'FEMALE', phone: '3001112233' }));
    expect(result).toEqual({ personId: 'p9', created: false });
    expect(prisma.person.update).not.toHaveBeenCalled();
  });

  it('sigue aceptando un nombre ya armado (compatibilidad)', async () => {
    const { service, resolve, as } = setup();
    await as(() => service.createManual({ name: 'Ana Gómez', phone: '3001112233' }));
    expect(resolve.mock.calls[0][2]).toEqual({ name: 'Ana Gómez', source: 'MANUAL', conTope: true });
  });
});
