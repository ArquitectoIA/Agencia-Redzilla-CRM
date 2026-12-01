/**
 * Contrato de datos de la Entrega A del canal WhatsApp (T004), contra la base de demo.
 * Requiere Postgres de docker-compose y `pnpm db:seed`.
 */
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Esquema de WhatsApp Entrega A (T004)', () => {
  const prisma = new PrismaService();
  let accountA = '';
  let accountB = '';
  let messageId = '';
  let personId = '';
  const created = { attachments: [] as string[], reactions: [] as string[], identifiers: [] as string[] };

  beforeAll(async () => {
    await prisma.$connect();
    // Una conversación con mensajes de la cuenta de demostración y una segunda cuenta aislada.
    const message = await prisma.message.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
    messageId = message.id;
    accountA = message.accountId;
    const other = await prisma.account.findFirstOrThrow({ where: { id: { not: accountA } } });
    accountB = other.id;
    const person = await prisma.person.findFirstOrThrow({ where: { accountId: accountA } });
    personId = person.id;
  });

  afterAll(async () => {
    await prisma.messageAttachment.deleteMany({ where: { id: { in: created.attachments } } });
    await prisma.messageReaction.deleteMany({ where: { id: { in: created.reactions } } });
    await prisma.personIdentifier.deleteMany({ where: { id: { in: created.identifiers } } });
    await prisma.$disconnect();
  });

  it('A13/A32 (base): un adjunto pertenece a una cuenta y la otra no lo ve al consultar por su cuenta', async () => {
    const attachment = await prisma.messageAttachment.create({
      data: { accountId: accountA, messageId, kind: 'IMAGE', mimeType: 'image/jpeg', providerMediaId: 'media-schema-test' },
    });
    created.attachments.push(attachment.id);
    expect(attachment.status).toBe('PENDING');
    expect(attachment.attempts).toBe(0);

    const ownRows = await prisma.messageAttachment.findMany({ where: { accountId: accountA, id: attachment.id } });
    const otherRows = await prisma.messageAttachment.findMany({ where: { accountId: accountB, id: attachment.id } });
    expect(ownRows).toHaveLength(1);
    expect(otherRows).toHaveLength(0);
  });

  it('un mensaje tiene como máximo un adjunto en esta entrega', async () => {
    const message = await prisma.message.findFirstOrThrow({ where: { id: { not: messageId } }, orderBy: { createdAt: 'asc' } });
    const first = await prisma.messageAttachment.create({
      data: { accountId: message.accountId, messageId: message.id, kind: 'AUDIO', mimeType: 'audio/ogg' },
    });
    created.attachments.push(first.id);
    await expect(
      prisma.messageAttachment.create({ data: { accountId: message.accountId, messageId: message.id, kind: 'AUDIO', mimeType: 'audio/ogg' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('A20/A21 (base): una persona solo tiene una reacción por mensaje y se aísla por cuenta', async () => {
    const reaction = await prisma.messageReaction.create({ data: { accountId: accountA, messageId, actor: 'CONTACT', emoji: '👍' } });
    created.reactions.push(reaction.id);
    await expect(prisma.messageReaction.create({ data: { accountId: accountA, messageId, actor: 'CONTACT', emoji: '❤️' } })).rejects.toMatchObject({
      code: 'P2002',
    });
    expect(await prisma.messageReaction.count({ where: { accountId: accountB, messageId } })).toBe(0);
  });

  it('A6/A7 (base): un identificador retirado se distingue de los vigentes', async () => {
    const value = `schema-test-${Date.now()}`;
    const active = await prisma.personIdentifier.create({ data: { accountId: accountA, personId, type: 'EMAIL', value: `${value}-a@x.co` } });
    const retired = await prisma.personIdentifier.create({
      data: { accountId: accountA, personId, type: 'EMAIL', value: `${value}-b@x.co`, retiredAt: new Date() },
    });
    created.identifiers.push(active.id, retired.id);
    expect(active.retiredAt).toBeNull();
    const current = await prisma.personIdentifier.findMany({ where: { personId, retiredAt: null, id: { in: [active.id, retired.id] } } });
    expect(current.map((i) => i.id)).toEqual([active.id]);
  });

  it('A19/A22/A23 (base): el mensaje admite ubicación, interactivo y no soportado con datos estructurados', async () => {
    const message = await prisma.message.findFirstOrThrow({ where: { accountId: accountA } });
    const conversationId = message.conversationId;
    const location = await prisma.message.create({
      data: {
        accountId: accountA,
        conversationId,
        direction: 'INBOUND',
        senderType: 'CONTACT',
        type: 'LOCATION',
        payload: { lat: 4.711, lng: -74.07, name: 'Oficina' },
        status: 'RECEIVED',
      },
    });
    const interactive = await prisma.message.create({
      data: {
        accountId: accountA,
        conversationId,
        direction: 'INBOUND',
        senderType: 'CONTACT',
        type: 'INTERACTIVE',
        payload: { kind: 'buttons', chosenId: 'btn-si' },
        status: 'RECEIVED',
      },
    });
    const unsupported = await prisma.message.create({
      data: { accountId: accountA, conversationId, direction: 'INBOUND', senderType: 'CONTACT', type: 'UNSUPPORTED', status: 'RECEIVED' },
    });
    expect(location.payload).toMatchObject({ lat: 4.711 });
    expect(interactive.type).toBe('INTERACTIVE');
    expect(unsupported.type).toBe('UNSUPPORTED');
    await prisma.message.deleteMany({ where: { id: { in: [location.id, interactive.id, unsupported.id] } } });
  });
});
