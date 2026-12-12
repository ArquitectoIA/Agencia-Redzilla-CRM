import { UsersService } from './users.service.js';

describe('UsersService.miembrosActivos', () => {
  it('devuelve solo a las personas activas de esa cuenta, con su rol', async () => {
    const findMany = vi.fn().mockResolvedValue([{ userId: 'u1', role: 'ADVISOR' }, { userId: 'u2', role: 'MANAGER' }]);
    const service = new UsersService({ membership: { findMany } } as never, {} as never, {} as never, {} as never);
    expect(await service.miembrosActivos('acc-1')).toEqual([{ userId: 'u1', role: 'ADVISOR' }, { userId: 'u2', role: 'MANAGER' }]);
    expect(findMany.mock.calls[0]![0].where).toEqual({ accountId: 'acc-1', isActive: true });
  });
});
