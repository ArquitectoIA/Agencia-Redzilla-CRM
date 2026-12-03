/**
 * Plantillas de Meta contra la base de demo (pnpm db:seed): cada empresa ve y envía solo las suyas (constitución 7)
 * y cada rol puede lo que dice la spec plantillas-meta (A2, A3, A4, A13, A15).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const PASSWORD = 'Redzy2026!';
type User = { token: string; accountId: string };

describe('Plantillas: aislamiento y permisos (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let advisor: User;
  let observer: User;
  let other: User;
  let conversationId: string;
  let otherConversationId: string;
  let templateId: string;
  let foreignWabaTemplateId: string;
  const createdMessages: string[] = [];
  const createdTemplates: string[] = [];

  const as = (u: User) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const server = () => app.getHttpServer();
  async function login(email: string): Promise<User> {
    const res = await request(server()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0].id };
  }
  const send = (u: User, conversation: string, id: string) =>
    request(server()).post(`/api/conversations/${conversation}/messages`).set(as(u)).send({ type: 'TEMPLATE', templateId: id, values: { 'body.1': 'Ana' } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    owner = await login('daniel@redzilla.co');
    advisor = await login('asesor1@redzilla.co');
    observer = await login('observador@redzilla.co');
    other = await login('dueno@sonrisa.co');

    // Una conversación del asesor en un número simulado de la demo.
    const mine = await request(server()).get('/api/conversations?view=mine').set(as(advisor)).expect(200);
    conversationId = mine.body.items.find((c: { channel: { name: string } }) => c.channel.name === 'WhatsApp Ventas').id;
    const otherChannel = await prisma.channelConnection.findFirstOrThrow({ where: { accountId: other.accountId, type: 'WHATSAPP' } });
    const person = await prisma.person.create({
      data: { accountId: other.accountId, name: 'Prueba plantillas', identifiers: { create: { accountId: other.accountId, type: 'PHONE', value: `5730${Date.now()}` } } },
    });
    otherConversationId = (await prisma.conversation.create({ data: { accountId: other.accountId, personId: person.id, channelId: otherChannel.id } })).id;

    const own = await prisma.messageTemplate.create({ data: { accountId: owner.accountId, name: `prueba_e2e_${Date.now()}`, category: 'UTILITY', body: 'Hola {{1}}, prueba' } });
    const foreign = await prisma.messageTemplate.create({ data: { accountId: owner.accountId, wabaId: '999000111', name: `otra_waba_${Date.now()}`, category: 'UTILITY', body: 'Hola {{1}}' } });
    templateId = own.id;
    foreignWabaTemplateId = foreign.id;
    createdTemplates.push(own.id, foreign.id);
  });

  afterAll(async () => {
    await prisma.message.deleteMany({ where: { OR: [{ id: { in: createdMessages } }, { conversationId: otherConversationId }] } });
    const person = (await prisma.conversation.findUnique({ where: { id: otherConversationId } }))?.personId;
    await prisma.conversation.deleteMany({ where: { id: otherConversationId } });
    if (person) await prisma.person.deleteMany({ where: { id: person } });
    await prisma.messageTemplate.deleteMany({ where: { id: { in: createdTemplates } } });
    await app.close();
  });

  it('otra empresa no ve las plantillas, ni las de una conversación ajena', async () => {
    const list = await request(server()).get('/api/templates').set(as(other)).expect(200);
    expect(list.body.map((t: { id: string }) => t.id)).not.toContain(templateId);
    await request(server()).get(`/api/conversations/${conversationId}/templates`).set(as(other)).expect(404);
  });

  it('otra empresa no puede actualizar las plantillas de esta', async () => {
    const res = await request(server()).post('/api/templates/sync').set(as({ token: other.token, accountId: owner.accountId }));
    expect([403, 404]).toContain(res.status);
  });

  it('otra empresa no puede enviar con una plantilla ajena, ni en su chat ni en el ajeno', async () => {
    // Control: en su propio chat y con una plantilla suya sí envía, así que el rechazo de abajo es por la plantilla.
    const theirs = await prisma.messageTemplate.create({ data: { accountId: other.accountId, name: `propia_e2e_${Date.now()}`, category: 'UTILITY', body: 'Hola {{1}}' } });
    createdTemplates.push(theirs.id);
    await send(other, otherConversationId, theirs.id).expect(201);
    const before = await prisma.message.count({ where: { accountId: other.accountId } });
    await send(other, conversationId, templateId).expect(404);
    const res = await send(other, otherConversationId, templateId);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(res.body.message).toMatch(/no existe/i);
    expect(await prisma.message.count({ where: { accountId: other.accountId } })).toBe(before);
  });

  it('A4: un número simulado no ofrece ni envía las plantillas de una cuenta de WhatsApp de Meta', async () => {
    const list = await request(server()).get(`/api/conversations/${conversationId}/templates`).set(as(advisor)).expect(200);
    const ids = list.body.map((t: { id: string }) => t.id);
    expect(ids).toContain(templateId);
    expect(ids).not.toContain(foreignWabaTemplateId);
    const res = await send(advisor, conversationId, foreignWabaTemplateId);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  it('A13: un asesor envía una plantilla de ejemplo y el chat guarda el texto final', async () => {
    const res = await send(advisor, conversationId, templateId).expect(201);
    createdMessages.push(res.body.id);
    expect(res.body).toMatchObject({ type: 'TEMPLATE', body: 'Hola Ana, prueba' });
  });

  it('A2 y A15: solo propietario o administrador actualiza; el observador no ve el selector ni envía', async () => {
    await request(server()).post('/api/templates/sync').set(as(advisor)).expect(403);
    await request(server()).post('/api/templates/sync').set(as(await login('gerente@redzilla.co'))).expect(403);
    await request(server()).post('/api/templates/sync').set(as(observer)).expect(403);
    await request(server()).get(`/api/conversations/${conversationId}/templates`).set(as(observer)).expect(403);
    await send(observer, conversationId, templateId).expect(403);
    // Sin números reales no hay nada que traer, y no se borra nada.
    const res = await request(server()).post('/api/templates/sync').set(as(owner)).expect(200);
    expect(res.body).toEqual({ accounts: [] });
    expect(await prisma.messageTemplate.count({ where: { id: { in: createdTemplates } } })).toBe(createdTemplates.length);
  });
});
