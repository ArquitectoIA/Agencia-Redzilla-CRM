/**
 * C1 · La bienvenida se marca por persona, de punta a punta contra la base de pruebas: pedirla sin sesión se rechaza,
 * marcarla solo toca a quien la pide (otra persona de otra cuenta no entra: regla 7) y `/auth/me` la informa.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Bienvenida por persona (C1)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const correoA = 'daniel@redzilla.co';
  const correoB = 'dueno@sonrisa.co';
  const original: Record<string, Date | null> = {};

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return res.body.accessToken as string;
  };
  const fecha = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).bienvenidaVistaAt;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    for (const email of [correoA, correoB]) original[email] = await fecha(email);
  });

  beforeEach(async () => {
    await prisma.user.updateMany({ where: { email: { in: [correoA, correoB] } }, data: { bienvenidaVistaAt: null } });
  });

  afterAll(async () => {
    for (const email of [correoA, correoB]) await prisma.user.update({ where: { email }, data: { bienvenidaVistaAt: original[email] ?? null } });
    await app.close();
  });

  it('sin sesión se rechaza', async () => {
    await request(app.getHttpServer()).post('/api/ayuda/bienvenida/vista').expect(401);
  });

  it('marcarla solo toca a quien la pide, no a otra persona de otra cuenta', async () => {
    const token = await login(correoA);
    await request(app.getHttpServer()).post('/api/ayuda/bienvenida/vista').set('authorization', `Bearer ${token}`).expect(200, { vista: true });
    expect(await fecha(correoA)).toBeInstanceOf(Date);
    expect(await fecha(correoB)).toBeNull();
  });

  it('`/auth/me` dice si la bienvenida ya se vio', async () => {
    const token = await login(correoA);
    const antes = await request(app.getHttpServer()).get('/api/auth/me').set('authorization', `Bearer ${token}`).expect(200);
    expect(antes.body.bienvenidaVista).toBe(false);
    await request(app.getHttpServer()).post('/api/ayuda/bienvenida/vista').set('authorization', `Bearer ${token}`).expect(200);
    const despues = await request(app.getHttpServer()).get('/api/auth/me').set('authorization', `Bearer ${token}`).expect(200);
    expect(despues.body.bienvenidaVista).toBe(true);
  });
});
