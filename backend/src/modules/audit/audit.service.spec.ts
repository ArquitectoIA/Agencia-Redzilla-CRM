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

describe('AuditService.logPlatform (G3)', () => {
  it('guarda quién lo hizo y NO la cuenta: es del panel interno y la auditoría de la cuenta no debe verlo', async () => {
    const create = vi.fn(async (_q: unknown) => ({}));
    await new AuditService({ auditLog: { create } } as never).logPlatform('op1', 'account.suspended', 'Account', 'a1', 'a1', { motivo: 'Contracargo' });
    expect(create).toHaveBeenCalledWith({ data: { accountId: null, actorId: 'op1', action: 'account.suspended', entity: 'Account', entityId: 'a1', diff: { motivo: 'Contracargo' } } });
  });
});

describe('AuditService.listTeam (G3)', () => {
  const build = () => {
    const findMany = vi.fn(async (_q: { where: { AND: unknown[] } }) => []);
    return { findMany, service: new AuditService({ auditLog: { findMany } } as never) };
  };

  it('sin filtros trae solo las acciones del equipo, lo más reciente primero', async () => {
    const { service, findMany } = build();
    await service.listTeam({ take: 31 });
    const q = findMany.mock.calls[0][0] as unknown as { where: { AND: { action: { in: string[] } }[] }; orderBy: unknown; take: number };
    expect(q.where.AND).toHaveLength(1);
    expect(q.where.AND[0].action.in).toContain('account.suspended');
    expect(q.where.AND[0].action.in).not.toContain('account.settings_updated');
    expect(q.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(q.take).toBe(31);
  });

  it('por cuenta mira accountId y también entityId (lo viejo no trae la cuenta)', async () => {
    const { service, findMany } = build();
    await service.listTeam({ take: 10, cuentaId: 'a1' });
    expect(findMany.mock.calls[0][0].where.AND[1]).toEqual({ OR: [{ accountId: 'a1' }, { entity: { in: ['Account', 'SupportGroup'] }, entityId: 'a1' }] });
  });

  it('por persona, fecha y tipo de acción', async () => {
    const { service, findMany } = build();
    const desde = new Date('2027-01-01T00:00:00Z');
    const hasta = new Date('2027-01-31T23:59:59Z');
    await service.listTeam({ take: 10, personaId: 'op1', desde, hasta, acciones: ['account.entered'] });
    const and = findMany.mock.calls[0][0].where.AND;
    expect(and[0]).toEqual({ action: { in: ['account.entered'] } });
    expect(and).toContainEqual({ actorId: 'op1' });
    expect(and).toContainEqual({ createdAt: { gte: desde, lte: hasta } });
  });

  it('con solo «desde» o solo «hasta» también filtra por fecha', async () => {
    const { service, findMany } = build();
    const d = new Date('2027-01-01T00:00:00Z');
    await service.listTeam({ take: 10, desde: d });
    await service.listTeam({ take: 10, hasta: d });
    expect(findMany.mock.calls[0][0].where.AND).toContainEqual({ createdAt: { gte: d } });
    expect(findMany.mock.calls[1][0].where.AND).toContainEqual({ createdAt: { lte: d } });
  });

  it('para seguir en la página siguiente usa fecha e id, sin saltarse las que comparten el mismo instante', async () => {
    const { service, findMany } = build();
    const at = new Date('2027-01-10T15:00:00Z');
    await service.listTeam({ take: 10, despuesDe: { at, id: 'x9' } });
    expect(findMany.mock.calls[0][0].where.AND).toContainEqual({ OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: 'x9' } }] });
  });
});
