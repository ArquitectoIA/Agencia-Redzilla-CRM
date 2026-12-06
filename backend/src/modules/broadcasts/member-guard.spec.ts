import { MemberChangeGuards } from '../users/member-change-guards.js';
import { BroadcastsMemberGuard } from './member-guard.service.js';

function build(count: number) {
  const prisma = { broadcast: { count: vi.fn(async () => count) } };
  const guards = new MemberChangeGuards();
  const guard = new BroadcastsMemberGuard(prisma as never, guards);
  return { prisma, guards, guard };
}

describe('difusiones: guarda del cambio de cargo (R43)', () => {
  it('se anota en users al arrancar y responde por su servicio', async () => {
    const { guards, guard } = build(3);
    guard.onModuleInit();
    expect(await guards.roleChangeBlocker('acc', 'u1')).toContain('3 difusiones programadas o enviándose');
  });

  it('cuenta solo las programadas o enviándose de esa persona en esa cuenta', async () => {
    const { prisma, guard } = build(1);
    expect(await guard.blocksRoleChange('acc', 'u1')).toContain('1 difusión programada o enviándose');
    expect(prisma.broadcast.count).toHaveBeenCalledWith({ where: { accountId: 'acc', createdById: 'u1', status: { in: ['SCHEDULED', 'SENDING'] } } });
  });

  it('sin difusiones en curso no se opone', async () => {
    expect(await build(0).guard.blocksRoleChange('acc', 'u1')).toBeNull();
  });
});
