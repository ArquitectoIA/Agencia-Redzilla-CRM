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
  return { prisma, audit, update: (data: Record<string, unknown>) => TenantContext.run(scope, () => service.updateMember('m1', data)) };
}

describe('permiso para gestionar plantillas', () => {
  it('se le da a un asesor y queda en auditoría', async () => {
    const { prisma, audit, update } = setup({ id: 'm1', accountId: 'acc', role: 'ADVISOR', canManageTemplates: false });
    await update({ canManageTemplates: true });
    expect(prisma.membership.findFirst).toHaveBeenCalledWith({ where: { id: 'm1', accountId: 'acc' } });
    expect(prisma.membership.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { canManageTemplates: true } });
    expect(audit.log).toHaveBeenCalledWith('member.updated', 'Membership', 'm1', { canManageTemplates: true });
  });

  it('no se le puede dar a un observador', async () => {
    const { prisma, update } = setup({ id: 'm1', accountId: 'acc', role: 'VIEWER', canManageTemplates: false });
    await expect(update({ canManageTemplates: true })).rejects.toThrow('observador');
    expect(prisma.membership.update).not.toHaveBeenCalled();
  });

  it('ni dárselo y pasarlo a observador en el mismo cambio', async () => {
    const { update } = setup({ id: 'm1', accountId: 'acc', role: 'ADVISOR', canManageTemplates: false });
    await expect(update({ canManageTemplates: true, role: 'VIEWER' })).rejects.toThrow('observador');
  });

  it('quien pasa a observador lo pierde', async () => {
    const { prisma, update } = setup({ id: 'm1', accountId: 'acc', role: 'ADVISOR', canManageTemplates: true });
    await update({ role: 'VIEWER' });
    expect(prisma.membership.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { role: 'VIEWER', canManageTemplates: false } });
  });

  it('un miembro de otra empresa no existe', async () => {
    const { update } = setup(null);
    await expect(update({ canManageTemplates: true })).rejects.toThrow('Miembro no encontrado');
  });
});
