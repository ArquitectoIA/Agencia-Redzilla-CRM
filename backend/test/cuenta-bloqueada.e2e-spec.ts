/**
 * A4 · Cuenta bloqueada por falta de pago, de punta a punta contra la base de pruebas: al vencer solo deja ver la cuenta,
 * pagar y desconectar el WhatsApp; al pagar vuelve sola; otra cuenta no entra (regla 7 de la constitución).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { createHmac } from 'node:crypto';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';
import { BoldClient } from '../src/modules/billing/bold.client.js';

interface Session { token: string; accountId: string }

describe('Cuenta bloqueada por falta de pago', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Session;
  let other: Session;
  let canalId: string;
  const original: { plan?: string; planVenceEl?: Date | null } = {};

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const as = (method: 'get' | 'post' | 'patch', url: string, s: Session, accountId = s.accountId) =>
    request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`).set('x-account-id', accountId);
  const vencer = (accountId: string, planVenceEl: Date | null) => prisma.account.update({ where: { id: accountId }, data: { planVenceEl } });
  const firmar = (cuerpo: string) => createHmac('sha256', '').update(Buffer.from(cuerpo).toString('base64')).digest('hex');

  beforeAll(async () => {
    process.env.BOLD_SANDBOX = 'true';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BoldClient)
      .useValue({ crearLink: async () => 'https://checkout.bold.co/payment/LNK_prueba' })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    owner = await login('daniel@redzilla.co');
    other = await login('dueno@sonrisa.co');
    const cuenta = await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } });
    original.plan = cuenta.plan;
    original.planVenceEl = cuenta.planVenceEl;
    const canal = await prisma.channelConnection.findFirstOrThrow({ where: { accountId: owner.accountId } });
    canalId = canal.id;
  });

  afterAll(async () => {
    await prisma.channelConnection.update({ where: { id: canalId }, data: { status: 'CONNECTED' } });
    await prisma.subscriptionPayment.deleteMany({ where: { accountId: owner.accountId } });
    await prisma.account.update({ where: { id: owner.accountId }, data: { plan: original.plan, planVenceEl: original.planVenceEl } });
    await app.close();
  });

  it('al día: todo funciona como siempre', async () => {
    await vencer(owner.accountId, new Date(Date.now() + 86_400_000));
    await as('get', '/api/conversations', owner).expect(200);
  });

  it('sin fecha: nunca se bloquea', async () => {
    await vencer(owner.accountId, null);
    await as('get', '/api/conversations', owner).expect(200);
  });

  it('vencida: el servidor cierra todo con el código CUENTA_BLOQUEADA, el mismo día, sin proceso que la marque', async () => {
    await vencer(owner.accountId, new Date(Date.now() - 1000));
    for (const url of ['/api/conversations', '/api/contacts', '/api/automations', '/api/broadcasts', '/api/sequences']) {
      const res = await as('get', url, owner).expect(403);
      expect(res.body.code, url).toBe('CUENTA_BLOQUEADA');
    }
  });

  it('vencida: sí deja ver la cuenta, ver la suscripción, pagar y ver los canales', async () => {
    const cuenta = await as('get', '/api/account', owner).expect(200);
    expect(cuenta.body.planVenceEl).toBeTruthy();
    await as('get', '/api/billing/subscription', owner).expect(200);
    const pago = await as('post', '/api/billing/checkout', owner).expect(201);
    expect(pago.body.url).toContain('bold.co');
    await as('get', '/api/channels', owner).expect(200);
  });

  it('vencida: solo se puede desconectar el WhatsApp, nada más del canal', async () => {
    await as('patch', `/api/channels/${canalId}`, owner).send({ name: 'Otro nombre' }).expect(403);
    await as('patch', `/api/channels/${canalId}`, owner).send({ status: 'CONNECTED' }).expect(403);
    await as('patch', `/api/channels/${canalId}`, owner).send({ status: 'DISCONNECTED', accessToken: 'robado' }).expect(403);
    const sinTocar = await prisma.channelConnection.findUniqueOrThrow({ where: { id: canalId } });
    expect(sinTocar.status).toBe('CONNECTED');
    await as('patch', `/api/channels/${canalId}`, owner).send({ status: 'DISCONNECTED' }).expect(200);
    expect((await prisma.channelConnection.findUniqueOrThrow({ where: { id: canalId } })).status).toBe('DISCONNECTED');
  });

  it('vencida: los mensajes que llegan se guardan en la bandeja (nada se descarta)', async () => {
    const persona = await prisma.person.findFirstOrThrow({ where: { accountId: owner.accountId } });
    const canal = await prisma.channelConnection.findUniqueOrThrow({ where: { id: canalId } });
    const externalMessageId = `wamid.a4-${Date.now()}`;
    const r = await app.get(InboxService).ingestInbound(
      { accountId: owner.accountId, channelId: canal.id, externalMessageId, from: { identifiers: [{ type: 'PHONE', value: `a4-${Date.now()}` }] }, type: 'TEXT', body: 'Hola, ¿siguen atendiendo?', timestamp: new Date().toISOString() },
      persona.id,
    );
    expect(r).toBeTruthy();
    const guardado = await prisma.message.findFirst({ where: { accountId: owner.accountId, externalId: externalMessageId } });
    expect(guardado?.body).toBe('Hola, ¿siguen atendiendo?');
  });

  it('vencida: los datos no se borran', async () => {
    expect(await prisma.conversation.count({ where: { accountId: owner.accountId } })).toBeGreaterThan(0);
    expect(await prisma.person.count({ where: { accountId: owner.accountId } })).toBeGreaterThan(0);
  });

  it('otra cuenta no entra a la cuenta bloqueada ni puede desconectar su canal', async () => {
    await as('get', '/api/billing/subscription', other, owner.accountId).expect(403);
    await as('patch', `/api/channels/${canalId}`, other).send({ status: 'DISCONNECTED' }).expect(404);
    const res = await as('get', '/api/billing/subscription', other).expect(200);
    expect(res.body.pagos).toEqual([]);
  });

  it('el bloqueo de una cuenta no toca a las demás', async () => {
    await as('get', '/api/conversations', other).expect(200);
  });

  it('el administrador de la plataforma nunca queda bloqueado', async () => {
    const plataforma = await prisma.user.findFirst({ where: { isPlatformAdmin: true }, select: { email: true } });
    if (!plataforma) return;
    const s = await login(plataforma.email);
    await as('get', '/api/conversations', s, owner.accountId).expect(200);
  });

  it('al pagar se reactiva sola, sin que el equipo toque nada, y todo queda como estaba', async () => {
    const pago = await prisma.subscriptionPayment.findFirstOrThrow({ where: { accountId: owner.accountId, status: 'PENDING' } });
    const cuerpo = JSON.stringify({ id: `a4-${pago.id}`, type: 'SALE_APPROVED', data: { payment_id: `bp-${pago.id}`, amount: { currency: 'COP', total: pago.amountCop }, metadata: { reference: pago.reference } } });
    await request(app.getHttpServer()).post('/api/webhooks/bold').set('content-type', 'application/json').set('x-bold-signature', firmar(cuerpo)).send(cuerpo).expect(200);
    await as('get', '/api/conversations', owner).expect(200);
    expect(await prisma.conversation.count({ where: { accountId: owner.accountId } })).toBeGreaterThan(0);
  });
});
