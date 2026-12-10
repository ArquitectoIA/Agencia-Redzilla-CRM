import { ForbiddenException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { IdentityService } from './identity.service.js';

function setup(role: 'MANAGER' | 'VIEWER' = 'MANAGER') {
  const prisma = {
    person: { count: vi.fn(async () => 1), findFirst: vi.fn(async () => ({ name: 'Laura' })) },
    personNote: {
      create: vi.fn(async ({ data }: { data: object }) => ({ id: 'n1', ...data })),
      updateMany: vi.fn(() => 'unpin'),
      update: vi.fn(() => 'pin'),
      findFirst: vi.fn(async () => ({ id: 'n1' })),
    },
    membership: { findMany: vi.fn(async () => [{ userId: 'u2' }]) },
    user: { findUnique: vi.fn(async () => ({ name: 'Ana' })) },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  };
  const events = { publish: vi.fn(async () => ({})) };
  const service = new IdentityService(prisma as never, events as never, {} as never, { log: vi.fn() } as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'a1', role, isPlatformAdmin: false }, fn);
  return { prisma, events, service, as };
}

describe('Observaciones: menciones', () => {
  it('avisa a los mencionados activos, sin contar a quien escribe', async () => {
    const { service, prisma, events, as } = setup();
    await as(() => service.addNote('p1', 'Llamar a @Carlos mañana', false, undefined, ['u2', 'u1', 'u2']));
    expect(prisma.membership.findMany.mock.calls[0][0].where).toMatchObject({ accountId: 'a1', userId: { in: ['u2'] }, isActive: true, role: { not: 'VIEWER' } });
    expect(events.publish).toHaveBeenCalledWith('a1', 'person.mentioned', expect.objectContaining({ personId: 'p1', noteId: 'n1', mentionedUserIds: ['u2'], authorName: 'Ana', personName: 'Laura' }));
  });

  it('sin menciones no publica nada, y un fallo al avisar no impide guardar la nota', async () => {
    const { service, events, as } = setup();
    await as(() => service.addNote('p1', 'Nota simple'));
    expect(events.publish).not.toHaveBeenCalled();
    events.publish.mockRejectedValueOnce(new Error('boom'));
    await expect(as(() => service.addNote('p1', 'Hola @Carlos', false, undefined, ['u2']))).resolves.toMatchObject({ id: 'n1' });
  });
});

describe('Observaciones: fijar', () => {
  it('al fijar una, las demás se sueltan', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.setNotePinned('p1', 'n1', true));
    expect(prisma.personNote.updateMany.mock.calls[0][0]).toMatchObject({ where: { personId: 'p1', pinned: true, id: { not: 'n1' } }, data: { pinned: false } });
    expect(prisma.personNote.update.mock.calls[0][0]).toMatchObject({ where: { id: 'n1' }, data: { pinned: true } });
  });

  it('soltar no toca las demás, y el observador no puede fijar', async () => {
    const { service, prisma, as } = setup();
    await as(() => service.setNotePinned('p1', 'n1', false));
    expect(prisma.personNote.updateMany).not.toHaveBeenCalled();
    const viewer = setup('VIEWER');
    await expect(viewer.as(() => viewer.service.setNotePinned('p1', 'n1', true))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
