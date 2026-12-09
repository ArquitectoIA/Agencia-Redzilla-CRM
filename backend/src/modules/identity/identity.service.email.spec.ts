import { ConflictException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IdentityService } from './identity.service.js';

function setup(other: object | null = null) {
  const prisma = {
    person: { count: vi.fn(async () => 1) },
    personIdentifier: { findFirst: vi.fn(async () => other), updateMany: vi.fn(() => 'retire'), upsert: vi.fn(() => 'upsert') },
    $transaction: vi.fn(async () => []),
  };
  const audit = { log: vi.fn() };
  const service = new IdentityService(prisma as never, {} as never, {} as never, audit as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'a1', role: 'MANAGER', isPlatformAdmin: false }, fn);
  return { prisma, service, as };
}

describe('IdentityService.setEmail', () => {
  it('guarda el correo en minúsculas y retira el anterior', async () => {
    const { service, prisma, as } = setup();
    expect(await as(() => service.setEmail('p1', ' Ana@Correo.CO '))).toEqual({ email: 'ana@correo.co' });
    expect(prisma.personIdentifier.updateMany.mock.calls[0][0].where).toMatchObject({ personId: 'p1', type: 'EMAIL', retiredAt: null, value: { not: 'ana@correo.co' } });
    expect(prisma.personIdentifier.upsert.mock.calls[0][0].create).toMatchObject({ accountId: 'a1', personId: 'p1', value: 'ana@correo.co', method: 'MANUAL' });
  });

  it('un correo vacío lo quita sin crear otro', async () => {
    const { service, prisma, as } = setup();
    expect(await as(() => service.setEmail('p1', ''))).toEqual({ email: null });
    expect(prisma.personIdentifier.upsert).not.toHaveBeenCalled();
    expect(prisma.personIdentifier.updateMany).toHaveBeenCalled();
  });

  it('no deja repetir el correo de otro contacto', async () => {
    const { service, prisma, as } = setup({ id: 'i9' });
    await expect(as(() => service.setEmail('p1', 'otro@correo.co'))).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
