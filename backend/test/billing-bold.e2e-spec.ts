/**
 * A3 · Cobro de la suscripción con Bold: aviso firmado de punta a punta contra la base de pruebas, idempotencia,
 * activación de la demo y aislamiento entre cuentas (reglas 7, 9 y 11 de la constitución).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { createHmac } from 'node:crypto';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { BoldClient } from '../src/modules/billing/bold.client.js';

interface Session { token: string; accountId: string }

describe('Cobro con Bold', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Session;
  let advisor: Session;
  let manager: Session;
  let other: Session;
  const creados: string[] = [];

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const as = (method: 'get' | 'post', url: string, s: Session, accountId = s.accountId) =>
    request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`).set('x-account-id', accountId);

  /** Bold firma con secreto vacío en pruebas (BOLD_SANDBOX=true): HMAC-SHA256 del cuerpo en base64. */
  const firmar = (cuerpo: string, secreto = '') => createHmac('sha256', secreto).update(Buffer.from(cuerpo).toString('base64')).digest('hex');
  const aviso = (type: string, id: string, reference: string, total = 80_000) => JSON.stringify({ id, type, data: { payment_id: `bp-${id}`, amount: { currency: 'COP', total }, metadata: { reference } } });
  const enviar = (cuerpo: string, firma?: string) => {
    const r = request(app.getHttpServer()).post('/api/webhooks/bold').set('content-type', 'application/json');
    if (firma !== undefined) r.set('x-bold-signature', firma);
    return r.send(cuerpo);
  };
  async function pendiente(accountId: string) {
    const p = await prisma.subscriptionPayment.create({ data: { accountId, reference: `test-${Math.random().toString(36).slice(2)}`, amountCop: 80_000 } });
    creados.push(p.id);
    return p;
  }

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
    advisor = await login('asesor1@redzilla.co');
    manager = await login('gerente@redzilla.co');
    other = await login('dueno@sonrisa.co');
  });

  afterAll(async () => {
    await prisma.subscriptionPayment.deleteMany({ where: { accountId: { in: [owner.accountId, other.accountId] } } });
    await prisma.account.update({ where: { id: owner.accountId }, data: { plan: 'Básico', planVenceEl: null } });
    await app.close();
  });

  it('rechaza un aviso sin firma, con firma mala o alterado, y no activa nada', async () => {
    const p = await pendiente(owner.accountId);
    const cuerpo = aviso('SALE_APPROVED', `e-${p.id}`, p.reference);
    await enviar(cuerpo).expect(401);
    await enviar(cuerpo, firmar(cuerpo, 'otro')).expect(401);
    await enviar(cuerpo, 'no-es-hex').expect(401);
    await enviar(cuerpo.replace('80000', '1'), firmar(cuerpo)).expect(401);
    expect((await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
  });

  it('un aviso firmado activa la demo como Básico por un mes; repetirlo no suma otro mes', async () => {
    await prisma.account.update({ where: { id: owner.accountId }, data: { plan: 'Demo', planVenceEl: new Date(Date.now() + 86_400_000) } });
    const p = await pendiente(owner.accountId);
    const cuerpo = aviso('SALE_APPROVED', `ok-${p.id}`, p.reference);
    await enviar(cuerpo, firmar(cuerpo)).expect(200);
    const tras = await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } });
    expect(tras.plan).toBe('Básico');
    const dias = (tras.planVenceEl!.getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(27);
    expect(dias).toBeLessThan(32);
    const pago = await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: p.id } });
    expect(pago.status).toBe('APPROVED');
    expect(pago.boldEventId).toBe(`ok-${p.id}`);

    await enviar(cuerpo, firmar(cuerpo)).expect(200);
    await enviar(cuerpo, firmar(cuerpo)).expect(200);
    const repetido = await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } });
    expect(repetido.planVenceEl!.getTime()).toBe(tras.planVenceEl!.getTime());
  });

  it('un monto distinto no activa la cuenta', async () => {
    const antes = (await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } })).planVenceEl;
    const p = await pendiente(owner.accountId);
    const cuerpo = aviso('SALE_APPROVED', `mm-${p.id}`, p.reference, 5_000);
    await enviar(cuerpo, firmar(cuerpo)).expect(200);
    expect((await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('MISMATCH');
    expect((await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } })).planVenceEl).toEqual(antes);
  });

  it('un cobro rechazado queda anotado y no cambia la cuenta', async () => {
    const antes = (await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } })).planVenceEl;
    const p = await pendiente(owner.accountId);
    const cuerpo = aviso('SALE_REJECTED', `rj-${p.id}`, p.reference);
    await enviar(cuerpo, firmar(cuerpo)).expect(200);
    expect((await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('REJECTED');
    expect((await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } })).planVenceEl).toEqual(antes);
  });

  it('la ruta del aviso no pide sesión y una referencia desconocida responde 200 sin hacer nada', async () => {
    const cuerpo = aviso('SALE_APPROVED', 'x-desconocido', 'rz-no-existe');
    await enviar(cuerpo, firmar(cuerpo)).expect(200);
  });

  it('resumen y comprobante: sin sesión 401; otra cuenta no ve los pagos ni el comprobante ajeno', async () => {
    await request(app.getHttpServer()).get('/api/billing/subscription').expect(401);
    const mio = await prisma.subscriptionPayment.findFirstOrThrow({ where: { accountId: owner.accountId, status: 'APPROVED' } });
    const res = await as('get', '/api/billing/subscription', owner).expect(200);
    expect(res.body.precioMensualCop).toBe(80_000);
    expect(res.body.pagos.map((x: { id: string }) => x.id)).toContain(mio.id);
    const ajeno = await as('get', '/api/billing/subscription', other).expect(200);
    expect(ajeno.body.pagos).toEqual([]);
    await as('get', `/api/billing/payments/${mio.id}`, owner).expect(200);
    await as('get', `/api/billing/payments/${mio.id}`, other).expect(404);
    await as('get', '/api/billing/subscription', other, owner.accountId).expect(403);
  });

  it('«Pagar»: lo hace el dueño o el administrador, un asesor no, y entrega la dirección de Bold', async () => {
    const ok = await as('post', '/api/billing/checkout', owner).expect(201);
    expect(ok.body.url).toBe('https://checkout.bold.co/payment/LNK_prueba');
    const fila = await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: ok.body.id } });
    expect(fila).toMatchObject({ accountId: owner.accountId, status: 'PENDING', amountCop: 80_000 });
    await as('post', '/api/billing/checkout', advisor).expect(403);
    await as('post', '/api/billing/checkout', manager).expect(403);
    await request(app.getHttpServer()).post('/api/billing/checkout').expect(401);
  });
});
