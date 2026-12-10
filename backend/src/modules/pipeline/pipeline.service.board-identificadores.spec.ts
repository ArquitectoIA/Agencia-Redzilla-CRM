import { TenantContext } from '../../common/context/tenant-context.js';
import { PipelineService } from './pipeline.service.js';

/** La tarjeta del embudo trae solo 2 identificadores (los más nuevos): el usuario de WhatsApp no debe desplazar al teléfono. */
describe('PipelineService.board: identificadores de la persona', () => {
  it('no pide el usuario de WhatsApp entre los 2 identificadores de la tarjeta', async () => {
    const findMany = vi.fn(async (_args: Record<string, unknown>) => []);
    const prisma = {
      pipeline: { findFirst: vi.fn(async () => ({ id: 'pl1', stages: [] })) },
      opportunity: { findMany },
      conversationUserState: { findMany: vi.fn(async () => []) },
    };
    const service = new PipelineService(prisma as never, {} as never, {} as never, {} as never);
    await TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'OWNER', isPlatformAdmin: false }, () => service.board({}));
    const args = findMany.mock.calls[0]![0] as { include: { person: { select: { identifiers: { where: Record<string, unknown>; take: number } } } } };
    const ids = args.include.person.select.identifiers;
    expect(ids.take).toBe(2);
    expect(ids.where).toEqual({ retiredAt: null, type: { not: 'WA_USERNAME' } });
  });
});
