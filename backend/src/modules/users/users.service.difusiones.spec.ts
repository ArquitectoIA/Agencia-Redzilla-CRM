import { TenantContext } from '../../common/context/tenant-context.js';
import { UsersService } from './users.service.js';

const scope = { userId: 'u-admin', accountId: 'acc', role: 'ADMIN' as const, isPlatformAdmin: false };

function setup(member: Record<string, unknown> | null) {
  const prisma = {
    membership: {
      findFirst: vi.fn().mockResolvedValue(member),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...member, ...data })),
    },
  };
  const audit = { log: vi.fn() };
  const service = new UsersService(prisma as never, {} as never, {} as never, audit as never);
  return { prisma, audit, service, update: (data: Record<string, unknown>) => TenantContext.run(scope, () => service.updateMember('m1', data)) };
}

describe('permiso para usar difusiones', () => {
  it('se le da a un gerente y queda en auditoría', async () => {
    const { prisma, audit, update } = setup({ id: 'm1', accountId: 'acc', role: 'MANAGER', canSendBroadcasts: false });
    await update({ canSendBroadcasts: true });
    expect(prisma.membership.findFirst).toHaveBeenCalledWith({ where: { id: 'm1', accountId: 'acc' } });
    expect(prisma.membership.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { canSendBroadcasts: true } });
    expect(audit.log).toHaveBeenCalledWith('member.updated', 'Membership', 'm1', { canSendBroadcasts: true });
  });

  it('no se le da a un observador, ni en el mismo cambio que lo vuelve observador', async () => {
    const viewer = setup({ id: 'm1', accountId: 'acc', role: 'VIEWER', canSendBroadcasts: false });
    await expect(viewer.update({ canSendBroadcasts: true })).rejects.toThrow('observador');
    expect(viewer.prisma.membership.update).not.toHaveBeenCalled();
    const advisor = setup({ id: 'm1', accountId: 'acc', role: 'ADVISOR', canSendBroadcasts: false });
    await expect(advisor.update({ canSendBroadcasts: true, role: 'VIEWER' })).rejects.toThrow('observador');
  });

  it('quien pasa a observador pierde el permiso', async () => {
    const { prisma, update } = setup({ id: 'm1', accountId: 'acc', role: 'ADVISOR', canSendBroadcasts: true });
    await update({ role: 'VIEWER' });
    expect(prisma.membership.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { role: 'VIEWER', canSendBroadcasts: false } });
  });

  it('quitarlo no toca el permiso de plantillas', async () => {
    const { prisma, update } = setup({ id: 'm1', accountId: 'acc', role: 'ADVISOR', canSendBroadcasts: true, canManageTemplates: true });
    await update({ canSendBroadcasts: false });
    expect(prisma.membership.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { canSendBroadcasts: false } });
  });

  it('la consulta del permiso solo mira al miembro activo de esa cuenta', async () => {
    const con = setup({ canSendBroadcasts: true });
    expect(await con.service.canSendBroadcasts('acc', 'u1')).toBe(true);
    expect(con.prisma.membership.findFirst).toHaveBeenCalledWith({ where: { accountId: 'acc', userId: 'u1', isActive: true }, select: { canSendBroadcasts: true } });
    expect(await setup({ canSendBroadcasts: false }).service.canSendBroadcasts('acc', 'u1')).toBe(false);
    expect(await setup(null).service.canSendBroadcasts('acc', 'u1')).toBe(false);
  });
});
