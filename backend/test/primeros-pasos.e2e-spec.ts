/**
 * C2 · «Primeros pasos» de punta a punta contra la base de pruebas: sin sesión no entra, otra cuenta no puede leer ni marcar los pasos
 * de esta (regla 7), un asesor no ve pasos de configuración, las cuentas antiguas no ven la lista y abrir la IA cumple dos pasos.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

interface Session { token: string; accountId: string }

describe('Primeros pasos (C2)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Session;
  let other: Session;
  let asesor: Session;
  const originales = new Map<string, { primerosPasosActivos: boolean; iaRevisadaAt: Date | null }>();

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const as = (method: 'get' | 'post', url: string, s: Session, cuenta = s.accountId) =>
    request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`).set('x-account-id', cuenta);
  const estado = async (s: Session) => (await as('get', '/api/ayuda/primeros-pasos', s).expect(200)).body;
  const activar = (id: string, activo: boolean) => prisma.account.update({ where: { id }, data: { primerosPasosActivos: activo, iaRevisadaAt: null } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    owner = await login('daniel@redzilla.co');
    other = await login('dueno@sonrisa.co');
    asesor = await login('asesor1@redzilla.co');
    for (const id of [owner.accountId, other.accountId]) {
      const a = await prisma.account.findUniqueOrThrow({ where: { id }, select: { primerosPasosActivos: true, iaRevisadaAt: true } });
      originales.set(id, a);
    }
  });

  beforeEach(async () => {
    await activar(owner.accountId, true);
    await activar(other.accountId, true);
  });

  afterAll(async () => {
    for (const [id, a] of originales) await prisma.account.update({ where: { id }, data: a });
    await app.close();
  });

  it('sin sesión se rechaza', async () => {
    await request(app.getHttpServer()).get('/api/ayuda/primeros-pasos').expect(401);
    await request(app.getHttpServer()).post('/api/ayuda/primeros-pasos/ia').expect(401);
  });

  it('otra cuenta no entra: pedir los pasos de una cuenta ajena se rechaza', async () => {
    await as('get', '/api/ayuda/primeros-pasos', other, owner.accountId).expect(403);
    await as('post', '/api/ayuda/primeros-pasos/ia', other, owner.accountId).expect(403);
    expect((await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } })).iaRevisadaAt).toBeNull();
  });

  it('el propietario de una cuenta nueva ve cinco pasos y abrir la IA cumple dos', async () => {
    const antes = await estado(owner);
    expect(antes.visible).toBe(true);
    expect(antes.total).toBe(5);
    expect(antes.pasos.find((p: { id: string }) => p.id === 'ia').hecho).toBe(false);
    await as('post', '/api/ayuda/primeros-pasos/ia', owner).expect(200, { registrada: true });
    const despues = await estado(owner);
    expect(despues.pasos.filter((p: { hecho: boolean }) => p.hecho).map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining(['ia', 'redzy']));
    // Marcar en una cuenta no toca la otra.
    expect((await prisma.account.findUniqueOrThrow({ where: { id: other.accountId } })).iaRevisadaAt).toBeNull();
  });

  it('las cuentas que ya existían no ven la lista', async () => {
    await activar(owner.accountId, false);
    expect((await estado(owner)).visible).toBe(false);
  });

  it('un asesor invitado no ve pasos de configuración ni puede cumplirlos', async () => {
    expect((await estado(asesor)).visible).toBe(false);
    await as('post', '/api/ayuda/primeros-pasos/ia', asesor).expect(200, { registrada: false });
    expect((await prisma.account.findUniqueOrThrow({ where: { id: asesor.accountId } })).iaRevisadaAt).toBeNull();
  });
});
