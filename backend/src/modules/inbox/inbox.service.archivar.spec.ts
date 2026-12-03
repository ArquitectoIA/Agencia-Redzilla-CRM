import { NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * Archivar es personal (como fijar): cada persona archiva de SU lista. Una conversación archivada no sale en la lista
 * normal ni en los contadores, se ve en la vista de archivadas y vuelve sola cuando el cliente escribe de nuevo.
 */
const SINCE = new Date('2026-01-01T00:00:00Z');

const conv = (id: string) => ({ id, accountId: 'acc-1', unreadCount: 0, messages: [], channel: { type: 'WHATSAPP', status: 'CONNECTED' }, person: { identifiers: [] } });

function setup(f: { archivedIds?: string[]; found?: Record<string, unknown> | null } = {}) {
  const conversationFindMany = vi.fn(async (_args: Record<string, any>) => [] as Record<string, unknown>[]);
  const count = vi.fn(async (_args: Record<string, unknown>) => 0);
  const upsert = vi.fn(async (_args: Record<string, unknown>) => ({}));
  const queryRaw = vi.fn(async (..._args: unknown[]) => (f.archivedIds ?? []).map((id) => ({ id })));
  const prisma = {
    conversation: { findMany: conversationFindMany, findFirst: vi.fn(async () => (f.found === undefined ? null : f.found)), count },
    conversationUserState: { findMany: vi.fn(async () => []), upsert },
    message: { groupBy: vi.fn(async () => []) },
    membership: { findFirst: vi.fn(async () => ({ createdAt: SINCE })) },
    $queryRaw: queryRaw,
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const channels = { adapter: () => ({ hasServiceWindow: false, recipientIdentifier: ['PHONE'] }) };
  const service = new InboxService(prisma as never, realtime as never, {} as never, channels as never);
  const as = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, conversationFindMany, count, upsert, queryRaw, realtime };
}

/** Condiciones que la lista pidió sobre el id de la conversación. */
const condicionesDeId = (args: Record<string, any>) => (args.where.AND as Record<string, any>[]).filter((c) => c.id).map((c) => c.id);

describe('Archivar conversaciones (personal)', () => {
  it('archivar guarda la fecha para esta persona, la suelta de fijadas y avisa solo a sus pantallas', async () => {
    const { service, as, upsert, realtime } = setup({ found: conv('c1') });
    await as(() => service.setArchived('c1', true));
    const args = upsert.mock.calls[0][0] as Record<string, any>;
    expect(args.where).toEqual({ userId_conversationId: { userId: 'u1', conversationId: 'c1' } });
    expect(args.update.archivedAt).toBeInstanceOf(Date);
    expect(args.update.pinnedAt).toBeNull();
    expect(realtime.toUser).toHaveBeenCalledWith('u1', 'conversation.updated', expect.objectContaining({ id: 'c1' }));
    expect(realtime.toAccount).not.toHaveBeenCalled();
  });

  it('desarchivar deja la fecha vacía y no toca nada más', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setArchived('c1', false));
    expect((upsert.mock.calls[0][0] as Record<string, any>).update).toEqual({ archivedAt: null });
  });

  it('una conversación de otra cuenta no se puede archivar', async () => {
    const { service, as, upsert } = setup({ found: null });
    await expect(as(() => service.setArchived('ajena', true))).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('la lista normal deja fuera las archivadas de esta persona', async () => {
    const { service, as, conversationFindMany } = setup({ archivedIds: ['a1', 'a2'] });
    await as(() => service.list({ view: 'all' }));
    expect(condicionesDeId(conversationFindMany.mock.calls[0][0])).toContainEqual({ notIn: ['a1', 'a2'] });
  });

  it('la vista de archivadas muestra solo las archivadas de esta persona', async () => {
    const { service, as, conversationFindMany } = setup({ archivedIds: ['a1'] });
    await as(() => service.list({ view: 'all', archived: true }));
    expect(condicionesDeId(conversationFindMany.mock.calls[0][0])).toContainEqual({ in: ['a1'] });
  });

  it('sin archivadas la lista no añade condición de más', async () => {
    const { service, as, conversationFindMany } = setup();
    await as(() => service.list({ view: 'all' }));
    expect(condicionesDeId(conversationFindMany.mock.calls[0][0])).toEqual([]);
  });

  it('las archivadas no cuentan en los contadores de las vistas', async () => {
    const { service, as, count } = setup({ archivedIds: ['a1'] });
    await as(() => service.counts());
    expect(count).toHaveBeenCalled();
    for (const [args] of count.mock.calls) expect(JSON.stringify(args)).toContain('"notIn":["a1"]');
  });

  it('«archivada» se decide en la base: solo cuenta si el cliente no ha escrito después de archivarla', async () => {
    const { service, as, queryRaw } = setup();
    await as(() => service.list({ view: 'all' }));
    const sql = (queryRaw.mock.calls[0][0] as { strings: string[] }).strings.join('?');
    expect(sql).toContain('"archivedAt" IS NOT NULL');
    expect(sql).toContain('"lastInboundAt" <= s."archivedAt"');
  });
});
