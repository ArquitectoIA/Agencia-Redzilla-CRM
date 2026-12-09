import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * Filtrar la Bandeja por varios canales/números y varios responsables a la vez: `channelId` y `assigneeId` aceptan
 * una o varias ids separadas por coma. Dentro de cada filtro pasa quien cumpla cualquiera; entre filtros se cruzan
 * (un canal Y un responsable). Con una sola id se comporta igual que siempre.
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
const condiciones = (args: Record<string, any>, campo: 'channelId' | 'assigneeId') => (args.where.AND as Record<string, any>[]).filter((c) => campo in c && Object.keys(c).length === 1).map((c) => c[campo]);

describe.each([
  ['channelId', 'canales y números'],
  ['assigneeId', 'responsables'],
] as const)('Filtrar por varios %s (%s)', (campo) => {
  it('con una sola pide solo esa', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', [campo]: 'a1' }));
    expect(condiciones(conversationFindMany.mock.calls[0]![0], campo)).toEqual([{ in: ['a1'] }]);
  });

  it('con varias deja pasar a quien cumpla cualquiera (no exige todas)', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', [campo]: 'a1,a2' }));
    expect(condiciones(conversationFindMany.mock.calls[0]![0], campo)).toEqual([{ in: ['a1', 'a2'] }]);
  });

  it('ignora comas de sobra y espacios', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', [campo]: ' a1 ,, a2,' }));
    expect(condiciones(conversationFindMany.mock.calls[0]![0], campo)).toEqual([{ in: ['a1', 'a2'] }]);
  });

  it('sin el filtro no lo pide', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all' }));
    expect(condiciones(conversationFindMany.mock.calls[0]![0], campo)).toEqual([]);
  });

  it('no pide más de 20 a la vez', async () => {
    const { service, as, conversationFindMany } = setup();
    const muchas = Array.from({ length: 30 }, (_, i) => `x${i}`).join(',');
    await as(() => service.list({ view: 'all', [campo]: muchas }));
    expect(condiciones(conversationFindMany.mock.calls[0]![0], campo)[0].in).toHaveLength(20);
  });
});

describe('Canales y responsables a la vez', () => {
  it('se cruzan: un canal de los elegidos Y un responsable de los elegidos', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all', channelId: 'c1,c2', assigneeId: 'u1,u2' }));
    const args = conversationFindMany.mock.calls[0]![0];
    expect(condiciones(args, 'channelId')).toEqual([{ in: ['c1', 'c2'] }]);
    expect(condiciones(args, 'assigneeId')).toEqual([{ in: ['u1', 'u2'] }]);
  });
});
