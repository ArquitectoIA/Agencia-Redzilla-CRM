import { NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PipelineService } from './pipeline.service.js';

function setup(rows: { id: string }[] = []) {
  const findMany = vi.fn(async (_args: Record<string, unknown>) => rows);
  const findFirst = vi.fn(async (_args: Record<string, unknown>) => (rows[0] as unknown) ?? null);
  const prisma = { opportunity: { findMany, findFirst } };
  const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
  const as = <T>(accountId: string, fn: () => Promise<T>, role: 'VIEWER' | 'ADVISOR' = 'VIEWER') =>
    TenantContext.run({ userId: 'user-1', accountId, role, isPlatformAdmin: false }, fn);
  return { service, findMany, findFirst, as };
}
const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${i + 1}` }));
const argsOf = (mock: ReturnType<typeof vi.fn>, call = 0) => mock.mock.calls[call][0] as Record<string, any>;

describe('PipelineService.listPage (E1, E2, E9)', () => {
  it('E9: filtra siempre por la cuenta del contexto', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany).where).toMatchObject({ accountId: 'acc-1' });
    await as('acc-2', () => service.listPage({}));
    expect(argsOf(findMany, 1).where).toMatchObject({ accountId: 'acc-2' });
  });

  it('E1: orden estable por actualización e id, y pide una fila de más para saber si hay otra página', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ take: 10 }));
    const args = argsOf(findMany);
    expect(args.orderBy).toEqual([{ updatedAt: 'desc' }, { id: 'desc' }]);
    expect(args.take).toBe(11);
  });

  it('E1: 50 por defecto y nunca más de 100', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany).take).toBe(51);
    await as('acc-1', () => service.listPage({ take: 5000 }));
    expect(argsOf(findMany, 1).take).toBe(101);
  });

  it('E1: con más filas que la página devuelve solo la página y el cursor es el último id devuelto', async () => {
    const { service, as } = setup(rowsOf(4));
    const page = await as('acc-1', () => service.listPage({ take: 3 }));
    expect(page.items.map((r) => r.id)).toEqual(['o1', 'o2', 'o3']);
    expect(page.nextCursor).toBe('o3');
  });

  it('E1: en la última página no hay cursor', async () => {
    const { service, as } = setup(rowsOf(3));
    const page = await as('acc-1', () => service.listPage({ take: 3 }));
    expect(page.items).toHaveLength(3);
    expect(page.nextCursor).toBeNull();
  });

  it('E1: con cursor continúa después de esa fila', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ cursor: 'o3' }));
    expect(argsOf(findMany)).toMatchObject({ cursor: { id: 'o3' }, skip: 1 });
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany, 1)).not.toHaveProperty('cursor');
  });

  it('E2: filtra por tipo de etapa y por persona, sin perder el filtro de cuenta', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({ kind: 'WON', personId: 'p9' }));
    expect(argsOf(findMany).where).toEqual({ accountId: 'acc-1', stage: { kind: 'WON' }, personId: 'p9' });
  });

  it('un asesor sigue viendo solo lo suyo', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}), 'ADVISOR');
    expect(argsOf(findMany).where).toMatchObject({ accountId: 'acc-1', ownerId: 'user-1' });
  });

  it('trae solo lo necesario de la etapa', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.listPage({}));
    expect(argsOf(findMany).include).toEqual({ stage: { select: { id: true, name: true, kind: true } } });
  });
});

describe('PipelineService.findOne (E3, E9)', () => {
  it('E3/E9: busca por id dentro de la cuenta del contexto', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.findOne('o1'));
    expect(argsOf(findFirst).where).toEqual({ id: 'o1', accountId: 'acc-1' });
  });

  it('E3: si no existe en esa cuenta responde 404', async () => {
    const { service, as } = setup([]);
    await expect(as('acc-2', () => service.findOne('o1'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un asesor no ve oportunidades ajenas', async () => {
    const { service, findFirst, as } = setup(rowsOf(1));
    await as('acc-1', () => service.findOne('o1'), 'ADVISOR');
    expect(argsOf(findFirst).where).toEqual({ id: 'o1', accountId: 'acc-1', ownerId: 'user-1' });
  });
});

describe('PipelineService.list (E13: no cambia)', () => {
  it('el listado de la pantalla sigue limitado a 200, ordenado por actualización y filtrado por cuenta', async () => {
    const { service, findMany, as } = setup();
    await as('acc-1', () => service.list({ status: 'open' }));
    const args = argsOf(findMany);
    expect(args.take).toBe(200);
    expect(args.orderBy).toEqual({ updatedAt: 'desc' });
    expect(args.where).toMatchObject({ accountId: 'acc-1', stage: { kind: 'OPEN' } });
    expect(args.include).toEqual({ stage: true, person: { select: { id: true, name: true } } });
  });
});
