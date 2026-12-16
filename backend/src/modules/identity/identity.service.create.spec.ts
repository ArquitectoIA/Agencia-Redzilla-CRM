import { BadRequestException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IdentityService } from './identity.service.js';

function setup() {
  const prisma = { person: { update: vi.fn(async () => ({})) } };
  const service = new IdentityService(prisma as never, {} as never, {} as never, {} as never);
  const resolve = vi.spyOn(service, 'resolvePerson').mockResolvedValue({ personId: 'p1', created: true });
  const as = <T>(fn: () => Promise<T>) =>
    TenantContext.run({ userId: 'apikey:key-1', accountId: 'acc-1', role: 'VIEWER', isPlatformAdmin: false }, fn);
  return { prisma, service, resolve, as };
}

describe('IdentityService.createUnowned (D1–D3)', () => {
  it('D3: crea la persona sin asignarle dueño', async () => {
    const { service, prisma, as } = setup();
    const result = await as(() => service.createUnowned({ name: 'Ana', phone: '3001112233' }));
    expect(result).toEqual({ personId: 'p1', created: true });
    expect(prisma.person.update).not.toHaveBeenCalled();
  });

  it('D1/D2: usa la regla de identidad de la plataforma, con la cuenta del contexto y los datos como manuales', async () => {
    const { service, resolve, as } = setup();
    await as(() => service.createUnowned({ name: 'Ana', phone: '3001112233', email: 'ana@correo.co' }));
    expect(resolve).toHaveBeenCalledWith(
      'acc-1',
      [
        { type: 'PHONE', value: '3001112233', method: 'MANUAL' },
        { type: 'EMAIL', value: 'ana@correo.co', method: 'MANUAL' },
      ],
      { name: 'Ana', source: 'API', conTope: true },
    );
  });

  it('con solo correo o solo teléfono manda un único identificador', async () => {
    const { service, resolve, as } = setup();
    await as(() => service.createUnowned({ name: 'Ana', email: 'ana@correo.co' }));
    expect(resolve.mock.calls[0][1]).toEqual([{ type: 'EMAIL', value: 'ana@correo.co', method: 'MANUAL' }]);
    await as(() => service.createUnowned({ name: 'Ana', phone: '3001112233' }));
    expect(resolve.mock.calls[1][1]).toEqual([{ type: 'PHONE', value: '3001112233', method: 'MANUAL' }]);
  });

  it('D6: sin teléfono ni correo responde 400 y no resuelve nada', async () => {
    const { service, resolve, as } = setup();
    await expect(as(() => service.createUnowned({ name: 'Ana' }))).rejects.toBeInstanceOf(BadRequestException);
    expect(resolve).not.toHaveBeenCalled();
  });

  it.each(['abc', '123', '++++', '0'])('D6: un teléfono que no se puede normalizar (%s) responde 400 en vez de descartarse en silencio', async (phone) => {
    const { service, resolve, as } = setup();
    await expect(as(() => service.createUnowned({ name: 'Ana', phone, email: 'ana@correo.co' }))).rejects.toBeInstanceOf(BadRequestException);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('si la persona ya existía no toca nada más', async () => {
    const { service, resolve, prisma, as } = setup();
    resolve.mockResolvedValueOnce({ personId: 'p9', created: false });
    expect(await as(() => service.createUnowned({ name: 'Ana', phone: '3001112233' }))).toEqual({ personId: 'p9', created: false });
    expect(prisma.person.update).not.toHaveBeenCalled();
  });
});

describe('IdentityService.createManual (no regresión)', () => {
  it('sigue asignando como dueño al usuario que la crea cuando la persona es nueva', async () => {
    const { service, prisma } = setup();
    await TenantContext.run({ userId: 'user-7', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, () =>
      service.createManual({ name: 'Ana', phone: '3001112233' }),
    );
    expect(prisma.person.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { ownerId: 'user-7' } });
  });

  it('no cambia el dueño de una persona que ya existía', async () => {
    const { service, resolve, prisma } = setup();
    resolve.mockResolvedValueOnce({ personId: 'p9', created: false });
    await TenantContext.run({ userId: 'user-7', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, () =>
      service.createManual({ name: 'Ana', phone: '3001112233' }),
    );
    expect(prisma.person.update).not.toHaveBeenCalled();
  });
});
