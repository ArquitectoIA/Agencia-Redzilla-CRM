import { describe, expect, it, vi } from 'vitest';
import { UsersService } from './users.service.js';

describe('administradores de plataforma (A7)', () => {
  it('devuelve solo a quienes son de la plataforma, sin filtrar por cuenta', async () => {
    const prisma = { user: { findMany: vi.fn().mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]) } };
    const service = new UsersService(prisma as never, {} as never, {} as never, {} as never);
    expect(await service.platformAdminIds()).toEqual(['p1', 'p2']);
    expect(prisma.user.findMany).toHaveBeenCalledWith({ where: { isPlatformAdmin: true }, select: { id: true } });
  });
});
