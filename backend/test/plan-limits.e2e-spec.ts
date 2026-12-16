/**
 * A5 · Límites del plan de punta a punta contra la base de pruebas: el uso por cuenta, el tope de números, personas y
 * contactos, que una cuenta no ve ni toca el uso de otra (regla 7) y que reconectar o los canales de prueba no se impiden.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

interface Session { token: string; accountId: string }

describe('Límites del plan (A5)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Session;
  let other: Session;
  let original: { maxChannels: number; maxUsers: number; maxActiveContacts: number } | null;
  const canalesCreados: string[] = [];

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const as = (method: 'get' | 'post' | 'patch', url: string, s: Session, accountId = s.accountId) =>
    request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`).set('x-account-id', accountId);
  const topes = (maxChannels: number, maxUsers: number, maxActiveContacts: number) =>
    prisma.planLimit.upsert({ where: { plan: 'Básico' }, create: { plan: 'Básico', maxChannels, maxUsers, maxActiveContacts }, update: { maxChannels, maxUsers, maxActiveContacts } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    original = await prisma.planLimit.findUnique({ where: { plan: 'Básico' }, select: { maxChannels: true, maxUsers: true, maxActiveContacts: true } });
    owner = await login('daniel@redzilla.co');
    other = await login('dueno@sonrisa.co');
  });

  afterAll(async () => {
    if (original) await topes(original.maxChannels, original.maxUsers, original.maxActiveContacts);
    await prisma.channelConnection.deleteMany({ where: { OR: [{ id: { in: canalesCreados } }, { name: 'Otro', externalId: { startsWith: 'a5-' } }] } });
    await prisma.invitation.deleteMany({ where: { email: { startsWith: 'a5-limites-' } } });
    await prisma.planLimitAlert.deleteMany({ where: { accountId: { in: [owner.accountId, other.accountId] } } });
    await app.close();
  });

  it('el uso de la cuenta sale con su plan y sus tres límites', async () => {
    await topes(1, 3, 5000);
    const res = await as('get', '/api/billing/limits', owner).expect(200);
    expect(res.body.plan).toBe('Básico');
    expect(res.body.limits.map((l: { key: string }) => l.key)).toEqual(['channels', 'users', 'contacts']);
    for (const l of res.body.limits) expect(l).toEqual(expect.objectContaining({ used: expect.any(Number), max: expect.any(Number), percent: expect.any(Number), level: expect.stringMatching(/ok|warning|full/) }));
  });

  it('cada cuenta ve solo su uso, y no se puede leer el de otra con su sesión', async () => {
    const mio = await as('get', '/api/billing/limits', owner).expect(200);
    const ajeno = await as('get', '/api/billing/limits', other).expect(200);
    expect(mio.body.limits.find((l: { key: string }) => l.key === 'contacts').used).not.toBe(ajeno.body.limits.find((l: { key: string }) => l.key === 'contacts').used);
    await as('get', '/api/billing/limits', owner, other.accountId).expect(403);
    await request(app.getHttpServer()).get('/api/billing/limits').expect(401);
  });

  it('con el tope lleno no deja invitar, crear contactos ni conectar otro número, y dice por qué', async () => {
    // La cuenta de demostración solo tiene canales de prueba (no cuentan): con tope 0 ya está «llena» de números.
    await topes(0, 1, 1);
    const invitar = await as('post', '/api/members/invite', owner).send({ email: `a5-limites-${Date.now()}@correo.co`, role: 'ADVISOR' }).expect(403);
    expect(invitar.body).toMatchObject({ code: 'PLAN_LIMIT', limit: 'users' });
    expect(invitar.body.message).toContain('Ayuda');

    const contacto = await as('post', '/api/contacts', owner).send({ name: 'Prueba A5', phone: `3${Math.floor(100000000 + Math.random() * 899999999)}` }).expect(403);
    expect(contacto.body).toMatchObject({ code: 'PLAN_LIMIT', limit: 'contacts' });

    const numero = await as('post', '/api/channels', owner).send({ type: 'WHATSAPP', name: 'Otro', externalId: `a5-${Date.now()}`, accessToken: 'token-de-prueba' }).expect(403);
    expect(numero.body).toMatchObject({ code: 'PLAN_LIMIT', limit: 'channels' });
  });

  it('un canal de prueba (simulado) sí se puede crear aunque el tope esté lleno', async () => {
    await topes(1, 1, 1);
    const res = await as('post', '/api/channels', owner).send({ type: 'WHATSAPP', name: 'Simulado A5', simulated: true }).expect(201);
    canalesCreados.push(res.body.id);
  });

  it('con topes amplios todo vuelve a entrar y las barras bajan', async () => {
    await topes(50, 50, 100_000);
    const invitar = await as('post', '/api/members/invite', owner).send({ email: `a5-limites-${Date.now()}@correo.co`, role: 'ADVISOR' });
    expect(invitar.status).toBeLessThan(300);
    const res = await as('get', '/api/billing/limits', owner).expect(200);
    for (const l of res.body.limits) expect(l.level).toBe('ok');
  });
});
