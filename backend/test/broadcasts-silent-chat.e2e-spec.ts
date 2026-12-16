/**
 * T12b (R33): los chats silenciosos de una difusión no cuentan en `analytics` ni salen en la API pública hasta que el
 * contacto responde. Contra la base real; Meta no interviene. Crea su propia cuenta con sufijo único y borra solo esa.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { TenantContext, type TenantScope } from '../src/common/context/tenant-context.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { AnalyticsService } from '../src/modules/analytics/analytics.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';

describe('Chats silenciosos fuera de informes y API pública (T12b, e2e)', () => {
  let nest: { init(): Promise<unknown>; close(): Promise<void>; get<T>(t: unknown): T };
  let prisma: PrismaService;
  let inbox: InboxService;
  let analytics: AnalyticsService;
  let scope: TenantScope;
  let other: TenantScope;
  let channelId: string;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];

  async function account(label: string) {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const acc = await prisma.account.create({ data: { agencyId, name: `Silencioso ${label}`, slug: `silencioso-${label}-${suffix}` } });
    accountIds.push(acc.id);
    const user = await prisma.user.create({ data: { email: `silencioso-${label}-${suffix}@redzilla.test`, name: 'Dueño', passwordHash: template.passwordHash } });
    userIds.push(user.id);
    await prisma.membership.create({ data: { accountId: acc.id, userId: user.id, role: 'OWNER' } });
    return { accountId: acc.id, userId: user.id, role: 'OWNER' as const, isPlatformAdmin: false };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    nest = app as never;
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) void job.stop();
    prisma = app.get(PrismaService);
    inbox = app.get(InboxService);
    analytics = app.get(AnalyticsService);
    scope = await account('a');
    other = await account('b');
    channelId = (await prisma.channelConnection.create({ data: { accountId: scope.accountId, type: 'WHATSAPP', name: 'uno', externalId: `silencioso-${suffix}`, settings: { simulated: true } } })).id;
  }, 90_000);

  afterAll(async () => {
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await nest.close();
  }, 60_000);

  const overview = () => TenantContext.run(scope, () => analytics.overview('30d'));
  const figures = async () => {
    const o = await overview();
    return { conversations: o.kpis.conversations.value, sources: o.sources, all: JSON.stringify({ ...o, period: undefined }) };
  };
  const firstPage = () => TenantContext.run(scope, () => inbox.listPage({ take: 100 }));

  async function silentChat(phone: string, personId: string) {
    const conversationId = await inbox.ensureQuietConversation(scope.accountId, personId, channelId);
    const id = randomUUID();
    await prisma.message.create({
      data: { accountId: scope.accountId, conversationId, direction: 'OUTBOUND', senderType: 'SYSTEM', type: 'TEMPLATE', body: 'Hola', clientId: `bc:${id}`, externalId: `wamid.${id}`, status: 'SENT', payload: { broadcast: { id: 'b-silencioso', name: 'Promo' } } },
    });
    return { conversationId, phone };
  }

  it('una difusión a 3 personas sin chat previo no cambia ninguna cifra de analytics ni la primera página de la API pública; al responder una, cuenta una conversación nueva, una sola vez', async () => {
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const phones = ids.map((_, k) => `57${suffix.slice(-6)}9900000${k}`);
    await prisma.person.createMany({ data: ids.map((id) => ({ id, accountId: scope.accountId, name: 'Ana' })) });
    await prisma.personIdentifier.createMany({ data: ids.map((id, k) => ({ accountId: scope.accountId, personId: id, type: 'PHONE' as const, value: phones[k] })) });

    const before = await figures();
    const pageBefore = await firstPage();

    const chats = [] as { conversationId: string; phone: string }[];
    for (let k = 0; k < 3; k++) chats.push(await silentChat(phones[k], ids[k]));
    // Los chats existen, resueltos y sin entrantes: es justo lo que hay que ocultar.
    expect(await prisma.conversation.count({ where: { accountId: scope.accountId, id: { in: chats.map((c) => c.conversationId) }, status: 'RESOLVED', lastInboundAt: null } })).toBe(3);

    const after = await figures();
    expect(after).toEqual(before);
    expect(await firstPage()).toEqual(pageBefore);
    for (const c of chats) {
      await expect(TenantContext.run(scope, () => inbox.findOne(c.conversationId))).rejects.toThrow('Conversación no encontrada');
      await expect(TenantContext.run(scope, () => inbox.messagesPage(c.conversationId, {}))).rejects.toThrow('Conversación no encontrada');
    }

    // Responde una: cuenta una conversación nueva, en «directo / orgánico», y aparece en la API.
    const reply = (n: number) => inbox.ingestInbound({ accountId: scope.accountId, channelId, externalMessageId: `wamid.in-${suffix}-${n}`, from: { identifiers: [{ type: 'PHONE', value: phones[0] }] }, type: 'TEXT', body: 'Me interesa', timestamp: new Date().toISOString() }, ids[0]);
    await reply(1);
    const one = await figures();
    expect(one.conversations).toBe(before.conversations + 1);
    expect(JSON.stringify(one.sources)).toContain('Directo');
    const page = await firstPage();
    expect(page.items.map((i) => i.id)).toEqual([chats[0].conversationId, ...pageBefore.items.map((i) => i.id)]);

    // Una segunda respuesta de la misma persona no suma otra conversación.
    await reply(2);
    expect((await figures()).conversations).toBe(before.conversations + 1);
    // Las otras dos siguen ocultas.
    expect((await firstPage()).items.map((i) => i.id)).not.toContain(chats[1].conversationId);
  });

  it('un chat normal resuelto (con historia entrante) sigue contando y saliendo', async () => {
    const personId = randomUUID();
    await prisma.person.create({ data: { id: personId, accountId: scope.accountId, name: 'Beto' } });
    const before = (await overview()).kpis.conversations.value;
    const chat = await prisma.conversation.create({ data: { accountId: scope.accountId, personId, channelId, status: 'RESOLVED', lastInboundAt: new Date() } });
    await prisma.message.create({ data: { accountId: scope.accountId, conversationId: chat.id, direction: 'INBOUND', senderType: 'CONTACT', type: 'TEXT', body: 'hola', status: 'RECEIVED' } });
    expect((await overview()).kpis.conversations.value).toBe(before + 1);
    expect((await firstPage()).items.map((i) => i.id)).toContain(chat.id);
    await expect(TenantContext.run(scope, () => inbox.findOne(chat.id))).resolves.toMatchObject({ id: chat.id });
  });

  it('otra cuenta sigue sin ver nada de esta (aislamiento)', async () => {
    const page = await TenantContext.run(other, () => inbox.listPage({ take: 100 }));
    expect(page.items).toHaveLength(0);
  });
});
