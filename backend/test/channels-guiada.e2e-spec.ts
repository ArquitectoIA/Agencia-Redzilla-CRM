/**
 * B1 · Conexión guiada de WhatsApp de punta a punta contra la base de pruebas, con un Meta de mentira: quién puede usarla, que el token
 * queda cifrado y no sale, que reconectar actualiza la misma fila y que una cuenta no puede quedarse con el número de otra (regla 7).
 */
import { vi } from 'vitest';

vi.hoisted(() => {
  process.env.META_APP_ID = '98765432101';
  process.env.META_EMBEDDED_CONFIG_ID = '44556677';
  process.env.META_APP_SECRET ||= 'secreto-de-prueba-b1-0123456789';
});

import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../src/infrastructure/crypto/crypto.service.js';

interface Session { token: string; accountId: string }

const TOKEN_DE_META = 'TOKEN-DEL-CLIENTE-B1-NO-DEBE-SALIR';
const NUMERO = '90000000011';
const NUMERO_COEXISTENCIA = '90000000012';

describe('Conexión guiada de WhatsApp (B1)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Session;
  let other: Session;
  let asesor: Session;
  let crypto: CryptoService;
  const registros: string[] = [];
  const suscripciones: string[] = [];
  const enCoexistencia = new Set<string>();
  const fetchReal = globalThis.fetch;

  /** Un Meta de mentira solo para graph.facebook.com; todo lo demás sigue por el fetch real. */
  const metaDeMentira = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://graph.facebook.com/')) return fetchReal(input, init);
    const ok = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200 });
    if (url.includes('/oauth/access_token')) return ok({ access_token: TOKEN_DE_META, token_type: 'bearer' });
    if (url.includes('/phone_numbers')) return ok({ data: [{ id: url.includes('/555001/') ? NUMERO : NUMERO_COEXISTENCIA }] });
    if (url.includes('/register')) {
      registros.push(url);
      return ok({ success: true });
    }
    if (url.includes('/subscribed_apps')) {
      suscripciones.push(url);
      return ok({ success: true });
    }
    const id = /graph\.facebook\.com\/[^/]+\/(\d+)\?/.exec(url)?.[1] ?? '';
    return ok({ display_phone_number: '+57 300 123 4567', verified_name: 'Negocio de Prueba B1', is_on_biz_app: enCoexistencia.has(id) });
  });

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const as = (method: 'get' | 'post', url: string, s: Session) => request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`).set('x-account-id', s.accountId);
  const conectar = (s: Session, extra: Record<string, unknown> = {}) => as('post', '/api/channels/whatsapp/guiada', s).send({ code: 'CODIGO-LARGO-DE-META-B1', wabaId: '555001', ...extra });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    crypto = moduleRef.get(CryptoService);
    owner = await login('daniel@redzilla.co');
    other = await login('dueno@sonrisa.co');
    asesor = await login('asesor1@redzilla.co');
    await prisma.channelConnection.deleteMany({ where: { externalId: { in: [NUMERO, NUMERO_COEXISTENCIA] } } });
    vi.stubGlobal('fetch', metaDeMentira);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma.channelConnection.deleteMany({ where: { externalId: { in: [NUMERO, NUMERO_COEXISTENCIA] } } });
    await app.close();
  });

  it('sin sesión no entra, y el asesor tampoco: solo propietario y administrador', async () => {
    await request(app.getHttpServer()).get('/api/channels/whatsapp/guiada').expect(401);
    await request(app.getHttpServer()).post('/api/channels/whatsapp/guiada').send({ code: 'CODIGO-LARGO-DE-META-B1', wabaId: '555001' }).expect(401);
    await as('get', '/api/channels/whatsapp/guiada', asesor).expect(403);
    await conectar(asesor).expect(403);
  });

  it('la configuración trae solo lo público', async () => {
    const res = await as('get', '/api/channels/whatsapp/guiada', owner).expect(200);
    expect(res.body).toEqual({ disponible: true, appId: '98765432101', configId: '44556677', graphVersion: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toContain(process.env.META_APP_SECRET!);
  });

  it('rechaza un cuerpo mal formado antes de hablar con Meta', async () => {
    metaDeMentira.mockClear();
    await conectar(owner, { code: 'x' }).expect(400);
    await conectar(owner, { wabaId: 'no-es-numero' }).expect(400);
    expect(metaDeMentira).not.toHaveBeenCalled();
  });

  it('conecta un número nuevo: el token queda cifrado, no sale, y el número queda limpio', async () => {
    const res = await conectar(owner).expect(201);
    expect(JSON.stringify(res.body)).not.toContain(TOKEN_DE_META);
    expect(res.body).toMatchObject({ name: 'Negocio de Prueba B1', displayIdentifier: '573001234567', status: 'CONNECTED', settings: { simulated: false, mode: 'API' } });
    const fila = await prisma.channelConnection.findFirstOrThrow({ where: { type: 'WHATSAPP', externalId: NUMERO } });
    expect(fila.accountId).toBe(owner.accountId);
    expect(fila.credentials).toBeTruthy();
    expect(fila.credentials).not.toContain(TOKEN_DE_META);
    // Descifrado, trae el token, la cuenta de WhatsApp y el PIN con el que se registró el número.
    expect(JSON.parse(crypto.decrypt(fila.credentials!))).toEqual({ accessToken: TOKEN_DE_META, wabaId: '555001', pin: expect.stringMatching(/^\d{6}$/) });
    expect(registros.some((u) => u.includes(`/${NUMERO}/register`))).toBe(true);
    // Sin esta suscripción Meta no avisaría de los mensajes de esta cuenta de WhatsApp.
    expect(suscripciones.some((u) => u.includes('/555001/subscribed_apps'))).toBe(true);
  });

  it('reconectar actualiza la misma fila y no crea otra', async () => {
    const antes = await prisma.channelConnection.findFirstOrThrow({ where: { type: 'WHATSAPP', externalId: NUMERO } });
    await conectar(owner).expect(201);
    const filas = await prisma.channelConnection.findMany({ where: { type: 'WHATSAPP', externalId: NUMERO } });
    expect(filas).toHaveLength(1);
    expect(filas[0]!.id).toBe(antes.id);
  });

  it('otra cuenta no puede quedarse con ese número: error claro, sin decir de cuál, y la fila no se mueve', async () => {
    const res = await conectar(other).expect(409);
    expect(res.body.code).toBe('NUMERO_EN_USO');
    expect(JSON.stringify(res.body)).not.toContain(owner.accountId);
    const fila = await prisma.channelConnection.findFirstOrThrow({ where: { type: 'WHATSAPP', externalId: NUMERO } });
    expect(fila.accountId).toBe(owner.accountId);
  });

  it('un número en coexistencia queda marcado y no se registra de nuevo', async () => {
    // El plan Básico admite 1 número (A5): se quita el de la prueba anterior para que haya cupo.
    await prisma.channelConnection.deleteMany({ where: { externalId: NUMERO } });
    enCoexistencia.add(NUMERO_COEXISTENCIA);
    registros.length = 0;
    const res = await conectar(owner, { wabaId: '555002', coexistencia: true }).expect(201);
    expect(res.body.settings).toMatchObject({ mode: 'COEXISTENCE' });
    expect(registros).toEqual([]);
    const fila = await prisma.channelConnection.findFirstOrThrow({ where: { type: 'WHATSAPP', externalId: NUMERO_COEXISTENCIA } });
    expect(fila.accountId).toBe(owner.accountId);
  });
});
