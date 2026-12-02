/**
 * E2E de la API pública (PR 1: llaves y GET /v1/people) contra la base de demo.
 * Requiere Postgres y Redis de docker-compose, `pnpm db:migrate` y `pnpm db:seed`.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const PASSWORD = 'Redzy2026!';
/** El secreto va después de "rzk_" + 8 hex + "_" (13 caracteres); no se corta por "_" porque base64url puede contenerlo. */
const secretOf = (key: string) => key.slice(13);

describe('API pública: llaves y /v1/people (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const createdKeyIds: string[] = [];
  const sessions = new Map<string, { token: string; accountId: string }>();

  async function login(email: string) {
    if (sessions.has(email)) return sessions.get(email)!;
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    const session = { token: res.body.accessToken as string, accountId: res.body.user.accounts[0]?.id as string };
    sessions.set(email, session);
    return session;
  }
  const withSession = (req: request.Test, s: { token: string; accountId: string }) =>
    req.set('authorization', `Bearer ${s.token}`).set('x-account-id', s.accountId);

  async function createKey(email: string, body: Record<string, unknown> = { name: 'e2e', scopes: ['people:read'] }) {
    const s = await login(email);
    const res = await withSession(request(app.getHttpServer()).post('/api/api-keys'), s).send(body).expect(201);
    createdKeyIds.push(res.body.id as string);
    return { id: res.body.id as string, key: res.body.key as string, session: s };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.apiKey.deleteMany({ where: { id: { in: createdKeyIds } } });
    await app.close();
  });

  it('B4: solo propietario y administrador administran llaves', async () => {
    for (const email of ['asesor1@redzilla.co', 'observador@redzilla.co', 'gerente@redzilla.co']) {
      const s = await login(email);
      await withSession(request(app.getHttpServer()).post('/api/api-keys'), s).send({ name: 'x', scopes: ['people:read'] }).expect(403);
      await withSession(request(app.getHttpServer()).get('/api/api-keys'), s).expect(403);
    }
  });

  it('B7: rechaza permisos desconocidos, nombre vacío y vencimiento en el pasado', async () => {
    const s = await login('daniel@redzilla.co');
    const post = (body: unknown) => withSession(request(app.getHttpServer()).post('/api/api-keys'), s).send(body as object);
    await post({ name: 'x', scopes: ['people:write'] }).expect(400);
    await post({ name: 'x', scopes: [] }).expect(400);
    await post({ name: '  ', scopes: ['people:read'] }).expect(400);
    await post({ name: 'x', scopes: ['people:read'], expiresAt: '2020-01-01T00:00:00Z' }).expect(400);
  });

  it('B1/B2/B20: crea una llave que se ve una sola vez; la lista no trae secreto ni hash', async () => {
    const { id, key, session } = await createKey('daniel@redzilla.co');
    expect(key).toMatch(/^rzk_[a-f0-9]{8}_[A-Za-z0-9_-]{43}$/);

    const list = await withSession(request(app.getHttpServer()).get('/api/api-keys'), session).expect(200);
    const mine = (list.body as { id: string }[]).find((k) => k.id === id);
    expect(mine).toMatchObject({ name: 'e2e', scopes: ['people:read'], revoked: false });
    const secret = secretOf(key);
    expect(JSON.stringify(list.body)).not.toContain(secret);
    expect(JSON.stringify(list.body)).not.toContain('keyHash');

    const row = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(row)).not.toContain(secret);
  });

  it('B9: sin llave o con una inventada, /v1 responde 401 con el mismo mensaje', async () => {
    const none = await request(app.getHttpServer()).get('/api/v1/people').expect(401);
    const fake = await request(app.getHttpServer())
      .get('/api/v1/people')
      .set('authorization', `Bearer rzk_${'0'.repeat(8)}_${'a'.repeat(43)}`)
      .expect(401);
    expect(none.body.message).toBe(fake.body.message);
  });

  it('B13: un token de sesión no sirve en /v1 y una llave no sirve en las demás rutas', async () => {
    const owner = await login('daniel@redzilla.co');
    await request(app.getHttpServer()).get('/api/v1/people').set('authorization', `Bearer ${owner.token}`).expect(401);

    const { key } = await createKey('daniel@redzilla.co');
    await request(app.getHttpServer()).get('/api/contacts').set('authorization', `Bearer ${key}`).set('x-account-id', owner.accountId).expect(401);
    await request(app.getHttpServer()).get('/api/api-keys').set('authorization', `Bearer ${key}`).set('x-account-id', owner.accountId).expect(401);
  });

  it('B15/B16/B17/B19: lee solo las personas de la cuenta de la llave y con el contrato público', async () => {
    const demo = await createKey('daniel@redzilla.co');
    const other = await createKey('dueno@sonrisa.co');
    const get = (path: string, key: string) => request(app.getHttpServer()).get(path).set('authorization', `Bearer ${key}`);

    const demoList = await get('/api/v1/people?take=100', demo.key).expect(200);
    const otherList = await get('/api/v1/people?take=100', other.key).expect(200);
    const demoIds = (demoList.body.data as { id: string }[]).map((p) => p.id);
    const otherIds = (otherList.body.data as { id: string }[]).map((p) => p.id);
    expect(demoIds.length).toBeGreaterThan(0);
    expect(demoIds.filter((id) => otherIds.includes(id))).toEqual([]);

    // Cada persona de la lista de la cuenta demo pertenece a la cuenta demo.
    const owners = await prisma.person.findMany({ where: { id: { in: demoIds } }, select: { accountId: true } });
    expect(new Set(owners.map((o) => o.accountId))).toEqual(new Set([demo.session.accountId]));

    // Contrato público: solo los campos acordados.
    const first = demoList.body.data[0] as Record<string, unknown>;
    expect(Object.keys(first).sort()).toEqual(['city', 'createdAt', 'customFields', 'id', 'identifiers', 'language', 'name', 'tags', 'updatedAt']);

    // Por id: la propia sí, la ajena es 404 (no 403, para no confirmar que existe).
    await get(`/api/v1/people/${demoIds[0]}`, demo.key).expect(200);
    await get(`/api/v1/people/${demoIds[0]}`, other.key).expect(404);
    await get(`/api/v1/people/${otherIds[0]}`, demo.key).expect(404);
  });

  it('B3/B10: al revocar la llave deja de entrar, y revocar de nuevo no falla', async () => {
    const { id, key, session } = await createKey('daniel@redzilla.co');
    await request(app.getHttpServer()).get('/api/v1/people').set('authorization', `Bearer ${key}`).expect(200);

    await withSession(request(app.getHttpServer()).delete(`/api/api-keys/${id}`), session).expect(200);
    await withSession(request(app.getHttpServer()).delete(`/api/api-keys/${id}`), session).expect(200);
    await request(app.getHttpServer()).get('/api/v1/people').set('authorization', `Bearer ${key}`).expect(401);
  });

  it('B5: otra cuenta no puede revocar mis llaves', async () => {
    const { id, key } = await createKey('daniel@redzilla.co');
    const other = await login('dueno@sonrisa.co');
    await withSession(request(app.getHttpServer()).delete(`/api/api-keys/${id}`), other).expect(404);
    await request(app.getHttpServer()).get('/api/v1/people').set('authorization', `Bearer ${key}`).expect(200);
  });

  it('B8: crear y revocar quedan en la auditoría sin el secreto', async () => {
    const { id, key, session } = await createKey('daniel@redzilla.co');
    await withSession(request(app.getHttpServer()).delete(`/api/api-keys/${id}`), session).expect(200);
    const logs = await prisma.auditLog.findMany({ where: { entity: 'ApiKey', entityId: id } });
    expect(logs.map((l) => l.action).sort()).toEqual(['api_key.created', 'api_key.revoked']);
    expect(secretOf(key).length).toBe(43);
    expect(JSON.stringify(logs)).not.toContain(secretOf(key));
  });
});
