/**
 * Consumo de la IA incluida en porcentaje del día (U6), por HTTP: lo ven dueño, administrador y gerente; el asesor no;
 * y una cuenta nunca ve las llamadas de otra.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Consumo del día de la IA incluida (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let propietario = { token: '', accountId: '' };
  let gerente = { token: '', accountId: '' };
  let asesor = { token: '', accountId: '' };
  let otraEmpresa = { token: '', accountId: '' };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  };
  const ver = (u: { token: string; accountId: string }) => request(app.getHttpServer()).get('/api/ai/daily-use').set({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const llamadas = (accountId: string, n: number) =>
    prisma.aiUsage.createMany({ data: Array.from({ length: n }, () => ({ accountId, task: 'REPLY' as const, provider: 'groq', model: 'm', usesPlatformKey: true, success: true })) });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    propietario = await login('daniel@redzilla.co');
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor2@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
  });

  afterEach(async () => {
    await prisma.aiUsage.deleteMany({ where: { accountId: { in: [propietario.accountId, otraEmpresa.accountId] } } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('sin sesión no entra (401) y el asesor tampoco (403)', async () => {
    await request(app.getHttpServer()).get('/api/ai/daily-use').expect(401);
    await ver(asesor).expect(403);
  });

  it('dueño y gerente ven llamadas de hoy, tope y porcentaje, y nada de dólares ni tokens', async () => {
    await llamadas(propietario.accountId, 3);
    for (const u of [propietario, gerente]) {
      const r = await ver(u).expect(200);
      expect(r.body.callsToday).toBe(3);
      expect(r.body.dailyCap).toBeGreaterThan(0);
      expect(r.body.percent).toBe(Math.min(100, Math.round((3 / r.body.dailyCap) * 100)));
      expect(Object.keys(r.body).sort()).toEqual(['callsToday', 'dailyCap', 'ownKeys', 'percent']);
    }
  });

  it('ownKeys sigue a la llave propia de la cuenta y no se contagia a otra', async () => {
    await prisma.aiProviderStep.create({ data: { accountId: propietario.accountId, role: 'ATENCION', position: 0, provider: 'gemini', model: 'gemini-2.0-flash', apiKey: 'cifrada' } });
    try {
      expect((await ver(propietario).expect(200)).body.ownKeys).toBe(true);
      expect((await ver(gerente).expect(200)).body.ownKeys).toBe(true);
      expect((await ver(otraEmpresa).expect(200)).body.ownKeys).toBe(false);
    } finally {
      await prisma.aiProviderStep.deleteMany({ where: { accountId: propietario.accountId } });
    }
  });

  it('otra cuenta no ve las llamadas de la mía', async () => {
    await llamadas(propietario.accountId, 5);
    const r = await ver(otraEmpresa).expect(200);
    expect(r.body.callsToday).toBe(0);
    expect(r.body.percent).toBe(0);
  });

  it('las pruebas de un cliente de otra cuenta no suben mi porcentaje', async () => {
    await llamadas(otraEmpresa.accountId, 4);
    const r = await ver(propietario).expect(200);
    expect(r.body.callsToday).toBe(0);
  });
});
