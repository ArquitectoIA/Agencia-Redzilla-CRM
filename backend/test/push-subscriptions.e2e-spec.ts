/**
 * Avisos push de la PWA (MB-4): suscribir y quitar dispositivos, con aislamiento por usuario y por cuenta
 * (regla 7 de la constitución). Contra la base de demostración.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

interface Session {
  token: string;
  accountId: string;
}

describe('Suscripciones push (MB-4)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let manager: Session;
  let advisor: Session;
  let otherAccountOwner: Session;
  const endpoint = `https://push.example.test/e2e/${Date.now()}`;
  const keys = { p256dh: 'clave-publica-del-navegador', auth: 'secreto-de-autenticacion-del-navegador' };

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const call = (method: 'get' | 'post' | 'delete', path: string, session: Session) =>
    request(app.getHttpServer())[method](`/api/push${path}`).set('authorization', `Bearer ${session.token}`).set('x-account-id', session.accountId);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    manager = await login('gerente@redzilla.co');
    advisor = await login('asesor1@redzilla.co');
    otherAccountOwner = await login('dueno@sonrisa.co');
  });

  afterAll(async () => {
    await prisma.pushSubscription.deleteMany({ where: { endpoint: { startsWith: 'https://push.example.test/e2e/' } } });
    await app.close();
  });

  it('sin sesión se rechaza', async () => {
    await request(app.getHttpServer()).get('/api/push/public-key').expect(401);
    await request(app.getHttpServer()).post('/api/push/subscriptions').send({ endpoint, keys }).expect(401);
  });

  it('un miembro consulta la clave pública y si los avisos están activos', async () => {
    const res = await call('get', '/public-key', manager).expect(200);
    expect(typeof res.body.enabled).toBe('boolean');
    expect(res.body.publicKey === null || typeof res.body.publicKey === 'string').toBe(true);
  });

  it('quien no es miembro de la cuenta no puede usar sus rutas (otra cuenta → 403)', async () => {
    const foreign = { token: manager.token, accountId: otherAccountOwner.accountId };
    await call('post', '/subscriptions', foreign).send({ endpoint, keys }).expect(403);
    await call('get', '/public-key', foreign).expect(403);
  });

  it('rechaza endpoints que no son https y cuerpos incompletos', async () => {
    await call('post', '/subscriptions', manager).send({ endpoint: 'http://inseguro.test/x', keys }).expect(400);
    await call('post', '/subscriptions', manager).send({ endpoint: 'no-es-url', keys }).expect(400);
    await call('post', '/subscriptions', manager).send({ endpoint, keys: { p256dh: 'solo-una' } }).expect(400);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(0);
  });

  it('suscribe el dispositivo con las claves cifradas y sin duplicar al repetir', async () => {
    await call('post', '/subscriptions', manager).send({ endpoint, keys }).expect(201);
    await call('post', '/subscriptions', manager).send({ endpoint, keys }).expect(201);
    const rows = await prisma.pushSubscription.findMany({ where: { endpoint } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accountId: manager.accountId });
    expect(rows[0]?.keysEncrypted).not.toContain(keys.auth);
    expect(rows[0]?.keysEncrypted).not.toContain(keys.p256dh);
  });

  it('el gerente ve quién tiene avisos activados, sin direcciones ni claves; el asesor no puede', async () => {
    await call('get', '/members', advisor).expect(403);
    const res = await call('get', '/members', manager).expect(200);
    const mine = (res.body.members as { userId: string; devices: number }[]).find((m) => m.devices >= 1);
    expect(mine).toBeDefined();
    expect(JSON.stringify(res.body)).not.toContain(endpoint);
    expect(JSON.stringify(res.body)).not.toContain(keys.auth);
    expect(Object.keys(res.body.members[0]).sort()).toEqual(['devices', 'lastSuccessAt', 'userId']);
  });

  it('el estado del equipo solo cuenta la cuenta activa', async () => {
    const own = await call('get', '/members', manager).expect(200);
    const foreignRes = await call('get', '/members', otherAccountOwner).expect(200);
    const ownUserIds = new Set((own.body.members as { userId: string }[]).map((m) => m.userId));
    for (const m of foreignRes.body.members as { userId: string }[]) expect(ownUserIds.has(m.userId)).toBe(false);
  });

  it('otro usuario de la cuenta no puede quitar el dispositivo ajeno', async () => {
    await call('delete', '/subscriptions', advisor).send({ endpoint }).expect(204);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(1);
  });

  it('el dueño de otra cuenta tampoco puede quitarlo', async () => {
    await call('delete', '/subscriptions', otherAccountOwner).send({ endpoint }).expect(204);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(1);
  });

  it('el dueño del dispositivo lo quita, y repetirlo no falla', async () => {
    await call('delete', '/subscriptions', manager).send({ endpoint }).expect(204);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(0);
    await call('delete', '/subscriptions', manager).send({ endpoint }).expect(204);
  });
});
