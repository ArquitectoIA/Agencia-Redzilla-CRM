import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** Las listas de la barra de la Bandeja son las etiquetas: cada una dice cuántos chats tiene. */
function setup(f: { tags: string[]; archivedIds?: string[] }) {
  const count = vi.fn(async (args: Record<string, any>) => (JSON.stringify(args).includes('"tagId":"t1"') ? 4 : 0));
  const tagFindMany = vi.fn(async (_args: Record<string, unknown>) => f.tags.map((id) => ({ id })));
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { count },
    tag: { findMany: tagFindMany },
    membership: { findFirst: vi.fn(async () => ({ createdAt: new Date('2026-01-01T00:00:00Z') })) },
    $queryRaw: vi.fn(async () => (f.archivedIds ?? []).map((id) => ({ id }))),
  };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, {} as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, count, tagFindMany };
}

describe('Chats por etiqueta', () => {
  it('devuelve cuántos chats tiene cada etiqueta, también las que no tienen ninguno', async () => {
    const { service, as } = setup({ tags: ['t1', 't2'] });
    expect(await as(() => service.countsByTag())).toEqual({ t1: 4, t2: 0 });
  });

  it('solo mira las etiquetas de la cuenta y deja fuera lo que esta persona archivó', async () => {
    const { service, as, count, tagFindMany } = setup({ tags: ['t1'], archivedIds: ['a1'] });
    await as(() => service.countsByTag());
    expect((tagFindMany.mock.calls[0][0] as Record<string, any>).where).toEqual({ accountId: 'acc-1' });
    const consulta = JSON.stringify(count.mock.calls[0][0]);
    expect(consulta).toContain('"notIn":["a1"]');
    expect(consulta).toContain('"accountId":"acc-1"');
  });
});
