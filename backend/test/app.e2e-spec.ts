/**
 * E2E contra la base de demo (pnpm db:seed). Requiere Postgres y Redis de docker-compose.
 * Cubre: inicio de sesión, aislamiento entre cuentas y permisos por rol.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const PASSWORD = 'Redzy2026!';

describe('Redzy API (e2e)', () => {
  let app: INestApplication<App>;

  // El inicio de sesión está limitado (10/min por IP): se reutilizan las sesiones.
  const sessions = new Map<string, { token: string; accountId: string; cookie: string[] }>();
  async function login(email: string, fresh = false) {
    if (!fresh && sessions.has(email)) return sessions.get(email)!;
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    const s = { token: res.body.accessToken as string, accountId: res.body.user.accounts[0]?.id as string, cookie: res.headers['set-cookie'] as unknown as string[] };
    if (!fresh) sessions.set(email, s);
    return s;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rechaza credenciales inválidas sin revelar si el correo existe', async () => {
    const unknown = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'nadie@x.co', password: 'malamala' });
    const wrong = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'gerente@redzilla.co', password: 'malamala' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
  });

  it('la documentación interna de desarrollo (/api/docs) se genera con todos los módulos, como hace main.ts', () => {
    // Un esquema de zod que no se puede representar (por ejemplo z.coerce.date) hacía que la API no arrancara en desarrollo.
    const config = new DocumentBuilder()
      .setTitle('Redzy API')
      .setVersion('1.0')
      .addBearerAuth()
      .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Account-Id' }, 'account')
      .build();
    expect(() => SwaggerModule.createDocument(app, config)).not.toThrow();
  });

  it('exige sesión en las rutas privadas', async () => {
    await request(app.getHttpServer()).get('/api/conversations').expect(401);
  });

  it('rota el refresh token, tolera un reintento inmediato y cierra la sesión si reusan una llave vieja', async () => {
    const { cookie } = await login('gerente@redzilla.co', true);
    const first = await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', cookie).expect(200);
    expect(first.body.accessToken).toBeTruthy();
    // Reintento dentro del margen (respuesta perdida): se renueva y no se cierra nada.
    const retry = await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', cookie).expect(200);
    expect(retry.body.accessToken).toBeTruthy();
    // Pasado el margen, reusar la llave gastada es posible robo: se revoca todo.
    const prisma = app.get(PrismaService);
    await prisma.refreshToken.updateMany({ where: { revokedAt: { not: null } }, data: { revokedAt: new Date(Date.now() - 10 * 60_000) } });
    await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('aísla los datos entre cuentas', async () => {
    const demo = await login('gerente@redzilla.co');
    const other = await login('dueno@sonrisa.co');
    const list = await request(app.getHttpServer()).get('/api/conversations').set('authorization', `Bearer ${demo.token}`).set('x-account-id', demo.accountId).expect(200);
    const conversationId = list.body.items[0].id;

    // La otra empresa no ve la conversación ajena…
    await request(app.getHttpServer()).get(`/api/conversations/${conversationId}`).set('authorization', `Bearer ${other.token}`).set('x-account-id', other.accountId).expect(404);
    // …ni puede apuntar a la cuenta ajena con el encabezado.
    await request(app.getHttpServer()).get('/api/conversations').set('authorization', `Bearer ${other.token}`).set('x-account-id', demo.accountId).expect(403);
  });

  it('el asesor ve solo lo suyo y el observador no escribe', async () => {
    const manager = await login('gerente@redzilla.co');
    const advisor = await login('asesor2@redzilla.co');
    const viewer = await login('observador@redzilla.co');
    const meRes = await request(app.getHttpServer()).get('/api/auth/me').set('authorization', `Bearer ${advisor.token}`).expect(200);

    const all = await request(app.getHttpServer()).get('/api/conversations?view=all').set('authorization', `Bearer ${manager.token}`).set('x-account-id', manager.accountId).expect(200);
    const mine = await request(app.getHttpServer()).get('/api/conversations?view=all').set('authorization', `Bearer ${advisor.token}`).set('x-account-id', advisor.accountId).expect(200);
    expect(mine.body.items.length).toBeLessThan(all.body.items.length);
    expect(mine.body.items.every((c: { assigneeId: string }) => c.assigneeId === meRes.body.id)).toBe(true);

    const conversationId = all.body.items[0].id;
    await request(app.getHttpServer())
      .post(`/api/conversations/${conversationId}/messages`)
      .set('authorization', `Bearer ${viewer.token}`)
      .set('x-account-id', viewer.accountId)
      .send({ type: 'NOTE', body: 'hola' })
      .expect(403);
  });

  it('el panel central es solo para el operador', async () => {
    const manager = await login('gerente@redzilla.co');
    const operator = await login('operador@redzy.app');
    await request(app.getHttpServer()).get('/api/admin/accounts').set('authorization', `Bearer ${manager.token}`).expect(403);
    const res = await request(app.getHttpServer()).get('/api/admin/accounts').set('authorization', `Bearer ${operator.token}`).expect(200);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
  });

  it('valida la entrada con zod (400 en vez de 500)', async () => {
    const manager = await login('gerente@redzilla.co');
    await request(app.getHttpServer()).post('/api/tasks').set('authorization', `Bearer ${manager.token}`).set('x-account-id', manager.accountId).send({ title: '' }).expect(400);
  });
});
