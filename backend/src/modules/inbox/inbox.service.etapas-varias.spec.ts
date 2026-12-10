import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * Filtrar la Bandeja por varias etapas: `stageId` acepta una o varias ids separadas por coma. Pasa el chat de
 * quien tenga una oportunidad en cualquiera de las etapas elegidas; se cruza con canales, asesores y etiquetas.
 */
function setup() {
  const conversationFindMany = vi.fn(async (_args: Record<string, any>) => [] as Record<string, unknown>[]);
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { findMany: conversationFindMany, count: vi.fn(async () => 0), findFirst: vi.fn(async () => null) },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: vi.fn(async () => []) },
    message: { groupBy: vi.fn(async () => []) },
    membership: { findFirst: vi.fn(async () => ({ createdAt: new Date('2026-01-01T00:00:00Z') })) },
    $queryRaw: vi.fn(async () => []),
  };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, { adapter: () => ({ hasServiceWindow: false, recipientIdentifier: ['PHONE'] }) } as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, conversationFindMany };
}
const deEtapas = (args: Record<string, any>) =>
  (args.where.AND as Record<string, any>[]).filter((c) => c.person?.opportunities?.some?.stageId).map((c) => c.person.opportunities.some.stageId);

describe('Filtrar la Bandeja por varias etapas', () => {
  it('con una pide solo esa', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', stageId: 's1' }));
    expect(deEtapas(conversationFindMany.mock.calls[0]![0])).toEqual([{ in: ['s1'] }]);
  });

  it('con varios deja pasar a quien esté en cualquiera (no exige todas)', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', stageId: 's1,s2' }));
    expect(deEtapas(conversationFindMany.mock.calls[0]![0])).toEqual([{ in: ['s1', 's2'] }]);
  });

  it('ignora comas de sobra y espacios', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', stageId: ' s1 ,, s2,' }));
    expect(deEtapas(conversationFindMany.mock.calls[0]![0])).toEqual([{ in: ['s1', 's2'] }]);
  });

  it('sin el filtro no lo pide', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all' }));
    expect(deEtapas(conversationFindMany.mock.calls[0]![0])).toEqual([]);
  });

  it('no pide más de 20 a la vez', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', stageId: Array.from({ length: 30 }, (_, i) => `x${i}`).join(',') }));
    expect(deEtapas(conversationFindMany.mock.calls[0]![0])[0].in).toHaveLength(20);
  });

  it('se cruza con embudo, canal, asesor y etiqueta', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', stageId: 's1', pipelineId: 'p1', channelId: 'c1', assigneeId: 'u2', tagId: 't1' }));
    const and = conversationFindMany.mock.calls[0]![0].where.AND as Record<string, any>[];
    expect(and).toContainEqual({ channelId: { in: ['c1'] } });
    expect(and).toContainEqual({ assigneeId: { in: ['u2'] } });
    expect(and).toContainEqual({ person: { tags: { some: { tagId: { in: ['t1'] } } } } });
    expect(and).toContainEqual({ person: { opportunities: { some: { stageId: { in: ['s1'] } } } } });
    expect(and).toContainEqual({ person: { opportunities: { some: { pipelineId: { in: ['p1'] } } } } });
  });
});
