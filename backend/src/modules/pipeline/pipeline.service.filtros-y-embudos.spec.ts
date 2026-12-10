import { TenantContext } from '../../common/context/tenant-context.js';
import { PipelineService } from './pipeline.service.js';

const dueno = { userId: 'u1', accountId: 'acc-1', role: 'OWNER' as const, isPlatformAdmin: false };

/** Tablero con filtros del chat y varios embudos: lo que cambia en el servidor al filtrar, crear y borrar embudos. */
describe('PipelineService: filtros del tablero', () => {
  it('canal y fechas del chat se resuelven primero en las conversaciones y limitan las oportunidades a esos chats', async () => {
    const convFindMany = vi.fn(async (_args: Record<string, unknown>) => [{ id: 'c1' }]);
    const oppFindMany = vi.fn(async (_args: Record<string, unknown>) => []);
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'pl1', stages: [] })) },
      opportunity: { findMany: oppFindMany },
      conversation: { findMany: convFindMany },
      personIdentifier: { findMany: vi.fn(async () => []) },
    };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await TenantContext.run(dueno, () => service.board({ channel: 'WHATSAPP', interactionTo: '2026-12-01T00:00:00.000Z', seenFrom: '2026-11-01T00:00:00.000Z' }));
    const conv = convFindMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(conv.where).toMatchObject({ accountId: 'acc-1', channel: { type: 'WHATSAPP' }, lastMessageAt: { lte: new Date('2026-12-01T00:00:00.000Z') }, lastInboundAt: { gte: new Date('2026-11-01T00:00:00.000Z') } });
    const opp = oppFindMany.mock.calls[0]![0] as { where: { AND: unknown[] } };
    expect(opp.where.AND).toContainEqual({ conversationId: { in: ['c1'] } });
  });

  it('sin filtros del chat no consulta conversaciones para filtrar', async () => {
    const convFindMany = vi.fn(async () => []);
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'pl1', stages: [] })) },
      opportunity: { findMany: vi.fn(async () => []) },
      conversation: { findMany: convFindMany },
      personIdentifier: { findMany: vi.fn(async () => []) },
    };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await TenantContext.run(dueno, () => service.board({ search: 'ana' }));
    expect(convFindMany).not.toHaveBeenCalled();
  });
});

describe('PipelineService: varios embudos', () => {
  const lista = vi.fn(async () => []);

  it('el embudo nuevo nace con las etapas por defecto en la cuenta de quien lo crea', async () => {
    const createMany = vi.fn(async (_args: { data: { accountId: string; pipelineId: string; position: number }[] }) => ({ count: 6 }));
    const prisma = { pipeline: { create: vi.fn(async () => ({ id: 'nuevo' })), findMany: lista }, stage: { createMany } };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await TenantContext.run(dueno, () => service.createPipeline('Postventa'));
    expect(prisma.pipeline.create).toHaveBeenCalledWith({ data: { accountId: 'acc-1', name: 'Postventa' } });
    const data = createMany.mock.calls[0]![0].data;
    expect(data).toHaveLength(6);
    expect(data.every((s) => s.accountId === 'acc-1' && s.pipelineId === 'nuevo')).toBe(true);
  });

  it('no se borra el embudo principal', async () => {
    const prisma = { pipeline: { findFirst: vi.fn(async () => ({ id: 'p', isDefault: true })) } };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await expect(TenantContext.run(dueno, () => service.deletePipeline('p'))).rejects.toThrow(/principal/);
  });

  it('no se borra un embudo que todavía tiene oportunidades', async () => {
    const del = vi.fn();
    const prisma = { pipeline: { findFirst: vi.fn(async () => ({ id: 'p', isDefault: false })), delete: del }, opportunity: { count: vi.fn(async () => 3) } };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await expect(TenantContext.run(dueno, () => service.deletePipeline('p'))).rejects.toThrow(/oportunidades/);
    expect(del).not.toHaveBeenCalled();
  });

  it('un embudo vacío que no es el principal sí se borra, con sus etapas', async () => {
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'p', isDefault: false })), delete: vi.fn(async () => ({})), findMany: lista },
      opportunity: { count: vi.fn(async () => 0) },
      stage: { deleteMany: vi.fn(async () => ({})) },
    };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await TenantContext.run(dueno, () => service.deletePipeline('p'));
    expect(prisma.stage.deleteMany).toHaveBeenCalledWith({ where: { pipelineId: 'p' } });
    expect(prisma.pipeline.delete).toHaveBeenCalledWith({ where: { id: 'p' } });
  });
});
