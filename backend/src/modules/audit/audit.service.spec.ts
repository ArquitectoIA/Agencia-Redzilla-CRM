import { describe, expect, it, vi } from 'vitest';
import { AuditService } from './audit.service.js';

const maybe = vi.hoisted(() => vi.fn((): unknown => undefined));
vi.mock('../../common/context/tenant-context.js', () => ({ TenantContext: { maybe } }));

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

describe('quién actuó (G2)', () => {
  const nuevo = () => {
    const prisma = { auditLog: { create: vi.fn(async (_a: { data: Record<string, unknown> }) => ({})) } };
    return { prisma, svc: new AuditService(prisma as never) };
  };

  it('con una persona en sesión queda como persona', async () => {
    maybe.mockReturnValueOnce({ accountId: 'a1', userId: 'u1' });
    const { prisma, svc } = nuevo();
    await svc.log('person.updated', 'Person', 'p1');
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ accountId: 'a1', actorId: 'u1', actorKind: 'USER' });
  });

  it('sin sesión y sin autor queda como automático', async () => {
    const { prisma, svc } = nuevo();
    await svc.logFor('a1', null, 'broadcast.canceled', 'Broadcast', 'b1');
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ accountId: 'a1', actorId: null, actorKind: 'AUTOMATION' });
  });

  it('un flujo anota la cuenta, su tipo y el flujo que lo originó', async () => {
    const { prisma, svc } = nuevo();
    await svc.logFor('a1', null, 'person.tag.added', 'Person', 'p1', { tag: 'VIP' }, { kind: 'AUTOMATION', sourceId: 'f1', sourceName: 'Bienvenida' });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ actorKind: 'AUTOMATION', sourceId: 'f1', sourceName: 'Bienvenida' });
  });

  it('log() sin sesión y sin origen queda como automático', async () => {
    const { prisma, svc } = nuevo();
    await svc.log('x.y', 'Z', 'z1');
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ actorKind: 'AUTOMATION' });
  });

  it('la IA queda como IA y sin autor', async () => {
    const { prisma, svc } = nuevo();
    await svc.logFor('a1', null, 'person.tag.added', 'Person', 'p1', { tag: 'VIP' }, { kind: 'AI' });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ actorId: null, actorKind: 'AI' });
  });

  it('lo del equipo de la plataforma queda aparte (PLATFORM)', async () => {
    const { prisma, svc } = nuevo();
    await svc.logPlatform('staff1', 'account.suspended', 'Account', 'a1', 'a1');
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ actorKind: 'PLATFORM' });
  });
});

