/**
 * Videos vistos de «Aprende» (C5): marcar, desmarcar y listar, y aislamiento por persona y por cuenta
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
  userId: string;
}

describe('Videos vistos', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let advisor: Session;
  let colleague: Session;
  let otherAccountOwner: Session;

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string, userId: user.id };
  }
  const call = (method: 'get' | 'put' | 'delete', session: Session, path = '', accountId = session.accountId) =>
    request(app.getHttpServer())[method](`/api/ayuda/videos-vistos${path}`).set('authorization', `Bearer ${session.token}`).set('x-account-id', accountId);

  async function cleanup() {
    const users = [advisor, colleague, otherAccountOwner].map((s) => s.userId);
    await prisma.videoVisto.deleteMany({ where: { userId: { in: users } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    advisor = await login('asesor1@redzilla.co');
    colleague = await login('gerente@redzilla.co');
    otherAccountOwner = await login('dueno@sonrisa.co');
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  it('sin sesión se rechaza', async () => {
    await request(app.getHttpServer()).get('/api/ayuda/videos-vistos').expect(401);
    await request(app.getHttpServer()).put('/api/ayuda/videos-vistos/v1').expect(401);
    await request(app.getHttpServer()).delete('/api/ayuda/videos-vistos/v1').expect(401);
  });

  it('empieza vacío, marca, no duplica y desmarca', async () => {
    expect((await call('get', advisor).expect(200)).body).toEqual({ ids: [] });
    await call('put', advisor, '/v1').expect(200);
    await call('put', advisor, '/v1').expect(200);
    await call('put', advisor, '/v2').expect(200);
    expect((await call('get', advisor).expect(200)).body.ids.sort()).toEqual(['v1', 'v2']);
    expect(await prisma.videoVisto.count({ where: { userId: advisor.userId } })).toBe(2);
    await call('delete', advisor, '/v1').expect(200);
    expect((await call('get', advisor).expect(200)).body).toEqual({ ids: ['v2'] });
  });

  it('rechaza un id de video con caracteres raros', async () => {
    await call('put', advisor, '/' + encodeURIComponent('a b;c')).expect(400);
    await call('put', advisor, '/' + 'x'.repeat(65)).expect(400);
  });

  it('acepta justo 64 caracteres, guion bajo y mayúsculas', async () => {
    const id = 'Ab_' + 'x'.repeat(61);
    await call('put', advisor, '/' + id).expect(200);
    expect((await call('get', advisor).expect(200)).body.ids).toContain(id);
    await call('delete', advisor, '/' + id).expect(200);
  });

  it('otra persona de la misma cuenta no ve ni borra lo que marcaste', async () => {
    expect((await call('get', colleague).expect(200)).body).toEqual({ ids: [] });
    await call('delete', colleague, '/v2').expect(200);
    expect((await call('get', advisor).expect(200)).body).toEqual({ ids: ['v2'] });
  });

  it('con la cuenta bloqueada por falta de pago «Aprende» sigue funcionando, y el resto sigue cerrado', async () => {
    const antes = await prisma.account.findUniqueOrThrow({ where: { id: advisor.accountId }, select: { planVenceEl: true } });
    await prisma.account.update({ where: { id: advisor.accountId }, data: { planVenceEl: new Date(Date.now() - 3 * 86_400_000) } });
    try {
      // El bloqueo está activo: una ruta cualquiera de la cuenta responde CUENTA_BLOQUEADA.
      const cerrada = await request(app.getHttpServer()).get('/api/tags').set('authorization', `Bearer ${advisor.token}`).set('x-account-id', advisor.accountId).expect(403);
      expect(cerrada.body.code).toBe('CUENTA_BLOQUEADA');
      await call('put', advisor, '/v5').expect(200);
      expect((await call('get', advisor).expect(200)).body.ids).toContain('v5');
      await call('delete', advisor, '/v5').expect(200);
    } finally {
      await prisma.account.update({ where: { id: advisor.accountId }, data: { planVenceEl: antes.planVenceEl } });
    }
  });

  it('otra cuenta no ve lo marcado y no puede usar tu cuenta con su sesión', async () => {
    expect((await call('get', otherAccountOwner).expect(200)).body).toEqual({ ids: [] });
    await call('put', otherAccountOwner, '/v9', advisor.accountId).expect(403);
    await call('get', otherAccountOwner, '', advisor.accountId).expect(403);
    expect(await prisma.videoVisto.count({ where: { accountId: advisor.accountId, videoId: 'v9' } })).toBe(0);
  });
});
