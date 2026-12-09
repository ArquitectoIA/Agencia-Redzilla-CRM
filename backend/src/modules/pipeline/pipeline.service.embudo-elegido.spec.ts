import { BadRequestException, ConflictException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PipelineService } from './pipeline.service.js';

/** Una persona puede estar en varios embudos: al crear su oportunidad se puede elegir en cuál. */
function setup(opts: { pipeline?: Record<string, unknown> | null; stage?: unknown; yaEstaba?: unknown } = {}) {
  const pipeline = opts.pipeline === undefined ? { id: 'p2', stages: [{ id: 'p2-s1' }] } : opts.pipeline;
  const pipelineFindFirst = vi.fn(async (_a: Record<string, unknown>) => pipeline);
  const stageFindFirst = vi.fn(async (_a: Record<string, unknown>) => (opts.stage === undefined ? { id: 'p2-s2' } : opts.stage));
  const oppFindFirst = vi.fn(async (_a: Record<string, unknown>) => opts.yaEstaba ?? null);
  const oppCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'o1', ...data }));
  const prisma = { pipeline: { findFirst: pipelineFindFirst }, stage: { findFirst: stageFindFirst }, opportunity: { findFirst: oppFindFirst, create: oppCreate } };
  const events = { publish: vi.fn() };
  const realtime = { toAccount: vi.fn() };
  const service = new PipelineService(prisma as never, realtime as never, events as never, {} as never);
  const crear = (input: Record<string, unknown>) =>
    TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, () =>
      service.create({ personId: 'per1', title: 'Karito', ...input } as never),
    );
  return { crear, pipelineFindFirst, stageFindFirst, oppFindFirst, oppCreate };
}
const args = (m: ReturnType<typeof vi.fn>) => m.mock.calls[0][0] as Record<string, any>;

describe('PipelineService.create con embudo elegido', () => {
  it('sin embudo elegido usa el embudo por defecto de la cuenta (como siempre)', async () => {
    const { crear, pipelineFindFirst, oppCreate } = setup({ pipeline: { id: 'pd', stages: [{ id: 'pd-s1' }] } });
    await crear({});
    expect(args(pipelineFindFirst).where).toEqual({ accountId: 'acc-1', isDefault: true });
    expect(args(oppCreate).data).toMatchObject({ pipelineId: 'pd', stageId: 'pd-s1' });
  });

  it('con embudo elegido lo busca en la cuenta y crea en su primera etapa', async () => {
    const { crear, pipelineFindFirst, oppCreate } = setup();
    await crear({ pipelineId: 'p2' });
    expect(args(pipelineFindFirst).where).toEqual({ id: 'p2', accountId: 'acc-1' });
    expect(args(oppCreate).data).toMatchObject({ pipelineId: 'p2', stageId: 'p2-s1', personId: 'per1' });
  });

  it('un embudo que no existe o es de otra cuenta se rechaza y no crea nada', async () => {
    const { crear, oppCreate } = setup({ pipeline: null });
    await expect(crear({ pipelineId: 'ajeno' })).rejects.toBeInstanceOf(BadRequestException);
    expect(oppCreate).not.toHaveBeenCalled();
  });

  it('una etapa que no es de ese embudo se rechaza', async () => {
    const { crear, stageFindFirst, oppCreate } = setup({ stage: null });
    await expect(crear({ pipelineId: 'p2', stageId: 'de-otro-embudo' })).rejects.toBeInstanceOf(BadRequestException);
    expect(args(stageFindFirst).where).toEqual({ id: 'de-otro-embudo', pipelineId: 'p2' });
    expect(oppCreate).not.toHaveBeenCalled();
  });

  it('una etapa del embudo elegido se respeta', async () => {
    const { crear, oppCreate } = setup();
    await crear({ pipelineId: 'p2', stageId: 'p2-s2' });
    expect(args(oppCreate).data).toMatchObject({ pipelineId: 'p2', stageId: 'p2-s2' });
  });

  it('si la persona ya está abierta en ese embudo no se duplica', async () => {
    const { crear, oppFindFirst, oppCreate } = setup({ yaEstaba: { id: 'o-previa' } });
    await expect(crear({ pipelineId: 'p2' })).rejects.toBeInstanceOf(ConflictException);
    expect(args(oppFindFirst).where).toMatchObject({ accountId: 'acc-1', personId: 'per1', pipelineId: 'p2', stage: { kind: 'OPEN' } });
    expect(oppCreate).not.toHaveBeenCalled();
  });

  it('un embudo sin etapas se rechaza con un mensaje claro en vez de fallar', async () => {
    const { crear } = setup({ pipeline: { id: 'p2', stages: [] } });
    await expect(crear({ pipelineId: 'p2' })).rejects.toThrow(/no tiene etapas/i);
  });
});
