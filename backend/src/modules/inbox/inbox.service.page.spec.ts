import { NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

function setup(rows: { id: string }[] = []) {
  const findMany = vi.fn(async (_args: Record<string, unknown>) => rows);
  const findFirst = vi.fn(async (_args: Record<string, unknown>) => (rows[0] as unknown) ?? null);
  const prisma = { conversation: { findMany, findFirst } };
  const service = new InboxService(prisma as never, {} as never, {} as never, {} as never);
  const as = <T>(accountId: string, fn: () => Promise<T>, role: 'VIEWER' | 'ADVISOR' = 'VIEWER') =>
    TenantContext.run({ userId: 'user-1', accountId, role, isPlatformAdmin: false }, fn);
  return { service, findMany, findFirst, as };
}
const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}` }));
const argsOf = (mock: ReturnType<typeof vi.fn>, call = 0) => mock.mock.calls[call][0] as Record<string, any>;

describe('InboxService.listPage (E5, E6, E9)', () => {
  it('E9: filtra siempre por la cuenta del contexto', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany).where).toMatchObject({ accountId: 'acc-1' });
    await as('acc-2', () => service.listPage({}));
    expect(argsOf(findMany, 1).where).toMatchObject({ accountId: 'acc-2' });
  });

  it('E5: orden estable por último mensaje e id, sin la prioridad interna de la bandeja', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ take: 10 }));
    const args = argsOf(findMany);
    expect(args.orderBy).toEqual([{ lastMessageAt: 'desc' }, { id: 'desc' }]);
    expect(JSON.stringify(args.orderBy)).not.toContain('priority');
    expect(args.take).toBe(11);
  });

  it('E5: 50 por defecto y nunca más de 100', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany).take).toBe(51);
    await as('acc-1', () => service.listPage({ take: 5000 }));
    expect(argsOf(findMany, 1).take).toBe(101);
  });

  it('E5: con más filas que la página devuelve solo la página y el cursor es el último id devuelto', async () => {
    const { service, as } = setup(rowsOf(4));
    const page = await as('acc-1', () => service.listPage({ take: 3 }));
    expect(page.items.map((r) => r.id)).toEqual(['c1', 'c2', 'c3']);
    expect(page.nextCursor).toBe('c3');
  });

  it('E5: en la última página no hay cursor', async () => {
    const { service, as } = setup(rowsOf(2));
    const page = await as('acc-1', () => service.listPage({ take: 3 }));
    expect(page.nextCursor).toBeNull();
  });

  it('E5: con cursor continúa después de esa fila', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ cursor: 'c3' }));
    expect(argsOf(findMany)).toMatchObject({ cursor: { id: 'c3' }, skip: 1 });
  });

  it('E6: filtra por estado y por persona, sin perder el filtro de cuenta', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ status: 'RESOLVED', personId: 'p9' }));
    expect(argsOf(findMany).where).toEqual({ accountId: 'acc-1', status: 'RESOLVED', personId: 'p9' });
  });

  it('un asesor sigue viendo solo lo asignado a él', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}), 'ADVISOR');
    expect(argsOf(findMany).where).toMatchObject({ accountId: 'acc-1', assigneeId: 'user-1' });
  });

  it('trae solo lo necesario: sin mensajes, vista previa, resumen ni datos del canal', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    const { select } = argsOf(findMany);
    expect(Object.keys(select).sort()).toEqual(['channel', 'createdAt', 'id', 'lastInboundAt', 'lastMessageAt', 'personId', 'status']);
    expect(select.channel).toEqual({ select: { type: true } });
  });
});

describe('InboxService.findOne (E7, E9)', () => {
  it('E7/E9: busca por id dentro de la cuenta del contexto', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.findOne('c1'));
    expect(argsOf(findFirst).where).toEqual({ id: 'c1', accountId: 'acc-1' });
  });

  it('E7: si no existe en esa cuenta responde 404', async () => {
    const { service, as } = setup([]);
    await expect(as('acc-2', () => service.findOne('c1'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un asesor no ve conversaciones ajenas', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.findOne('c1'), 'ADVISOR');
    expect(argsOf(findFirst).where).toEqual({ id: 'c1', accountId: 'acc-1', assigneeId: 'user-1' });
  });
});

describe('InboxService.list (E13: no cambia)', () => {
  it('el listado de la bandeja sigue ordenado por prioridad y con sus datos completos', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.list({ view: 'all' }));
    const args = argsOf(findMany);
    expect(args.take).toBe(41);
    expect(args.orderBy).toEqual([{ priority: 'desc' }, { lastMessageAt: 'desc' }, { id: 'desc' }]);
    expect(args.include).toBeDefined();
  });
});