describe('AuditService.listForAccount', () => {
  const fila = (id: string, at: string, extra: Record<string, unknown> = {}) => ({
    id, accountId: 'a1', actorId: 'u1', actorKind: 'USER', sourceId: null, sourceName: null, action: 'person.tag.added', entity: 'Person', entityId: 'p1',
    diff: { tag: 'VIP' }, createdAt: new Date(at), ...extra,
  });
  const nuevo = (filas: unknown[] = []) => {
    const prisma = {
      auditLog: { findMany: vi.fn(async (_q: { where: Record<string, unknown>; take: number }) => filas) },
      user: { findMany: vi.fn(async () => [{ id: 'u1', name: 'Ana' }]) },
    };
    return { prisma, svc: new AuditService(prisma as never) };
  };

  it('siempre filtra por la cuenta y deja fuera lo del equipo de la plataforma', async () => {
    const { prisma, svc } = nuevo();
    await svc.listForAccount('a1', {});
    const q = prisma.auditLog.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ accountId: 'a1', actorKind: { not: 'PLATFORM' } });
  });

  it('filtra por persona, tipo de quién y fechas', async () => {
    const { prisma, svc } = nuevo();
    await svc.listForAccount('a1', { actorId: 'u9', kind: 'AI', from: new Date('2027-01-01T00:00:00Z'), to: new Date('2027-01-31T23:59:59Z') });
    const w = prisma.auditLog.findMany.mock.calls[0][0].where;
    expect(w).toMatchObject({ accountId: 'a1', actorId: 'u9', actorKind: 'AI' });
    expect(w.createdAt).toEqual({ gte: new Date('2027-01-01T00:00:00Z'), lte: new Date('2027-01-31T23:59:59Z') });
  });

  it('filtra por tipo de acción con los prefijos de la categoría', async () => {
    const { prisma, svc } = nuevo();
    await svc.listForAccount('a1', { type: 'etiquetas' });
    const w = prisma.auditLog.findMany.mock.calls[0][0].where as { AND: { OR: unknown[] }[] };
    expect(JSON.stringify(w)).toContain('"startsWith":"person.tag."');
  });

  it('Contactos no se queda con lo de otra categoría anterior (etiquetas, cobros) ni Cuenta con el plan', async () => {
    const { prisma, svc } = nuevo();
    await svc.listForAccount('a1', { type: 'contactos' });
    const c = JSON.stringify(prisma.auditLog.findMany.mock.calls[0][0].where);
    expect(c).toContain('"NOT":{"OR":[');
    for (const p of ['person.tag.', 'person.plan.', 'person.payment.']) expect(c).toContain(`"startsWith":"${p}"`);
    await svc.listForAccount('a1', { type: 'cuenta' });
    const u = JSON.stringify(prisma.auditLog.findMany.mock.calls[1][0].where);
    expect(u).toContain('"startsWith":"account."');
    expect(u).toContain('"NOT":{"OR":[');
    for (const p of ['account.plan', 'account.subscription']) expect(u).toContain(`"startsWith":"${p}"`);
  });

  it('el límite «hasta» incluye lo hecho en ese mismo instante', async () => {
    const { prisma, svc } = nuevo();
    const to = new Date('2027-01-31T23:59:59.999Z');
    await svc.listForAccount('a1', { to });
    expect(prisma.auditLog.findMany.mock.calls[0][0].where.createdAt).toEqual({ lte: to });
  });

  it('pide una de más para saber si hay otra página y devuelve el cursor', async () => {
    const filas = [fila('c', '2027-01-03T10:00:00Z'), fila('b', '2027-01-02T10:00:00Z'), fila('a', '2027-01-01T10:00:00Z')];
    const { prisma, svc } = nuevo(filas);
    const res = await svc.listForAccount('a1', { take: 2 });
    expect(prisma.auditLog.findMany.mock.calls[0][0].take).toBe(3);
    expect(res.items.map((i) => i.id)).toEqual(['c', 'b']);
    expect(res.nextCursor).toBeTruthy();
    const { prisma: p2, svc: s2 } = nuevo([]);
    await s2.listForAccount('a1', { take: 2, cursor: res.nextCursor! });
    expect(JSON.stringify(p2.auditLog.findMany.mock.calls[0][0].where)).toContain('2027-01-02T10:00:00.000Z');
  });

  it('un cursor mal hecho se ignora en vez de romper', async () => {
    const { svc } = nuevo([]);
    await expect(svc.listForAccount('a1', { cursor: '%%%no%%%' })).resolves.toMatchObject({ items: [], nextCursor: null });
  });

  it('pone el nombre de la persona, y nombra «IA», «Redzy» (con quién aprobó) y el flujo automático', async () => {
    const filas = [
      fila('1', '2027-01-03T10:00:00Z'),
      fila('2', '2027-01-03T09:00:00Z', { actorId: null, actorKind: 'AI' }),
      fila('3', '2027-01-03T08:00:00Z', { action: 'redzy.action.executed', entity: 'Redzy', diff: { type: 'TAG_CONTACTS', changed: 4, title: 'Etiquetar con «Interesados»' }, actorKind: 'REDZY' }),
      fila('4', '2027-01-03T07:00:00Z', { actorId: null, actorKind: 'AUTOMATION', sourceId: 'f1', sourceName: 'Bienvenida' }),
    ];
    const { svc } = nuevo(filas);
    const { items } = await svc.listForAccount('a1', {});
    expect(items[0]).toMatchObject({ actor: { kind: 'USER', name: 'Ana' }, source: null });
    expect(items[1].actor).toMatchObject({ kind: 'AI', name: 'La IA' });
    expect(items[2].actor).toMatchObject({ kind: 'REDZY', name: 'Redzy', approvedBy: 'Ana' });
    expect(items[3]).toMatchObject({ actor: { kind: 'AUTOMATION', name: 'Automático' }, source: { id: 'f1', name: 'Bienvenida' } });
  });

  it('nunca devuelve el diff en crudo', async () => {
    const { svc } = nuevo([fila('1', '2027-01-03T10:00:00Z', { diff: { tag: 'VIP', secreto: 'xx' } })]);
    const { items } = await svc.listForAccount('a1', {});
    expect(JSON.stringify(items)).not.toContain('secreto');
    expect(items[0]).not.toHaveProperty('diff');
  });
});
