import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * Filtrar la Bandeja por varias etiquetas a la vez: el filtro `tagId` acepta una o varias, separadas por coma, y deja
 * pasar los chats cuya persona tenga cualquiera de ellas. Con una sola etiqueta se comporta igual que siempre.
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
const condicionesDeEtiqueta = (args: Record<string, any>) => (args.where.AND as Record<string, any>[]).filter((c) => c.person?.tags).map((c) => c.person.tags);

describe('Filtrar por varias etiquetas', () => {
  it('con una sola etiqueta pide solo esa', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', tagId: 't1' }));
    expect(condicionesDeEtiqueta(conversationFindMany.mock.calls[0]![0])).toEqual([{ some: { tagId: { in: ['t1'] } } }]);
  });

  it('con varias deja pasar a quien tenga cualquiera (no exige todas)', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', tagId: 't1,t2' }));
    expect(condicionesDeEtiqueta(conversationFindMany.mock.calls[0]![0])).toEqual([{ some: { tagId: { in: ['t1', 't2'] } } }]);
  });

  it('ignora comas de sobra y espacios', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', tagId: ' t1 ,, t2,' }));
    expect(condicionesDeEtiqueta(conversationFindMany.mock.calls[0]![0])).toEqual([{ some: { tagId: { in: ['t1', 't2'] } } }]);
  });

  it('sin el filtro no mira las etiquetas', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all' }));
    expect(condicionesDeEtiqueta(conversationFindMany.mock.calls[0]![0])).toEqual([]);
  });

  it('no pide más de 20 etiquetas a la vez', async () => {
    const { service, as, conversationFindMany } = setup();
    const muchas = Array.from({ length: 30 }, (_, i) => `t${i}`).join(',');
    await as(() => service.list({ view: 'all', tagId: muchas }));
    expect(condicionesDeEtiqueta(conversationFindMany.mock.calls[0]![0])[0].some.tagId.in).toHaveLength(20);
  });
});
