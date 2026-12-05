import { ConflictException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { MemberChangeGuards } from './member-change-guards.js';
import { UsersService } from './users.service.js';

const scope = { userId: 'u-admin', accountId: 'acc', role: 'ADMIN' as const, isPlatformAdmin: false };

function setup(blocker: string | null) {
  const member = { id: 'm1', accountId: 'acc', userId: 'u1', role: 'ADVISOR', canSendBroadcasts: true, canManageTemplates: false };
  const prisma = { membership: { findFirst: vi.fn().mockResolvedValue(member), update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...member, ...data })) } };
  const audit = { log: vi.fn() };
  const guards = new MemberChangeGuards();
  guards.registerRoleGuard({ blocksRoleChange: vi.fn(async () => blocker) });
  const service = new UsersService(prisma as never, {} as never, {} as never, audit as never, guards);
  return { prisma, audit, guards, update: (data: Record<string, unknown>) => TenantContext.run(scope, () => service.updateMember('m1', data)) };
}

describe('cambio de cargo con difusiones en curso (R43)', () => {
  it('si un módulo se opone, responde 409 con su mensaje, no cambia nada y no audita', async () => {
    const { prisma, audit, update } = setup('No se puede cambiar el cargo: tiene 2 difusiones programadas o enviándose.');
    const error = await update({ role: 'MANAGER' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getStatus()).toBe(409);
    expect((error as ConflictException).message).toContain('2 difusiones');
    expect(prisma.membership.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('sin oposición, el cambio de cargo pasa', async () => {
    const { prisma, update } = setup(null);
    await update({ role: 'MANAGER' });
    expect(prisma.membership.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { role: 'MANAGER' } });
  });

  it('solo se pregunta al cambiar el cargo: quitar el permiso, desactivar o repetir el mismo cargo no se bloquean', async () => {
    const { prisma, update } = setup('bloqueado');
    await update({ canSendBroadcasts: false });
    await update({ isActive: false });
    await update({ role: 'ADVISOR' });
    expect(prisma.membership.update).toHaveBeenCalledTimes(3);
  });

  it('la pregunta lleva la cuenta y la persona del miembro', async () => {
    const { guards, update } = setup(null);
    const spy = vi.spyOn(guards, 'roleChangeBlocker');
    await update({ role: 'MANAGER' });
    expect(spy).toHaveBeenCalledWith('acc', 'u1');
  });
});
