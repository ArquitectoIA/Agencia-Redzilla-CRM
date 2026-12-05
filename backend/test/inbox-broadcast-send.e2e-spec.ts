/**
 * Envío de difusión a una persona (plan difusiones, T05) contra la base de demo. Solo Meta y los avisos van fingidos.
 * La carrera «a la vez» la decide el candado de la base (`pg_advisory_xact_lock` por cuenta, persona y canal): es lo único que
 * evita un doble envío cuando las dos llamadas van a chats distintos de la misma persona. La restricción única
 * (accountId, conversationId, clientId) de `Message` es la segunda defensa: solo cubre el mismo chat.
 * Requiere Postgres de docker-compose y `pnpm db:seed`. Crea sus propias filas (chats, una persona de prueba y sus mensajes)
 * y al terminar borra SOLO esas filas por id, acotadas por cuenta.
 */
import 'dotenv/config';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';

describe('inbox.sendTemplateForBroadcast contra la base real (T05)', () => {
  const prisma = new PrismaService();
  let accountId = '';
  let channelId = '';
  let personId = '';
  let conversationId = '';
  let conversationBId = '';
  // Persona de prueba propia (sin chats al empezar) y los chats que se le creen.
  let propiaId = '';
  const idsDeChats: string[] = [];
  let service: InboxService;
  const sufijo = `${Date.now()}`;
  const send = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 50));
    return { externalId: `wamid.e2e.${Math.random().toString(36).slice(2)}` };
  });
  const events = { publish: vi.fn() };
  const llave = `bc:e2e-${sufijo}`;

  beforeAll(async () => {
    await prisma.$connect();
    const channel = await prisma.channelConnection.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
    accountId = channel.accountId;
    channelId = channel.id;
    // Personas propias: ninguna prueba comparte contactos de la demo con otras pruebas que corren a la vez.
    const destinataria = await prisma.person.create({ data: { accountId, name: `e2e difusion destinataria ${sufijo}` } });
    personId = destinataria.id;
    await prisma.personIdentifier.create({ data: { accountId, personId, type: 'PHONE', value: `e2e-d-${sufijo}` } });
    const conversation = await prisma.conversation.create({ data: { accountId, personId, channelId, status: 'RESOLVED', unreadCount: 0 } });
    conversationId = conversation.id;
    idsDeChats.push(conversationId);
    const propia = await prisma.person.create({ data: { accountId, name: `e2e difusion ${sufijo}` } });
    propiaId = propia.id;
    await prisma.personIdentifier.create({ data: { accountId, personId: propiaId, type: 'PHONE', value: `e2e-${sufijo}` } });
    const templates = { prepare: async () => ({ ok: true, name: 'e2e', language: 'es', body: 'Hola', buttons: ['Hola'], components: [], media: undefined }) };
    const channels = { adapter: () => ({ recipientIdentifier: ['PHONE', 'BSUID'] }), send, touch: vi.fn() };
    service = new InboxService(prisma, { toAccount: vi.fn(), toUser: vi.fn() } as never, events as never, channels as never, templates as never, {} as never, { emit: vi.fn() } as never);
  });

  beforeEach(() => {
    send.mockClear();
    events.publish.mockClear();
  });

  afterAll(async () => {
    // Solo filas propias: los chats se buscan por su persona de prueba y se borran por id, siempre acotados por cuenta.
    const propias = [propiaId, personId].filter(Boolean);
    const deLaPropia = await prisma.conversation.findMany({ where: { accountId, personId: { in: propias } }, select: { id: true } });
    const ids = [...new Set([...idsDeChats, ...deLaPropia.map((c) => c.id)])];
    await prisma.message.deleteMany({ where: { accountId, conversationId: { in: ids } } });
    await prisma.conversation.deleteMany({ where: { accountId, id: { in: ids } } });
    await prisma.personIdentifier.deleteMany({ where: { accountId, personId: { in: propias } } });
    await prisma.person.deleteMany({ where: { accountId, id: { in: propias } } });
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

  it('dos llamadas a la vez con la misma llave hacia DOS chats distintos de la misma persona y canal: un solo mensaje y un solo envío (lo garantiza el candado, no la restricción única)', async () => {
    const otro = await prisma.conversation.create({ data: { accountId, personId, channelId, status: 'RESOLVED', unreadCount: 0 } });
    conversationBId = otro.id;
    idsDeChats.push(conversationBId);
    const llaveCruzada = `bc:e2e-cruzada-${sufijo}`;
    const pedido = (chat: string) => ({ conversationId: chat, template: { name: 'e2e', language: 'es' }, values: {}, broadcast: { id: 'b-e2e-cruzada', name: 'Prueba' }, clientId: llaveCruzada });
    const [a, b] = await Promise.all([service.sendTemplateForBroadcast(accountId, pedido(conversationId)), service.sendTemplateForBroadcast(accountId, pedido(conversationBId))]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(a.messageId).toBeDefined();
    expect(b.messageId).toBe(a.messageId);
    // Se cuenta en todos los chats de la persona y el canal, no solo en uno: la restricción única no vería el segundo.
    expect(await prisma.message.count({ where: { accountId, clientId: llaveCruzada, conversation: { accountId, personId, channelId } } })).toBe(1);
  });

  it('ensureQuietConversation tres veces a la vez para una persona sin chats: un solo chat, resuelto y sin no leídos', async () => {
    expect(await prisma.conversation.count({ where: { accountId, personId: propiaId } })).toBe(0);
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => service.ensureQuietConversation(accountId, propiaId, channelId)));
    expect(new Set([a, b, c]).size).toBe(1);
    const chats = await prisma.conversation.findMany({ where: { accountId, personId: propiaId, channelId } });
    expect(chats).toHaveLength(1);
    expect(chats[0]).toMatchObject({ id: a, status: 'RESOLVED', unreadCount: 0, assigneeId: null });
  });

  it('tras enviarle la difusión al chat silencioso, su respuesta lo reabre: mismo chat, ya no resuelto, y message.received lleva broadcastId', async () => {
    const silencioso = await service.ensureQuietConversation(accountId, propiaId, channelId);
    idsDeChats.push(silencioso);
    const enviado = await service.sendTemplateForBroadcast(accountId, { conversationId: silencioso, template: { name: 'e2e', language: 'es' }, values: {}, broadcast: { id: 'b-e2e-reabre', name: 'Prueba' }, clientId: `bc:e2e-reabre-${sufijo}` });
    expect(enviado.status).toBe('SENT');
    expect((await prisma.conversation.findFirstOrThrow({ where: { accountId, id: silencioso } })).status).toBe('RESOLVED');

    const r = await service.ingestInbound(
      { accountId, channelId, externalMessageId: `wamid.e2e-in-${sufijo}`, from: { identifiers: [{ type: 'PHONE', value: `e2e-${sufijo}` }] }, type: 'TEXT', body: 'Me interesa', timestamp: new Date(Date.now() + 5_000).toISOString() },
      propiaId,
    );
    expect(r?.conversation.id).toBe(silencioso);
    const despues = await prisma.conversation.findFirstOrThrow({ where: { accountId, id: silencioso } });
    expect(despues.status).not.toBe('RESOLVED');
    expect(await prisma.conversation.count({ where: { accountId, personId: propiaId, channelId } })).toBe(1);
    const recibido = events.publish.mock.calls.find((c) => c[1] === 'message.received');
    expect(recibido?.[2]).toMatchObject({ conversationId: silencioso, broadcastId: 'b-e2e-reabre' });
  });
});
