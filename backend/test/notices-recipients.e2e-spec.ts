/**
 * Avisos nuevos (spec avisos-configurables, A7–A15) contra la base de demo (pnpm db:seed): quién recibe cada aviso
 * según su preferencia, con lo no leído de cada persona y solo si sigue activa. El envío real se sustituye por un espía.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi, type MockInstance } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';
import { PushListener } from '../src/modules/notifications/push.listener.js';
import { PushService } from '../src/modules/notifications/push.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import type { DomainEventEnvelope } from '../src/modules/events/domain-events.js';

const PASSWORD = 'Redzy2026!';

describe('Avisos nuevos: a quién llegan (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ana: { token: string; accountId: string; userId: string };
  let conversationId: string;
  const created: string[] = [];
  let sendToUser: MockInstance<PushService['sendToUser']>;

  const as = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const setMessagePreference = (value: string) =>
    request(app.getHttpServer()).put('/api/push/preferences').set(as(ana)).send({ key: 'message', value }).expect(200);
  const received = () =>
    ({
      eventId: 'e1',
      accountId: ana.accountId,
      type: 'message.received',
      occurredAt: new Date().toISOString(),
      payload: { conversationId, isNewConversation: false, isNewContact: false, humanHandling: true },
    }) as DomainEventEnvelope<{ conversationId: string; isNewConversation: boolean; isNewContact: boolean; humanHandling: boolean }>;
  const sentTo = () => sendToUser.mock.calls.map((c) => c[1]);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'daniel@redzilla.co', password: PASSWORD }).expect(200);
    ana = { token: res.body.accessToken, accountId: res.body.user.accounts[0].id, userId: res.body.user.id };
    const list = await request(app.getHttpServer()).get('/api/conversations?view=all').set(as(ana)).expect(200);
    // La última de la lista: otras pruebas e2e se corren a la vez y usan la primera.
    conversationId = list.body.items.at(-1).id;
    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(ana)).expect(204);
    sendToUser = vi.spyOn(app.get(PushService), 'sendToUser').mockResolvedValue({ sent: 1, removed: 0 });
  });

  beforeEach(() => sendToUser.mockClear());

  afterAll(async () => {
    await setMessagePreference('MINE');
    await prisma.message.deleteMany({ where: { id: { in: created } } });
    sendToUser.mockRestore();
    await app.close();
  });

  const newMessage = async (body: string, type: 'TEXT' | 'IMAGE' = 'TEXT') => {
    const message = await prisma.message.create({
      data: { accountId: ana.accountId, conversationId, direction: 'INBOUND', senderType: 'CONTACT', type, body, status: 'RECEIVED' },
    });
    created.push(message.id);
    return message;
  };

  it('lo no leído sale de la lectura de cada persona: coincide con el número de la bandeja (A8)', async () => {
    await newMessage('uno');
    await newMessage('dos', 'IMAGE');
    const unread = await app.get(InboxService).unreadForUser(ana.accountId, conversationId, ana.userId);
    const item = (await request(app.getHttpServer()).get('/api/conversations?view=all').set(as(ana)).expect(200)).body.items.find(
      (c: { id: string }) => c.id === conversationId,
    );
    expect(unread.count).toBe(item.unreadCount);
    expect(unread.latest.map((m) => m.body)).toEqual(['uno', 'dos']);
  });

  it('con «Todos los chats» el gerente recibe el aviso con el mensaje y sin sonar si hay varios (A7, A8)', async () => {
    await setMessagePreference('ALL');
    await app.get(PushListener).onMessageReceived(received());
    expect(sentTo()).toContain(ana.userId);
    const payload = sendToUser.mock.calls.find((c) => c[1] === ana.userId)![2];
    expect(payload).toMatchObject({ tag: `msg-${conversationId}`, url: `/bandeja/${conversationId}`, silent: true });
    expect(payload.title).toMatch(/2 mensajes/);
    expect(payload.body).toContain('📷');
  });

  it('con «Apagado» el gerente no recibe nada (A7)', async () => {
    await setMessagePreference('OFF');
    await app.get(PushListener).onMessageReceived(received());
    expect(sentTo()).not.toContain(ana.userId);
  });

  it('si ya leyó la conversación no hay nada que avisar (A8)', async () => {
    await setMessagePreference('ALL');
    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(ana)).expect(204);
    await app.get(PushListener).onMessageReceived(received());
    expect(sentTo()).not.toContain(ana.userId);
  });

  it('el número sobre el icono coincide con el contador «No leídas» de la bandeja', async () => {
    // Una persona que ninguna otra prueba toca: el contador de ana cambia mientras corren las demás pruebas e2e.
    const login = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'asesor2@redzilla.co', password: PASSWORD }).expect(200);
    const advisor = { token: login.body.accessToken as string, accountId: login.body.user.accounts[0].id as string, userId: login.body.user.id as string };
    const counts = await request(app.getHttpServer()).get('/api/conversations/counts').set(as(advisor)).expect(200);
    expect(await app.get(InboxService).unreadConversationsFor(advisor.accountId, advisor.userId, 'ADVISOR')).toBe(counts.body.unread);
  });

  it('solo cuentan las personas activas de la cuenta (A15)', async () => {
    const users = app.get(UsersService);
    const all = await users.activeMembers(ana.accountId);
    expect(all.map((m) => m.userId)).toContain(ana.userId);
    expect(await users.activeMembers(ana.accountId, { userIds: [] })).toEqual([]);
    expect(await users.activeMembers(ana.accountId, { userIds: ['no-existe'] })).toEqual([]);
    const managers = await users.activeMembers(ana.accountId, { roles: ['OWNER', 'ADMIN', 'MANAGER'] });
    expect(managers.every((m) => ['OWNER', 'ADMIN', 'MANAGER'].includes(m.role))).toBe(true);
    // Una cuenta ajena no devuelve a nadie de esta.
    expect((await users.activeMembers('otra-cuenta')).map((m) => m.userId)).not.toContain(ana.userId);
  });
});
