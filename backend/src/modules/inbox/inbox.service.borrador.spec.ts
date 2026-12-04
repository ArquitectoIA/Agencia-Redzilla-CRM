import { NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/**
 * El borrador de respuesta es personal: se guarda en el servidor para que acompañe a la persona a cualquier dispositivo
 * y se vea en la lista («Borrador: …»). Nadie más lo ve, y un texto vacío lo borra.
 */
const SINCE = new Date('2026-01-01T00:00:00Z');
const conv = (id: string) => ({ id, accountId: 'acc-1', unreadCount: 0, messages: [], channel: { type: 'WHATSAPP', status: 'CONNECTED' }, person: { identifiers: [] } });

function setup(f: { states?: Record<string, unknown>[]; found?: Record<string, unknown> | null; conversations?: Record<string, unknown>[] } = {}) {
  const upsert = vi.fn(async (_args: Record<string, unknown>) => ({}));
  const stateFindMany = vi.fn(async (args: Record<string, any>) => (args.where?.pinnedAt ? [] : (f.states ?? [])));
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { findMany: vi.fn(async () => f.conversations ?? []), findFirst: vi.fn(async () => (f.found === undefined ? null : f.found)), count: vi.fn(async () => 0) },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: stateFindMany, upsert },
    message: { groupBy: vi.fn(async () => []) },
    membership: { findFirst: vi.fn(async () => ({ createdAt: SINCE })) },
    $queryRaw: vi.fn(async () => []),
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const channels = { adapter: () => ({ hasServiceWindow: false, recipientIdentifier: ['PHONE'] }) };
  const service = new InboxService(prisma as never, realtime as never, {} as never, channels as never, {} as never, {} as never);
  const as = <T>(fn: () => Promise<T>, userId = 'u1') => TenantContext.run({ userId, accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, fn);
  return { service, as, upsert, stateFindMany, realtime };
}

describe('Borrador de respuesta (personal)', () => {
  it('guarda el texto para esta persona y avisa solo a sus pantallas', async () => {
    const { service, as, upsert, realtime } = setup({ found: conv('c1') });
    await as(() => service.setDraft('c1', 'Hola, te cuento que…'));
    const args = upsert.mock.calls[0][0] as Record<string, any>;
    expect(args.where).toEqual({ userId_conversationId: { userId: 'u1', conversationId: 'c1' } });
    expect(args.update).toEqual({ draft: 'Hola, te cuento que…' });
    expect(args.create).toMatchObject({ accountId: 'acc-1', userId: 'u1', conversationId: 'c1', draft: 'Hola, te cuento que…' });
    expect(realtime.toUser).toHaveBeenCalledWith('u1', 'conversation.updated', expect.objectContaining({ id: 'c1' }));
    expect(realtime.toAccount).not.toHaveBeenCalled();
  });

  it('un texto vacío o solo con espacios borra el borrador', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setDraft('c1', ''));
    await as(() => service.setDraft('c1', '   \n '));
    expect((upsert.mock.calls[0][0] as Record<string, any>).update).toEqual({ draft: null });
    expect((upsert.mock.calls[1][0] as Record<string, any>).update).toEqual({ draft: null });
  });

  it('no toca lo leído ni lo fijado ni lo archivado', async () => {
    const { service, as, upsert } = setup({ found: conv('c1') });
    await as(() => service.setDraft('c1', 'x'));
    const update = (upsert.mock.calls[0][0] as Record<string, any>).update;
    expect(Object.keys(update)).toEqual(['draft']);
  });

  it('una conversación de otra cuenta no admite borrador', async () => {
    const { service, as, upsert } = setup({ found: null });
    await expect(as(() => service.setDraft('ajena', 'x'))).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('la lista trae el borrador de esta persona en cada chat', async () => {
    const { service, as } = setup({
      conversations: [conv('c1'), conv('c2')],
      states: [{ conversationId: 'c1', lastReadAt: SINCE, markedUnread: false, pinnedAt: null, draft: 'Te escribo luego' }],
    });
    const { items } = await as(() => service.list({ view: 'all' }));
    expect(items.find((i) => i.id === 'c1')?.draft).toBe('Te escribo luego');
    expect(items.find((i) => i.id === 'c2')?.draft).toBeNull();
  });

  it('el detalle del chat trae el borrador para recuperarlo en el compositor', async () => {
    const { service, as } = setup({
      found: conv('c1'),
      states: [{ conversationId: 'c1', lastReadAt: SINCE, markedUnread: false, pinnedAt: null, draft: 'Borrador del PC' }],
    });
    const detalle = await as(() => service.get('c1'));
    expect(detalle.draft).toBe('Borrador del PC');
  });

  it('la consulta de estado se hace siempre con la persona del contexto (no se mezclan borradores)', async () => {
    const { service, as, stateFindMany } = setup({ conversations: [conv('c1')] });
    await as(() => service.list({ view: 'all' }), 'u7');
    const dePersona = stateFindMany.mock.calls.filter(([a]) => !(a as Record<string, any>).where?.pinnedAt);
    expect(dePersona.length).toBeGreaterThan(0);
    for (const [a] of dePersona) expect((a as Record<string, any>).where).toMatchObject({ accountId: 'acc-1', userId: 'u7' });
  });
});
