/**
 * E2E de la API pública (PR 1: llaves y GET /v1/people) contra la base de demo.
 * Requiere Postgres y Redis de docker-compose, `pnpm db:migrate` y `pnpm db:seed`.
 */
// Tope bajo para llegar a él en la prueba; debe fijarse antes de que se lea la configuración.
vi.hoisted(() => {
  process.env.API_RATE_LIMIT_PER_MINUTE = '6';
});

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

  describe('PR 2: límites por llave y registro de llamadas', () => {
    const LIMIT = 6;

    it('C1/C2/C3: al pasar el tope hay 429 con Retry-After; otra llave sigue entrando; el contador es por llave', async () => {
      const a = await createKey('daniel@redzilla.co');
      const b = await createKey('daniel@redzilla.co');
      const get = (key: string) => request(app.getHttpServer()).get('/api/v1/people?take=1').set('authorization', `Bearer ${key}`);

      for (let i = 1; i <= LIMIT; i++) {
        const ok = await get(a.key).expect(200);
        expect(ok.headers['x-ratelimit-limit']).toBe(String(LIMIT));
        expect(ok.headers['x-ratelimit-remaining']).toBe(String(LIMIT - i));
      }
      const blocked = await get(a.key).expect(429);
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(60);
      expect(blocked.body.message).toContain('Superaste el límite');

      await get(b.key).expect(200);
    });

    it('C4: las peticiones rechazadas por llave inválida no consumen cupo de la llave real', async () => {
      const a = await createKey('daniel@redzilla.co');
      for (let i = 0; i < 10; i++) {
        await request(app.getHttpServer()).get('/api/v1/people').set('authorization', `Bearer rzk_${a.key.slice(4, 12)}_${'x'.repeat(43)}`).expect(401);
      }
      const ok = await request(app.getHttpServer()).get('/api/v1/people').set('authorization', `Bearer ${a.key}`).expect(200);
      expect(ok.headers['x-ratelimit-remaining']).toBe(String(LIMIT - 1));
    });

    it('C8/C9/C11: cada llamada queda registrada, también el 429, sin datos sensibles', async () => {
      const a = await createKey('daniel@redzilla.co');
      const get = (path: string) => request(app.getHttpServer()).get(path).set('authorization', `Bearer ${a.key}`);
      await get('/api/v1/people?take=1&search=ana').expect(200);
      await get('/api/v1/people/no-existe').expect(404);
      for (let i = 0; i < LIMIT; i++) await get('/api/v1/people?take=1');

      const calls = async () =>
        (await withSession(request(app.getHttpServer()).get(`/api/api-keys/${a.id}/calls?take=100`), a.session).expect(200)).body as {
          data: { method: string; route: string; status: number; durationMs: number; createdAt: string }[];
          nextCursor: string | null;
        };
      await vi.waitFor(async () => expect((await calls()).data.length).toBeGreaterThanOrEqual(LIMIT + 2));

      const { data } = await calls();
      expect(data.map((c) => c.status)).toContain(404);
      expect(data.map((c) => c.status)).toContain(429);
      expect(new Set(data.map((c) => c.route))).toEqual(new Set(['/v1/people', '/v1/people/:id']));
      expect(data.every((c) => c.method === 'GET' && Number.isInteger(c.durationMs) && c.durationMs >= 0)).toBe(true);
      // de la más nueva a la más antigua
      const times = data.map((c) => new Date(c.createdAt).getTime());
      expect(times).toEqual([...times].sort((x, y) => y - x));

      const json = JSON.stringify(data);
      for (const sensitive of [secretOf(a.key), 'no-existe', 'search', 'ana', 'authorization']) expect(json).not.toContain(sensitive);

      const rows = await prisma.apiCallLog.findMany({ where: { apiKeyId: a.id } });
      expect(JSON.stringify(rows)).not.toContain(secretOf(a.key));
      expect(new Set(rows.map((r) => r.accountId))).toEqual(new Set([a.session.accountId]));
    });

    it('C11: la paginación por cursor recorre las llamadas sin repetir', async () => {
      const a = await createKey('daniel@redzilla.co');
      for (let i = 0; i < 4; i++) await request(app.getHttpServer()).get('/api/v1/people?take=1').set('authorization', `Bearer ${a.key}`).expect(200);
      const page = (cursor?: string) =>
        withSession(request(app.getHttpServer()).get(`/api/api-keys/${a.id}/calls?take=3${cursor ? `&cursor=${cursor}` : ''}`), a.session).expect(200);
      await vi.waitFor(async () => expect((await prisma.apiCallLog.count({ where: { apiKeyId: a.id } })) >= 4).toBe(true));

      const first = await page();
      expect(first.body.data).toHaveLength(3);
      expect(first.body.nextCursor).toBeTruthy();
      const second = await page(first.body.nextCursor as string);
      expect(second.body.data).toHaveLength(1);
      expect(second.body.nextCursor).toBeNull();
      const ids = [...first.body.data, ...second.body.data].map((c: { id: string }) => c.id);
      expect(new Set(ids).size).toBe(4);
    });

    it('C12: otra cuenta no ve las llamadas de mi llave (404) y los demás roles no consultan (403)', async () => {
      const a = await createKey('daniel@redzilla.co');
      const other = await login('dueno@sonrisa.co');
      await withSession(request(app.getHttpServer()).get(`/api/api-keys/${a.id}/calls`), other).expect(404);
      for (const email of ['asesor1@redzilla.co', 'observador@redzilla.co', 'gerente@redzilla.co']) {
        await withSession(request(app.getHttpServer()).get(`/api/api-keys/${a.id}/calls`), await login(email)).expect(403);
      }
    });

    it('C15: las rutas que no son /v1 no escriben en el registro', async () => {
      const owner = await login('daniel@redzilla.co');
      // deja que terminen las escrituras asíncronas del registro de las pruebas anteriores
      await new Promise((resolve) => setTimeout(resolve, 500));
      const before = await prisma.apiCallLog.count();
      await withSession(request(app.getHttpServer()).get('/api/contacts'), owner).expect(200);
      await withSession(request(app.getHttpServer()).get('/api/api-keys'), owner).expect(200);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(await prisma.apiCallLog.count()).toBe(before);
    });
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
