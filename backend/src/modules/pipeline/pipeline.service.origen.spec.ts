import { describe, expect, it, vi } from 'vitest';
import { PipelineService } from './pipeline.service.js';

/** G2 · Los cambios de etapa que hace un flujo o la IA (precalificación) quedan en la auditoría de la cuenta con quién los hizo. */
describe('PipelineService: cambios de etapa automáticos', () => {
  const opp = { id: 'o1', accountId: 'a1', pipelineId: 'pl1', stageId: 's1', personId: 'p1', stage: { name: 'Nuevo', position: 1 } };
  const nuevo = (stage: object | null) => {
    const prisma = {
      opportunity: { findFirst: vi.fn(async () => opp), update: vi.fn(async () => ({})) },
      stage: { findFirst: vi.fn(async () => stage) },
    };
    const audit = { logFor: vi.fn(async () => undefined) };
    const svc = new PipelineService(prisma as never, { toAccount: vi.fn() } as never, { publish: vi.fn() } as never, audit as never);
    return { svc, audit, prisma };
  };

  it('un flujo mueve la venta: queda anotado como automático con el flujo', async () => {
    const { svc, audit } = nuevo({ id: 's2', name: 'Propuesta', position: 2 });
    const origen = { kind: 'AUTOMATION' as const, sourceId: 'f1', sourceName: 'Seguimiento' };
    await svc.moveByStageName('a1', 'o1', 'Propuesta', origen);
    expect(audit.logFor).toHaveBeenCalledWith('a1', null, 'opportunity.moved', 'Opportunity', 'o1', { from: 'Nuevo', to: 'Propuesta' }, origen);
  });

  it('si la venta ya estaba en esa etapa no anota nada', async () => {
    const { svc, audit } = nuevo({ id: 's1', name: 'Nuevo', position: 1 });
    await svc.moveByStageName('a1', 'o1', 'Nuevo', { kind: 'AUTOMATION' });
    expect(audit.logFor).not.toHaveBeenCalled();
  });

  it('la IA precalifica y mueve a «Calificado»: queda anotado como IA', async () => {
    const { svc, audit, prisma } = nuevo({ id: 's3', name: 'Calificado', position: 3, isQualified: true });
    await svc.moveToQualified('a1', 'p1', 90);
    expect(prisma.opportunity.update).toHaveBeenCalled();
    expect(audit.logFor).toHaveBeenCalledWith('a1', null, 'opportunity.moved', 'Opportunity', 'o1', { from: 'Nuevo', to: 'Calificado' }, { kind: 'AI' });
  });
});
