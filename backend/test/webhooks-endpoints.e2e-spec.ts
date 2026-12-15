/**
 * Webhooks salientes (E3) contra la base de demo: permisos (solo propietario y administrador), aislamiento entre empresas
 * (regla 7), secreto cifrado y visible una sola vez (regla 10), y que nunca se llegue a una red interna.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type User = { token: string; accountId: string };
const URL_OK = 'https://203.0.113.10/redzy';

describe('Webhooks salientes (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let advisor: User;
  let viewer: User;
  let other: User;
  const created: string[] = [];

  const as = (u: User) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const server = () => app.getHttpServer();
  async function login(email: string): Promise<User> {
    const res = await request(server()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0].id };
  }
  async function newHook(u = owner, body: Record<string, unknown> = {}) {
    const res = await request(server()).post('/api/webhook-endpoints').set(as(u)).send({ url: URL_OK, events: ['message.received'], ...body }).expect(201);
    created.push(res.body.id);
    return res.body as { id: string; secret: string };
  }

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
    viewer = await login('observador@redzilla.co');
    other = await login('dueno@sonrisa.co');
  });

  afterAll(async () => {
    await prisma.webhookSubscription.deleteMany({ where: { id: { in: created } } });
    await app.close();
  });

  it('el catálogo es una lista corta con nombre en español', async () => {
    const res = await request(server()).get('/api/webhook-endpoints/events').set(as(owner)).expect(200);
    expect(res.body.map((e: { type: string }) => e.type)).toEqual(['message.received', 'contact.created', 'opportunity.stage_changed', 'opportunity.won', 'opportunity.lost']);
    expect(res.body[0].label).toBe('Mensaje recibido');
  });

  it('crea el webhook: el secreto sale una sola vez, se guarda cifrado y no vuelve en la lista', async () => {
    const hook = await newHook(owner, { description: 'Mi ERP' });
    expect(hook.secret).toMatch(/^whsec_/);
    const row = await prisma.webhookSubscription.findUniqueOrThrow({ where: { id: hook.id } });
    expect(row.secret.startsWith('v1:')).toBe(true);
    expect(row.secret).not.toContain(hook.secret);
    const list = await request(server()).get('/api/webhook-endpoints').set(as(owner)).expect(200);
    const mine = list.body.find((w: { id: string }) => w.id === hook.id);
    expect(mine).toMatchObject({ url: URL_OK, events: ['message.received'], isActive: true, failing: false, description: 'Mi ERP' });
    expect(JSON.stringify(list.body)).not.toContain(hook.secret);
    expect(mine).not.toHaveProperty('secret');
  });

  it('rechaza direcciones internas, sin evento o con un evento que no existe', async () => {
    for (const url of ['http://127.0.0.1/hook', 'http://localhost/hook', 'http://169.254.169.254/latest', 'http://10.0.0.8/x', 'https://u:p@203.0.113.10/x']) {
      await request(server()).post('/api/webhook-endpoints').set(as(owner)).send({ url, events: ['message.received'] }).expect(400);
    }
    await request(server()).post('/api/webhook-endpoints').set(as(owner)).send({ url: URL_OK, events: [] }).expect(400);
    await request(server()).post('/api/webhook-endpoints').set(as(owner)).send({ url: URL_OK, events: ['task.due'] }).expect(400);
  });

  it('al apuntar un webhook existente a una dirección interna también se rechaza', async () => {
    const hook = await newHook();
    await request(server()).patch(`/api/webhook-endpoints/${hook.id}`).set(as(owner)).send({ url: 'http://192.168.1.5/x' }).expect(400);
  });

  it('la prueba a una dirección que no se puede visitar falla sin salir y queda en el registro', async () => {
    const hook = await newHook();
    // Se guarda a mano una dirección interna, como si el DNS hubiera cambiado después de crearlo.
    await prisma.webhookSubscription.update({ where: { id: hook.id }, data: { url: 'http://127.0.0.1:9/x' } });
    const test = await request(server()).post(`/api/webhook-endpoints/${hook.id}/test`).set(as(owner)).expect(200);
    expect(test.body).toMatchObject({ ok: false, statusCode: null });
    const log = await request(server()).get(`/api/webhook-endpoints/${hook.id}/deliveries`).set(as(owner)).expect(200);
    expect(log.body.data[0]).toMatchObject({ eventType: 'webhook.test', isTest: true, success: false });
    expect(log.body.nextCursor).toBeNull();
  });

  it('encender de nuevo un webhook marcado como fallando quita la marca', async () => {
    const hook = await newHook();
    await prisma.webhookSubscription.update({ where: { id: hook.id }, data: { failingSince: new Date(), consecutiveFailures: 5, isActive: false } });
    const list = await request(server()).get('/api/webhook-endpoints').set(as(owner)).expect(200);
    expect(list.body.find((w: { id: string }) => w.id === hook.id)).toMatchObject({ failing: true, isActive: false });
    const res = await request(server()).patch(`/api/webhook-endpoints/${hook.id}`).set(as(owner)).send({ isActive: true }).expect(200);
    expect(res.body).toMatchObject({ isActive: true, failing: false, consecutiveFailures: 0 });
  });

  it('el límite de webhooks por cuenta se avisa con un mensaje claro', async () => {
    const before = await prisma.webhookSubscription.count({ where: { accountId: owner.accountId } });
    const filler = Array.from({ length: Math.max(0, 10 - before) }, (_, i) => ({ accountId: owner.accountId, url: URL_OK, secret: 'x', events: ['contact.created'], description: `relleno ${i}` }));
    const made = await prisma.webhookSubscription.createManyAndReturn({ data: filler, select: { id: true } });
    try {
      const res = await request(server()).post('/api/webhook-endpoints').set(as(owner)).send({ url: URL_OK, events: ['message.received'] }).expect(400);
      expect(JSON.stringify(res.body)).toContain('10 webhooks');
    } finally {
      await prisma.webhookSubscription.deleteMany({ where: { id: { in: made.map((m) => m.id) } } });
    }
  });

  describe('otra cuenta no entra (regla 7)', () => {
    it('no ve los webhooks de la cuenta y no puede leer, cambiar, probar ni borrar el de otra', async () => {
      const hook = await newHook();
      const list = await request(server()).get('/api/webhook-endpoints').set(as(other)).expect(200);
      expect(list.body.map((w: { id: string }) => w.id)).not.toContain(hook.id);
      await request(server()).patch(`/api/webhook-endpoints/${hook.id}`).set(as(other)).send({ isActive: false }).expect(404);
      await request(server()).post(`/api/webhook-endpoints/${hook.id}/test`).set(as(other)).expect(404);
      await request(server()).get(`/api/webhook-endpoints/${hook.id}/deliveries`).set(as(other)).expect(404);
      await request(server()).delete(`/api/webhook-endpoints/${hook.id}`).set(as(other)).expect(404);
      const row = await prisma.webhookSubscription.findUniqueOrThrow({ where: { id: hook.id } });
      expect(row.isActive).toBe(true);
    });

    it('con la cuenta de otra empresa en la cabecera tampoco (no es miembro)', async () => {
      await request(server()).get('/api/webhook-endpoints').set({ authorization: `Bearer ${other.token}`, 'x-account-id': owner.accountId }).expect(403);
    });
  });

  describe('permisos', () => {
    it.each([
      ['asesor', () => advisor],
      ['observador', () => viewer],
    ])('el %s no puede ver ni administrar webhooks', async (_name, who) => {
      const u = who();
      const hook = await newHook();
      await request(server()).get('/api/webhook-endpoints').set(as(u)).expect(403);
      await request(server()).get('/api/webhook-endpoints/events').set(as(u)).expect(403);
      await request(server()).post('/api/webhook-endpoints').set(as(u)).send({ url: URL_OK, events: ['message.received'] }).expect(403);
      await request(server()).patch(`/api/webhook-endpoints/${hook.id}`).set(as(u)).send({ isActive: false }).expect(403);
      await request(server()).post(`/api/webhook-endpoints/${hook.id}/test`).set(as(u)).expect(403);
      await request(server()).get(`/api/webhook-endpoints/${hook.id}/deliveries`).set(as(u)).expect(403);
      await request(server()).delete(`/api/webhook-endpoints/${hook.id}`).set(as(u)).expect(403);
    });

    it('sin sesión, 401', async () => {
      await request(server()).get('/api/webhook-endpoints').expect(401);
    });
  });

  it('borra el webhook y su registro de entregas', async () => {
    const hook = await newHook();
    await prisma.webhookSubscription.update({ where: { id: hook.id }, data: { url: 'http://127.0.0.1:9/x' } });
    await request(server()).post(`/api/webhook-endpoints/${hook.id}/test`).set(as(owner)).expect(200);
    await request(server()).delete(`/api/webhook-endpoints/${hook.id}`).set(as(owner)).expect(204);
    expect(await prisma.webhookDelivery.count({ where: { subscriptionId: hook.id } })).toBe(0);
    await request(server()).delete(`/api/webhook-endpoints/${hook.id}`).set(as(owner)).expect(404);
  });
});
