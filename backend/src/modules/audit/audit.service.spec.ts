import { describe, expect, it, vi } from 'vitest';
import { AuditService } from './audit.service.js';

describe('AuditService.listForPerson', () => {
  it('trae solo lo de esa cuenta y esa persona (su ficha y los movimientos de sus oportunidades), lo más reciente primero', async () => {
    const prisma = { auditLog: { findMany: vi.fn(async (_q: { where: unknown }) => []) } };
    await new AuditService(prisma as never).listForPerson('a1', 'p1', ['o1', 'o2'], 50);
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      where: { accountId: 'a1', OR: [{ entity: 'Person', entityId: 'p1' }, { entity: 'Opportunity', entityId: { in: ['o1', 'o2'] } }] },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  });

  it('sin oportunidades solo busca lo de la ficha', async () => {
    const prisma = { auditLog: { findMany: vi.fn(async (_q: { where: unknown }) => []) } };
    await new AuditService(prisma as never).listForPerson('a1', 'p1');
    expect(prisma.auditLog.findMany.mock.calls[0][0].where).toEqual({ accountId: 'a1', OR: [{ entity: 'Person', entityId: 'p1' }] });
  });
});
