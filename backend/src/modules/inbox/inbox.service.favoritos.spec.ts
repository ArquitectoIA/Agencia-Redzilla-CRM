import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** Filtro y contador de favoritos: son de esta persona y esta cuenta, y no cuentan lo archivado. */
const SINCE = new Date('2026-01-01T00:00:00Z');

function setup(f: { favoritos?: string[]; archivadas?: string[] } = {}) {
  const conversationFindMany = vi.fn(async (_args: Record<string, any>) => [] as Record<string, unknown>[]);
  const count = vi.fn(async (_args: Record<string, any>) => 3);
  const stateFindMany = vi.fn(async (args: Record<string, any>) => (args.where.favoritedAt ? (f.favoritos ?? []).map((conversationId) => ({ conversationId })) : []));
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { findMany: conversationFindMany, count, findFirst: vi.fn(async () => null) },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: stateFindMany },
    message: { groupBy: vi.fn(async () => []) },
    membership: { findFirst: vi.fn(async () => ({ createdAt: SINCE })) },
    $queryRaw: vi.fn(async () => (f.archivadas ?? []).map((id) => ({ id }))),
  };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, { adapter: () => ({ hasServiceWindow: false, recipientIdentifier: ['PHONE'] }) } as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, conversationFindMany, count, stateFindMany };
}
const condicionesDeId = (args: Record<string, any>) => (args.where.AND as Record<string, any>[]).filter((c) => c.id).map((c) => c.id);

describe('Favoritos: filtro y contador', () => {
  it('la lista con «favoritos» pide solo los de esta persona en esta cuenta', async () => {
    const { service, as, conversationFindMany, stateFindMany } = setup({ favoritos: ['f1', 'f2'] });
    await as(() => service.list({ view: 'all', favorite: true }));
    expect(condicionesDeId(conversationFindMany.mock.calls[0]![0])).toContainEqual({ in: ['f1', 'f2'] });
    const dondeFavoritos = stateFindMany.mock.calls.map((c) => c[0].where).find((w) => w.favoritedAt);
    expect(dondeFavoritos).toMatchObject({ accountId: 'acc-1', userId: 'u1', favoritedAt: { not: null } });
  });

  it('sin favoritos marcados la lista sale vacía, no con todo', async () => {
    const { service, as, conversationFindMany } = setup({ favoritos: [] });
    await as(() => service.list({ view: 'all', favorite: true }));
    expect(condicionesDeId(conversationFindMany.mock.calls[0]![0])).toContainEqual({ in: [] });
  });

  it('sin el filtro, la lista no mira los favoritos', async () => {
    const { service, as, conversationFindMany } = setup({ favoritos: ['f1'] });
    await as(() => service.list({ view: 'all' }));
    expect(condicionesDeId(conversationFindMany.mock.calls[0]![0])).not.toContainEqual({ in: ['f1'] });
  });

  it('el contador cuenta solo mis favoritos visibles y deja fuera lo archivado', async () => {
    const { service, as, count, stateFindMany } = setup({ favoritos: ['f1', 'f2'], archivadas: ['a1'] });
    expect(await as(() => service.countFavorites())).toEqual({ count: 3 });
    const donde = count.mock.calls[0]![0].where.AND as Record<string, any>[];
    expect(donde).toContainEqual({ id: { in: ['f1', 'f2'] } });
    expect(donde).toContainEqual({ id: { notIn: ['a1'] } });
    expect(stateFindMany.mock.calls[0]![0].where).toMatchObject({ accountId: 'acc-1', userId: 'u1' });
  });

  it('el contador no cuenta lo que esta persona ya no puede ver (bloqueados o reasignados)', async () => {
    const { service, as, count } = setup({ favoritos: ['f1'] });
    await as(() => service.countFavorites());
    const donde = count.mock.calls[0]![0].where.AND as Record<string, any>[];
    // La misma visibilidad que usa la lista: la cuenta, sin bloqueados.
    expect(donde).toContainEqual({ AND: [{ accountId: 'acc-1' }, { person: { blockedAt: null } }, { hiddenAt: null }] });
  });

  it('sin favoritos el contador es 0 sin consultar conversaciones', async () => {
    const { service, as, count } = setup({ favoritos: [] });
    expect(await as(() => service.countFavorites())).toEqual({ count: 0 });
    expect(count).not.toHaveBeenCalled();
  });
});
