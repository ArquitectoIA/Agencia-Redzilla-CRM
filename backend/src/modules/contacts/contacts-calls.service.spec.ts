import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ContactsCallsService, createCallSchema } from './contacts-calls.service.js';

function setup(role: 'MANAGER' | 'ADVISOR' = 'ADVISOR', existing: object | null = { id: 'c1', userId: 'otro' }) {
  const prisma = { personCall: { create: vi.fn(async ({ data }: { data: object }) => ({ id: 'c1', ...data })), findFirst: vi.fn(async () => existing), delete: vi.fn(async () => ({})), findMany: vi.fn(async () => []), update: vi.fn(async ({ data }: { data: object }) => ({ id: 'c1', ...data })) } };
  const service = new ContactsCallsService(prisma as never, { log: vi.fn() } as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'a1', role, isPlatformAdmin: false }, fn);
  return { prisma, service, as };
}

describe('ContactsCallsService', () => {
  it('registra la llamada a nombre de quien la hizo, con su duración si contestaron', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.create('p1', { direction: 'OUTBOUND', outcome: 'ANSWERED', durationSec: 120, notes: 'Quiere cotización' }));
    expect(prisma.personCall.create.mock.calls[0][0].data).toMatchObject({ accountId: 'a1', personId: 'p1', userId: 'u1', outcome: 'ANSWERED', durationSec: 120, notes: 'Quiere cotización' });
  });

  it('una llamada sin respuesta no guarda duración', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.create('p1', { direction: 'OUTBOUND', outcome: 'NO_ANSWER', durationSec: 50 }));
    expect(prisma.personCall.create.mock.calls[0][0].data.durationSec).toBeUndefined();
  });

  it('no acepta llamadas del futuro', async () => {
    const { service, as } = setup();
    await expect(as(() => service.create('p1', { direction: 'OUTBOUND', outcome: 'ANSWERED', calledAt: new Date(Date.now() + 3600_000).toISOString() }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un asesor no quita la llamada de otro; quien gestiona sí', async () => {
    const a = setup('ADVISOR');
    await expect(a.as(() => a.service.remove('p1', 'c1'))).rejects.toBeInstanceOf(ForbiddenException);
    const m = setup('MANAGER');
    await m.as(() => m.service.remove('p1', 'c1'));
    expect(m.prisma.personCall.delete).toHaveBeenCalled();
    const n = setup('MANAGER', null);
    await expect(n.as(() => n.service.remove('p1', 'zz'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('al marcar se registra como iniciada, y dos toques seguidos son una sola llamada', async () => {
    const { service, prisma, as } = setup('ADVISOR', null);
    await as(() => service.create('p1', { direction: 'OUTBOUND', outcome: 'STARTED' }));
    expect(prisma.personCall.create).toHaveBeenCalledTimes(1);
    prisma.personCall.findFirst.mockResolvedValueOnce({ id: 'ya', userId: 'u1', outcome: 'STARTED' } as never);
    const r = await as(() => service.create('p1', { direction: 'OUTBOUND', outcome: 'STARTED' }));
    expect(r).toMatchObject({ id: 'ya' });
    expect(prisma.personCall.create).toHaveBeenCalledTimes(1);
  });

  it('completar una llamada guarda el resultado; sin respuesta no queda duración', async () => {
    const { service, prisma, as } = setup('ADVISOR', { id: 'c1', userId: 'u1' });
    await as(() => service.update('p1', 'c1', { outcome: 'NO_ANSWER', durationSec: 30, notes: 'Insistir mañana' }));
    expect(prisma.personCall.update.mock.calls[0][0].data).toEqual({ outcome: 'NO_ANSWER', durationSec: null, notes: 'Insistir mañana' });
    const otro = setup('ADVISOR');
    await expect(otro.as(() => otro.service.update('p1', 'c1', { outcome: 'ANSWERED' }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('el formato rechaza resultados inventados', () => {
    expect(createCallSchema.safeParse({ outcome: 'ANSWERED' }).success).toBe(true);
    expect(createCallSchema.safeParse({ outcome: 'XX' }).success).toBe(false);
  });
});
