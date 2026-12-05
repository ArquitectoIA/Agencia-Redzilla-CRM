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
    user: { findMany: vi.fn(async (_a?: unknown) => [{ id: 'u9', name: 'Camilo Rojas' }]) },
    $queryRaw: vi.fn(async () => []),
  };
  const service = new InboxService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const list = () => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADMIN', isPlatformAdmin: false }, () => service.list({}));
  return { findMany, list, prisma };
}

describe('InboxService.list: último mensaje (P0-3)', () => {
  it('pide solo el mensaje más reciente que no sea una nota interna', async () => {
    const { findMany, list } = setup([]);
    await list();
    const incluido = (findMany.mock.calls[0][0] as Record<string, any>).include.messages;
    expect(incluido).toMatchObject({ take: 1, where: { type: { not: 'NOTE' } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    expect(incluido.select).toEqual({ direction: true, senderType: true, senderUserId: true, type: true, status: true });
  });

  it('devuelve lastMessage y no expone el arreglo interno de mensajes', async () => {
    const ultimo = { direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', status: 'READ' };
    const { list } = setup([{ id: 'c1', messages: [ultimo] }]);
    const page = await list();
    expect(page.items[0]).toMatchObject({ id: 'c1', lastMessage: ultimo });
    expect(page.items[0]).not.toHaveProperty('messages');
  });

  it('si lo escribió alguien del equipo, trae su nombre (una sola consulta para toda la página)', async () => {
    const mensaje = (senderUserId: string | null, senderType = 'USER') => ({ direction: 'OUTBOUND', senderType, senderUserId, type: 'TEXT', status: 'SENT' });
    const { list, prisma } = setup([
      { id: 'c1', messages: [mensaje('u9')] },
      { id: 'c2', messages: [mensaje('u9')] },
      { id: 'c3', messages: [mensaje(null, 'AI')] },
    ]);
    const page = await list();
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany.mock.calls[0]![0]).toEqual({ where: { id: { in: ['u9'] } }, select: { id: true, name: true } });
    expect(page.items[0]!.lastMessage).toMatchObject({ senderType: 'USER', senderName: 'Camilo Rojas' });
    expect(page.items[0]!.lastMessage).not.toHaveProperty('senderUserId');
    expect(page.items[2]!.lastMessage).toMatchObject({ senderType: 'AI', senderName: null });
  });

  it('sin mensajes del equipo no consulta usuarios', async () => {
    const { list, prisma } = setup([{ id: 'c1', messages: [{ direction: 'INBOUND', senderType: 'CONTACT', senderUserId: null, type: 'TEXT', status: 'RECEIVED' }] }]);
    await list();
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('una conversación sin mensajes devuelve lastMessage nulo', async () => {
    const { list } = setup([{ id: 'c1', messages: [] }]);
    expect((await list()).items[0].lastMessage).toBeNull();
  });
});
