/**
 * Envío de difusión a una persona (plan difusiones, T05) contra la base de demo: la idempotencia «a la vez» la decide la
 * restricción única (accountId, conversationId, clientId) de `Message`, no un doble. Solo Meta y los avisos van fingidos.
 * Requiere Postgres de docker-compose y `pnpm db:seed`. Crea un chat propio y lo borra al terminar.
 */
import 'dotenv/config';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';

describe('inbox.sendTemplateForBroadcast contra la base real (T05)', () => {
  const prisma = new PrismaService();
  let accountId = '';
  let conversationId = '';
  let service: InboxService;
  const send = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 50));
    return { externalId: `wamid.e2e.${Math.random().toString(36).slice(2)}` };
  });
  const llave = `bc:e2e-${Date.now()}`;

  beforeAll(async () => {
    await prisma.$connect();
    const person = await prisma.person.findFirstOrThrow({ orderBy: { createdAt: 'asc' }, include: { identifiers: true } });
    accountId = person.accountId;
    const channel = await prisma.channelConnection.findFirstOrThrow({ where: { accountId } });
    const conversation = await prisma.conversation.create({ data: { accountId, personId: person.id, channelId: channel.id, status: 'RESOLVED', unreadCount: 0 } });
    conversationId = conversation.id;
    const templates = { prepare: async () => ({ ok: true, name: 'e2e', language: 'es', body: 'Hola', buttons: ['Hola'], components: [], media: undefined }) };
    const channels = { adapter: () => ({ recipientIdentifier: ['PHONE', 'BSUID'] }), send };
    service = new InboxService(prisma, { toAccount: vi.fn(), toUser: vi.fn() } as never, { publish: vi.fn() } as never, channels as never, templates as never, {} as never, { emit: vi.fn() } as never);
  });

  afterAll(async () => {
    await prisma.message.deleteMany({ where: { accountId, conversationId } });
    await prisma.conversation.deleteMany({ where: { id: conversationId, accountId } });
    await prisma.$disconnect();
  });

  it('dos llamadas a la vez con la misma llave: un solo mensaje en la base, un solo envío a Meta, el mismo messageId', async () => {
    const pedido = { conversationId, template: { name: 'e2e', language: 'es' }, values: {}, broadcast: { id: 'b-e2e', name: 'Prueba' }, clientId: llave };
    const [a, b] = await Promise.all([service.sendTemplateForBroadcast(accountId, pedido), service.sendTemplateForBroadcast(accountId, pedido)]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(a.messageId).toBeDefined();
    expect(b.messageId).toBe(a.messageId);
    expect(await prisma.message.count({ where: { accountId, conversationId, clientId: llave } })).toBe(1);
    const guardado = await prisma.message.findFirstOrThrow({ where: { accountId, conversationId, clientId: llave } });
    expect(guardado).toMatchObject({ status: 'SENT', clientId: llave });
    expect((guardado.payload as { broadcast: { id: string; recipientId: string } }).broadcast).toMatchObject({ id: 'b-e2e', recipientId: llave.slice(3) });
  });

  it('la restricción única de la base rechaza el segundo mensaje con la misma llave (P2002)', async () => {
    await expect(prisma.message.create({ data: { accountId, conversationId, direction: 'OUTBOUND', senderType: 'SYSTEM', type: 'TEMPLATE', clientId: llave, status: 'PENDING' } })).rejects.toMatchObject({ code: 'P2002' });
  });
});
