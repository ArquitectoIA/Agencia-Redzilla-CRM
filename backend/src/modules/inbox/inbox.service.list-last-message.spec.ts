import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** P0-3: la lista trae quién escribió el último mensaje y su estado, para mostrar las palomitas como en WhatsApp. */
function setup(rows: Record<string, unknown>[]) {
  const findMany = vi.fn(async (_args: Record<string, unknown>) => rows);
  const prisma = {
    account: { findUnique: vi.fn(async () => ({ slaResolutionHours: null })) },
    conversation: { findMany },
    scheduledReminder: { findMany: vi.fn(async () => []) },
    conversationUserState: { findMany: vi.fn(async () => []) },
    message: { groupBy: vi.fn(async () => []) },
    membership: { findFirst: vi.fn(async () => null) },
    $queryRaw: vi.fn(async () => []),
  };
  const service = new InboxService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const list = () => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, () => service.list({}));
  return { findMany, list };
}

describe('InboxService.list: último mensaje (P0-3)', () => {
  it('pide solo el mensaje más reciente que no sea una nota interna', async () => {
    const { findMany, list } = setup([]);
    await list();
    const incluido = (findMany.mock.calls[0][0] as Record<string, any>).include.messages;
    expect(incluido).toMatchObject({ take: 1, where: { type: { not: 'NOTE' } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    expect(incluido.select).toEqual({ direction: true, senderType: true, type: true, status: true });
  });

  it('devuelve lastMessage y no expone el arreglo interno de mensajes', async () => {
    const ultimo = { direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', status: 'READ' };
    const { list } = setup([{ id: 'c1', messages: [ultimo] }]);
    const page = await list();
    expect(page.items[0]).toMatchObject({ id: 'c1', lastMessage: ultimo });
    expect(page.items[0]).not.toHaveProperty('messages');
  });

  it('una conversación sin mensajes devuelve lastMessage nulo', async () => {
    const { list } = setup([{ id: 'c1', messages: [] }]);
    expect((await list()).items[0].lastMessage).toBeNull();
  });
});
