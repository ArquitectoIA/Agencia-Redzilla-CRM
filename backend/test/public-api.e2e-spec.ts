/**
 * E2E de la API pública (PR 1: llaves y GET /v1/people) contra la base de demo.
 * Requiere Postgres y Redis de docker-compose, `pnpm db:migrate` y `pnpm db:seed`.
 */
// Tope bajo para llegar a él en la prueba; debe fijarse antes de que se lea la configuración.
vi.hoisted(() => {
  process.env.API_RATE_LIMIT_PER_MINUTE = '30';
});

import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { normalizePhone } from '../src/modules/identity/phone.js';
import { requestFingerprint, STALE_IN_PROGRESS_MS } from '../src/modules/public-api/idempotency.js';
import { IdempotencyService } from '../src/modules/public-api/idempotency.service.js';
import { mountPublicApiDocs } from '../src/modules/public-api/public-api-docs.js';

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
    mountPublicApiDocs(app, true); // igual que main.ts
    await app.init();
    prisma = app.get(PrismaService);
  });

  // Una cuenta admite 25 llaves activas: se borran las de cada prueba al terminar para no toparse con ese tope.
  afterEach(async () => {
    await prisma.apiKey.deleteMany({ where: { id: { in: createdKeyIds } } });
    createdKeyIds.length = 0;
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
    await post({ name: 'x', scopes: ['people:delete'] }).expect(400);
    await post({ name: 'x', scopes: ['people:read', 'inventada'] }).expect(400);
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
    const LIMIT = 30;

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

  describe('PR 3: POST /v1/people con idempotencia y GET /v1/tags', () => {
    const createdPeople: string[] = [];
    const runDigits = String(Math.floor(Math.random() * 900) + 100);
    let counter = 0;
    const newPhone = () => `3009${runDigits}${String(++counter).padStart(3, '0')}`;
    const SCOPES = ['people:read', 'people:write', 'tags:read'];
    const writer = (email = 'daniel@redzilla.co') => createKey(email, { name: 'e2e-escritura', scopes: SCOPES });

    const send = (key: string, body: object | undefined, idempotencyKey?: string) => {
      const req = request(app.getHttpServer()).post('/api/v1/people').set('authorization', `Bearer ${key}`);
      return (idempotencyKey ? req.set('idempotency-key', idempotencyKey) : req).send(body);
    };
    /** Como `send`, pero apunta la persona creada para borrarla al final. */
    const create = (key: string, body: object, idempotencyKey: string) => {
      const done = send(key, body, idempotencyKey).then((res) => {
        if (res.body?.id) createdPeople.push(res.body.id as string);
        return res;
      });
      // Permite `.expect(201)` como en supertest, sobre la respuesta ya registrada.
      return Object.assign(done, {
        expect: async (status: number) => {
          const res = await done;
          expect(res.status, JSON.stringify(res.body)).toBe(status);
          return res;
        },
      });
    };
    const personByPhone = (accountId: string, phone: string) =>
      prisma.personIdentifier.findMany({ where: { accountId, type: 'PHONE', value: normalizePhone(phone)! }, include: { person: true } });

    afterAll(async () => {
      if (!createdPeople.length) return;
      await prisma.domainEvent.deleteMany({ where: { type: 'contact.created', OR: createdPeople.map((id) => ({ payload: { path: ['personId'], equals: id } })) } });
      await prisma.person.deleteMany({ where: { id: { in: createdPeople } } });
    });

    it('D1/D3/D7: crea la persona en la cuenta de la llave, sin dueño, con el teléfono normalizado y publica contact.created', async () => {
      const { key, session } = await writer();
      const phone = newPhone();
      const res = await create(key, { name: 'Ana e2e', phone: `+57 ${phone.slice(0, 3)} ${phone.slice(3)}` }, 'crear-ana-e2e-01').expect(201);
      expect(Object.keys(res.body).sort()).toEqual(['city', 'createdAt', 'customFields', 'id', 'identifiers', 'language', 'name', 'tags', 'updatedAt']);
      expect(res.body.identifiers).toEqual([{ type: 'PHONE', value: normalizePhone(phone) }]);

      const stored = await prisma.person.findUniqueOrThrow({ where: { id: res.body.id as string } });
      expect(stored.accountId).toBe(session.accountId);
      expect(stored.ownerId).toBeNull(); // nunca el identificador de la llave
      expect(JSON.stringify(stored)).not.toContain('apikey');

      const event = await prisma.domainEvent.findFirst({
        where: { accountId: session.accountId, type: 'contact.created', payload: { path: ['personId'], equals: res.body.id as string } },
      });
      expect(event).not.toBeNull();
    });

    it('D2: el mismo teléfono con otro formato no duplica y responde 200 con la misma persona', async () => {
      const { key, session } = await writer();
      const phone = newPhone();
      const first = await create(key, { name: 'Beto', phone }, 'beto-uno-e2e-01').expect(201);
      const second = await create(key, { name: 'Beto otra vez', phone: `+57${phone}` }, 'beto-dos-e2e-02').expect(200);
      expect(second.body.id).toBe(first.body.id);
      expect(await personByPhone(session.accountId, phone)).toHaveLength(1);
    });

    it('D2/D5: el mismo teléfono en otra cuenta es otra persona, y la otra cuenta no ve la mía', async () => {
      const a = await writer('daniel@redzilla.co');
      const b = await writer('dueno@sonrisa.co');
      const phone = newPhone();
      const mine = await create(a.key, { name: 'Cruce', phone }, 'cruce-a-e2e-001').expect(201);
      const theirs = await create(b.key, { name: 'Cruce', phone }, 'cruce-b-e2e-001').expect(201);
      expect(theirs.body.id).not.toBe(mine.body.id);
      const stored = await prisma.person.findMany({ where: { id: { in: [mine.body.id as string, theirs.body.id as string] } } });
      expect(new Set(stored.map((p) => p.accountId))).toEqual(new Set([a.session.accountId, b.session.accountId]));
      const get = (id: string, key: string) => request(app.getHttpServer()).get(`/api/v1/people/${id}`).set('authorization', `Bearer ${key}`);
      await get(mine.body.id as string, b.key).expect(404);
      await get(theirs.body.id as string, a.key).expect(404);
    });

    it('D4: una llave que solo lee recibe 403 al escribir; una que solo escribe crea pero no lee', async () => {
      const readOnly = await createKey('daniel@redzilla.co', { name: 'solo-lee', scopes: ['people:read'] });
      const phone = newPhone();
      await send(readOnly.key, { name: 'Nadie', phone }, 'solo-lee-e2e-0001').expect(403);
      expect(await personByPhone(readOnly.session.accountId, phone)).toHaveLength(0);

      const writeOnly = await createKey('daniel@redzilla.co', { name: 'solo-escribe', scopes: ['people:write'] });
      await create(writeOnly.key, { name: 'Escribe', phone: newPhone() }, 'solo-escribe-e2e1').expect(201);
      await request(app.getHttpServer()).get('/api/v1/people').set('authorization', `Bearer ${writeOnly.key}`).expect(403);
    });

    it('D6/D8: cuerpo inválido da 400, y sin Idempotency-Key o con formato inválido también, sin crear nada', async () => {
      const { key, session } = await writer();
      const phone = newPhone();
      await send(key, { name: 'Ana', phone }).expect(400); // sin cabecera
      for (const bad of ['corta', 'con espacios aquí', 'a'.repeat(65)]) await send(key, { name: 'Ana', phone }, bad).expect(400);
      for (const [i, body] of [{}, { name: '' }, { name: 'Ana' }, { name: 'Ana', email: 'no-es-correo' }, { name: 'Ana', phone: 'abc' }].entries()) {
        await send(key, body, `invalido-e2e-${i}-aaaa`).expect(400);
      }
      expect(await personByPhone(session.accountId, phone)).toHaveLength(0);
    });

    it('D9: repetir la misma petición devuelve el mismo estado y cuerpo y no crea otra persona', async () => {
      const { key, session } = await writer();
      const phone = newPhone();
      const first = await create(key, { name: 'Repetida', phone }, 'repetida-e2e-001').expect(201);
      const again = await send(key, { phone, name: 'Repetida' }, 'repetida-e2e-001'); // otro orden de claves
      expect(again.status).toBe(201);
      expect(again.body).toEqual(first.body);
      expect(again.headers['idempotent-replayed']).toBe('true');
      expect(await personByPhone(session.accountId, phone)).toHaveLength(1);
      const rows = await prisma.apiIdempotencyKey.findMany({ where: { apiKeyId: (await prisma.apiKey.findFirstOrThrow({ where: { prefix: key.slice(4, 12) } })).id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ state: 'COMPLETED', responseStatus: 201 });
    });

    it('D10: la misma llave con un cuerpo distinto da 422 y no crea nada', async () => {
      const { key, session } = await writer();
      const [p1, p2] = [newPhone(), newPhone()];
      await create(key, { name: 'Original', phone: p1 }, 'distinto-e2e-0001').expect(201);
      await send(key, { name: 'Original', phone: p2 }, 'distinto-e2e-0001').expect(422);
      expect(await personByPhone(session.accountId, p2)).toHaveLength(0);
    });

    it('D11: diez peticiones simultáneas con la misma llave crean una sola persona', async () => {
      const { key, session } = await writer();
      const phone = newPhone();
      const results = await Promise.all(Array.from({ length: 10 }, () => send(key, { name: 'Carrera', phone }, 'carrera-e2e-0001')));
      for (const r of results) if (r.body?.id) createdPeople.push(r.body.id as string);
      expect(await personByPhone(session.accountId, phone)).toHaveLength(1);
      for (const r of results) expect([201, 409]).toContain(r.status);
      expect(results.filter((r) => r.status === 201 && !r.headers['idempotent-replayed'])).toHaveLength(1);
    });

    it('D12: si la petición falla, la llave se libera y se puede corregir y reintentar con la misma', async () => {
      const { key } = await writer();
      await send(key, { name: 'Corregir', email: 'mal-correo' }, 'corregir-e2e-0001').expect(400);
      const fixed = await create(key, { name: 'Corregir', email: `corregir-${runDigits}@correo.co` }, 'corregir-e2e-0001').expect(201);
      expect(fixed.headers['idempotent-replayed']).toBeUndefined();
    });

    it('D13: la llave de idempotencia es por llave de API, no se comparte entre llaves ni cuentas', async () => {
      const a1 = await writer('daniel@redzilla.co');
      const a2 = await writer('daniel@redzilla.co');
      const b = await writer('dueno@sonrisa.co');
      const phone = newPhone();
      const first = await create(a1.key, { name: 'Compartida', phone }, 'compartida-e2e-01').expect(201);
      const sameAccount = await create(a2.key, { name: 'Compartida', phone }, 'compartida-e2e-01');
      expect(sameAccount.headers['idempotent-replayed']).toBeUndefined();
      expect(sameAccount.status).toBe(200); // se ejecutó y encontró a la persona ya creada
      expect(sameAccount.body.id).toBe(first.body.id);
      const otherAccount = await create(b.key, { name: 'Compartida', phone }, 'compartida-e2e-01').expect(201);
      expect(otherAccount.headers['idempotent-replayed']).toBeUndefined();
      expect(otherAccount.body.id).not.toBe(first.body.id);
      expect((await send(a1.key, { name: 'Compartida', phone }, 'compartida-e2e-01')).headers['idempotent-replayed']).toBe('true');
    });

    it('D14: una llave vencida se puede reutilizar y una petición abandonada se retoma; una reciente en curso da 409', async () => {
      const { key, id, session } = await writer();
      const [p1, p2, p3] = [newPhone(), newPhone(), newPhone()];

      await create(key, { name: 'Vieja', phone: p1 }, 'vencida-e2e-00001').expect(201);
      await prisma.apiIdempotencyKey.updateMany({ where: { apiKeyId: id, key: 'vencida-e2e-00001' }, data: { expiresAt: new Date(Date.now() - 1_000) } });
      const reused = await create(key, { name: 'Nueva', phone: p2 }, 'vencida-e2e-00001').expect(201); // otro cuerpo y no es 422
      expect(reused.headers['idempotent-replayed']).toBeUndefined();

      const body = { name: 'Abandonada', phone: p3 };
      const hash = requestFingerprint('POST', '/v1/people', body);
      const row = (createdAt: Date, k: string) =>
        prisma.apiIdempotencyKey.create({
          data: { accountId: session.accountId, apiKeyId: id, key: k, requestHash: hash, state: 'IN_PROGRESS', expiresAt: new Date(Date.now() + 3_600_000), createdAt },
        });
      await row(new Date(Date.now() - STALE_IN_PROGRESS_MS - 5_000), 'abandonada-e2e-001');
      const retaken = await create(key, body, 'abandonada-e2e-001').expect(201);
      expect(retaken.headers['idempotent-replayed']).toBeUndefined();

      await row(new Date(), 'en-curso-e2e-00001');
      const busy = await send(key, body, 'en-curso-e2e-00001').expect(409);
      expect(busy.headers['retry-after']).toBe('1');
    });

    it('D15: la limpieza diaria borra las llaves vencidas y deja las vigentes', async () => {
      const { id, session } = await writer();
      const make = (key: string, expiresAt: Date) =>
        prisma.apiIdempotencyKey.create({ data: { accountId: session.accountId, apiKeyId: id, key, requestHash: 'h', state: 'COMPLETED', responseStatus: 201, responseBody: {}, expiresAt } });
      await make('limpia-vencida-001', new Date(Date.now() - 1_000));
      await make('limpia-vigente-001', new Date(Date.now() + 3_600_000));
      await app.get(IdempotencyService).prune();
      const left = await prisma.apiIdempotencyKey.findMany({ where: { apiKeyId: id } });
      expect(left.map((r) => r.key)).toEqual(['limpia-vigente-001']);
    });

    it('D16: las escrituras y sus repeticiones quedan en el registro de llamadas', async () => {
      const { key, id, session } = await writer();
      const phone = newPhone();
      await create(key, { name: 'Registro', phone }, 'registro-e2e-0001').expect(201);
      await send(key, { name: 'Registro', phone }, 'registro-e2e-0001').expect(201);
      const calls = async () =>
        (await request(app.getHttpServer()).get(`/api/api-keys/${id}/calls?take=100`).set('authorization', `Bearer ${session.token}`).set('x-account-id', session.accountId).expect(200)).body
          .data as { method: string; route: string; status: number }[];
      await vi.waitFor(async () => expect((await calls()).filter((c) => c.method === 'POST')).toHaveLength(2), { timeout: 5_000 });
      const posts = (await calls()).filter((c) => c.method === 'POST');
      expect(posts.every((c) => c.route === '/v1/people' && c.status === 201)).toBe(true);
      expect(JSON.stringify(posts)).not.toContain(phone);
    });

    it('D17: GET /v1/tags lista solo las etiquetas de la cuenta, con el contrato acordado, y pide tags:read', async () => {
      const a = await writer('daniel@redzilla.co');
      const b = await writer('dueno@sonrisa.co');
      const list = (key: string) => request(app.getHttpServer()).get('/api/v1/tags').set('authorization', `Bearer ${key}`);
      const mine = await list(a.key).expect(200);
      const theirs = await list(b.key).expect(200);
      const expected = await prisma.tag.findMany({ where: { accountId: a.session.accountId } });
      const others = await prisma.tag.findMany({ where: { accountId: b.session.accountId } });
      expect(new Set((mine.body.data as { id: string }[]).map((t) => t.id))).toEqual(new Set(expected.map((t) => t.id)));
      expect(new Set((theirs.body.data as { id: string }[]).map((t) => t.id))).toEqual(new Set(others.map((t) => t.id)));
      for (const tag of mine.body.data as Record<string, unknown>[]) expect(Object.keys(tag).sort()).toEqual(['category', 'color', 'id', 'name']);
      expect(JSON.stringify(mine.body)).not.toContain('accountId');

      const noTags = await createKey('daniel@redzilla.co', { name: 'sin-etiquetas', scopes: ['people:read'] });
      await list(noTags.key).expect(403);
    });
  });

  describe('PR 4: GET /v1/opportunities y /v1/conversations', () => {
    const reader = (email = 'daniel@redzilla.co', scopes = ['opportunities:read', 'conversations:read']) => createKey(email, { name: 'e2e-lectura', scopes });
    const get = (path: string, key: string) => request(app.getHttpServer()).get(`/api${path}`).set('authorization', `Bearer ${key}`);
    const idsOf = (res: { body: { data: { id: string }[] } }) => res.body.data.map((r) => r.id);

    /** Recorre todas las páginas con el cursor y devuelve los ids en orden. */
    async function walk(path: string, key: string, take: number) {
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 20; page++) {
        const res = await get(`${path}?take=${take}${cursor ? `&cursor=${cursor}` : ''}`, key).expect(200);
        seen.push(...idsOf(res));
        cursor = res.body.nextCursor as string | null;
        if (!cursor) return seen;
      }
      throw new Error('la paginación no terminó');
    }

    it('E1/E9: cada cuenta ve sus propias oportunidades y ninguna de la otra', async () => {
      const demo = await reader('daniel@redzilla.co');
      const other = await reader('dueno@sonrisa.co');
      const mine = await prisma.opportunity.findMany({ where: { accountId: demo.session.accountId }, select: { id: true } });
      const theirs = await prisma.opportunity.findMany({ where: { accountId: other.session.accountId }, select: { id: true } });
      expect(mine.length).toBeGreaterThan(0);
      expect(new Set(idsOf(await get('/v1/opportunities?take=100', demo.key).expect(200)))).toEqual(new Set(mine.map((o) => o.id)));
      expect(new Set(idsOf(await get('/v1/opportunities?take=100', other.key).expect(200)))).toEqual(new Set(theirs.map((o) => o.id)));
      // y por id: la otra cuenta no ve una oportunidad de la demo
      await get(`/v1/opportunities/${mine[0].id}`, demo.key).expect(200);
      await get(`/v1/opportunities/${mine[0].id}`, other.key).expect(404);
    });

    it('E2: filtra por tipo de etapa y por persona', async () => {
      const { key, session } = await reader();
      for (const kind of ['OPEN', 'WON', 'LOST'] as const) {
        const expected = await prisma.opportunity.findMany({ where: { accountId: session.accountId, stage: { kind } }, select: { id: true } });
        const res = await get(`/v1/opportunities?kind=${kind}&take=100`, key).expect(200);
        expect(new Set(idsOf(res))).toEqual(new Set(expected.map((o) => o.id)));
        for (const o of res.body.data as { stage: { kind: string } }[]) expect(o.stage.kind).toBe(kind);
      }
      const sample = await prisma.opportunity.findFirstOrThrow({ where: { accountId: session.accountId } });
      const byPerson = await get(`/v1/opportunities?personId=${sample.personId}&take=100`, key).expect(200);
      expect(idsOf(byPerson)).toContain(sample.id);
      for (const o of byPerson.body.data as { personId: string }[]) expect(o.personId).toBe(sample.personId);
    });

    it('E1: la paginación por cursor recorre todo sin repetir y en el orden de la base', async () => {
      const { key, session } = await reader();
      const expected = await prisma.opportunity.findMany({ where: { accountId: session.accountId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true } });
      const seen = await walk('/v1/opportunities', key, 2);
      expect(seen).toEqual(expected.map((o) => o.id));
      expect(new Set(seen).size).toBe(seen.length);
    });

    it('E4: el contrato público lleva el valor como número y el dueño, y no filtra campos internos', async () => {
      const { key, session } = await reader();
      const stored = await prisma.opportunity.findFirstOrThrow({ where: { accountId: session.accountId, ownerId: { not: null } }, include: { stage: true } });
      const res = await get(`/v1/opportunities/${stored.id}`, key).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(
        [
          'attribution',
          'closedAt',
          'conversationId',
          'createdAt',
          'currency',
          'id',
          'lostReason',
          'ownerId',
          'personId',
          'pipelineId',
          'stage',
          'stageEnteredAt',
          'title',
          'updatedAt',
          'value',
        ].sort(),
      );
      expect(res.body.value).toBe(Number(stored.value));
      expect(typeof res.body.value).toBe('number');
      expect(res.body.ownerId).toBe(stored.ownerId);
      expect(res.body.stage).toEqual({ id: stored.stage.id, name: stored.stage.name, kind: stored.stage.kind });
      const json = JSON.stringify(res.body);
      for (const internal of ['"score"', 'lostNote', 'accountId', 'probability', 'staleDays']) expect(json).not.toContain(internal);
    });

    it('E4b/Q3: la atribución sale con la lista cerrada de claves y es null si no hay', async () => {
      const { key, session } = await reader();
      const rows = await prisma.opportunity.findMany({ where: { accountId: session.accountId } });
      for (const stored of rows) {
        const res = await get(`/v1/opportunities/${stored.id}`, key).expect(200);
        if (stored.attribution && typeof stored.attribution === 'object') {
          const raw = stored.attribution as Record<string, unknown>;
          const allowed = ['ctwa_clid', 'ad_id', 'headline', 'gclid', 'visit_id'];
          expect(Object.keys(res.body.attribution ?? {}).every((k) => allowed.includes(k))).toBe(true);
          for (const [k, v] of Object.entries(res.body.attribution ?? {})) expect(String(raw[k])).toBe(String(v));
        } else {
          expect(res.body.attribution).toBeNull();
        }
      }
    });

    it('E4b/Q3: una clave ajena dentro de la atribución guardada no sale por la API', async () => {
      const { key, session } = await reader();
      const target = await prisma.opportunity.findFirstOrThrow({ where: { accountId: session.accountId } });
      const original = target.attribution;
      try {
        await prisma.opportunity.update({
          where: { id: target.id },
          data: { attribution: { ctwa_clid: 'clid-e2e', secreto_interno: 'no-debe-salir-e2e', nested: { a: 1 } } },
        });
        const res = await get(`/v1/opportunities/${target.id}`, key).expect(200);
        expect(res.body.attribution).toEqual({ ctwa_clid: 'clid-e2e' });
        const list = await get('/v1/opportunities?take=100', key).expect(200);
        for (const body of [res.body, list.body]) expect(JSON.stringify(body)).not.toMatch(/no-debe-salir-e2e|secreto_interno|nested/);
      } finally {
        await prisma.opportunity.update({
          where: { id: target.id },
          data: { attribution: original === null ? Prisma.DbNull : (original as Prisma.InputJsonValue) },
        });
      }
    });

    it('E5/E9: cada cuenta ve sus propias conversaciones y ninguna de la otra', async () => {
      const demo = await reader('daniel@redzilla.co');
      const other = await reader('dueno@sonrisa.co');
      const mine = await prisma.conversation.findMany({ where: { accountId: demo.session.accountId }, select: { id: true } });
      const theirs = await prisma.conversation.findMany({ where: { accountId: other.session.accountId }, select: { id: true } });
      expect(mine.length).toBeGreaterThan(0);
      expect(new Set(idsOf(await get('/v1/conversations?take=100', demo.key).expect(200)))).toEqual(new Set(mine.map((c) => c.id)));
      expect(new Set(idsOf(await get('/v1/conversations?take=100', other.key).expect(200)))).toEqual(new Set(theirs.map((c) => c.id)));
      await get(`/v1/conversations/${mine[0].id}`, demo.key).expect(200);
      await get(`/v1/conversations/${mine[0].id}`, other.key).expect(404);
    });

    it('E6: filtra por estado y por persona', async () => {
      const { key, session } = await reader();
      for (const status of ['BOT', 'OPEN', 'RESOLVED'] as const) {
        const expected = await prisma.conversation.findMany({ where: { accountId: session.accountId, status }, select: { id: true } });
        const res = await get(`/v1/conversations?status=${status}&take=100`, key).expect(200);
        expect(new Set(idsOf(res))).toEqual(new Set(expected.map((c) => c.id)));
      }
      const sample = await prisma.conversation.findFirstOrThrow({ where: { accountId: session.accountId } });
      const byPerson = await get(`/v1/conversations?personId=${sample.personId}&take=100`, key).expect(200);
      expect(idsOf(byPerson)).toContain(sample.id);
    });

    it('E5: la paginación por cursor recorre todo sin repetir, de la actividad más reciente a la más antigua', async () => {
      const { key, session } = await reader();
      const expected = await prisma.conversation.findMany({ where: { accountId: session.accountId }, orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }], select: { id: true } });
      const seen = await walk('/v1/conversations', key, 2);
      expect(seen).toEqual(expected.map((c) => c.id));
      expect(new Set(seen).size).toBe(seen.length);
    });

    it('E8: el contrato de conversaciones lleva el asignado, y no trae mensajes ni campos internos', async () => {
      const { key, session } = await reader();
      const stored = await prisma.conversation.findFirstOrThrow({ where: { accountId: session.accountId }, include: { channel: true } });
      const res = await get(`/v1/conversations/${stored.id}`, key).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['assigneeId', 'channelType', 'createdAt', 'id', 'lastInboundAt', 'lastMessageAt', 'personId', 'status']);
      expect(res.body).toMatchObject({ id: stored.id, personId: stored.personId, assigneeId: stored.assigneeId, status: stored.status, channelType: stored.channel.type });
      const everything = JSON.stringify((await get('/v1/conversations?take=100', key).expect(200)).body);
      for (const internal of ['lastMessagePreview', 'summary', 'referral', 'slaDueAt', 'unreadCount', 'displayIdentifier', 'accountId']) expect(everything).not.toContain(internal);
      if (stored.lastMessagePreview) expect(everything).not.toContain(stored.lastMessagePreview);
    });

    it('E14: los mensajes de cada conversación coinciden con la base, del más reciente al más antiguo y sin repetir', async () => {
      const { key, session } = await reader();
      const conversations = await prisma.conversation.findMany({ where: { accountId: session.accountId }, select: { id: true } });
      let total = 0;
      for (const { id } of conversations) {
        const expected = await prisma.message.findMany({
          where: { conversationId: id, type: { not: 'NOTE' } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true },
        });
        const seen = await walk(`/v1/conversations/${id}/messages`, key, 2);
        expect(seen).toEqual(expected.map((m) => m.id));
        expect(new Set(seen).size).toBe(seen.length);
        total += seen.length;
      }
      expect(total).toBeGreaterThan(0);
    });

    it('E15: las notas internas y del sistema nunca salen, ni su texto', async () => {
      const { key, session } = await reader();
      const notes = await prisma.message.findMany({ where: { accountId: session.accountId, type: 'NOTE' } });
      expect(notes.length).toBeGreaterThan(0); // la demo trae al menos una nota interna
      for (const note of notes) {
        const res = await get(`/v1/conversations/${note.conversationId}/messages?take=100`, key).expect(200);
        expect(idsOf(res)).not.toContain(note.id);
        expect((res.body.data as { type: string }[]).every((m) => m.type !== 'NOTE')).toBe(true);
        if (note.body) expect(JSON.stringify(res.body)).not.toContain(note.body);
      }
    });

    it('E16: el mensaje trae quién lo escribió y no filtra datos internos', async () => {
      const { key, session } = await reader();
      const stored = await prisma.message.findFirstOrThrow({ where: { accountId: session.accountId, type: { not: 'NOTE' }, senderUserId: { not: null } } });
      const res = await get(`/v1/conversations/${stored.conversationId}/messages?take=100`, key).expect(200);
      const found = (res.body.data as Record<string, unknown>[]).find((m) => m.id === stored.id)!;
      expect(Object.keys(found).sort()).toEqual(['body', 'createdAt', 'direction', 'id', 'senderType', 'senderUserId', 'status', 'type']);
      expect(found).toMatchObject({ direction: stored.direction, senderType: stored.senderType, senderUserId: stored.senderUserId, type: stored.type, body: stored.body, status: stored.status });
      for (const internal of ['mediaUrl', 'payload', 'externalId', 'templateName', 'aiModel', 'accountId', 'conversationId', '"error"']) {
        expect(JSON.stringify(res.body)).not.toContain(internal);
      }
    });

    it('E17/E9: otra cuenta no lee mensajes de la mía (404) y un cursor ajeno no filtra nada', async () => {
      const demo = await reader('daniel@redzilla.co');
      const other = await reader('dueno@sonrisa.co');
      const conversation = await prisma.conversation.findFirstOrThrow({ where: { accountId: demo.session.accountId } });
      const message = await prisma.message.findFirstOrThrow({ where: { conversationId: conversation.id, type: { not: 'NOTE' } } });
      const foreign = await get(`/v1/conversations/${conversation.id}/messages`, other.key).expect(404);
      expect(JSON.stringify(foreign.body)).not.toContain(message.body ?? '__sin_texto__');
      await get(`/v1/conversations/${conversation.id}/messages?cursor=${message.id}`, other.key).expect(404);
      await get('/v1/conversations/no-existe/messages', demo.key).expect(404);
      const invented = await get(`/v1/conversations/${conversation.id}/messages?cursor=no-existe-este-id`, demo.key);
      expect(invented.status, JSON.stringify(invented.body)).toBeLessThan(500);
    });

    it('E10/E11: los mensajes piden conversations:read y validan take', async () => {
      const onlyConv = await reader('daniel@redzilla.co', ['conversations:read']);
      const onlyOpp = await reader('daniel@redzilla.co', ['opportunities:read']);
      const conversation = await prisma.conversation.findFirstOrThrow({ where: { accountId: onlyConv.session.accountId } });
      await get(`/v1/conversations/${conversation.id}/messages`, onlyConv.key).expect(200);
      await get(`/v1/conversations/${conversation.id}/messages`, onlyOpp.key).expect(403);
      for (const q of ['take=0', 'take=101', 'take=abc']) await get(`/v1/conversations/${conversation.id}/messages?${q}`, onlyConv.key).expect(400);
    });

    it('E9: un cursor de otra cuenta o inventado no filtra datos ajenos ni da error', async () => {
      const demo = await reader('daniel@redzilla.co');
      const other = await reader('dueno@sonrisa.co');
      const demoOpp = await prisma.opportunity.findFirstOrThrow({ where: { accountId: demo.session.accountId }, select: { id: true } });
      const demoConv = await prisma.conversation.findFirstOrThrow({ where: { accountId: demo.session.accountId }, select: { id: true } });
      for (const [path, foreign] of [['/v1/opportunities', demoOpp.id], ['/v1/conversations', demoConv.id]] as const) {
        const withForeign = await get(`${path}?cursor=${foreign}`, other.key);
        expect(withForeign.status, JSON.stringify(withForeign.body)).toBe(200);
        expect(withForeign.body.data).toEqual([]); // la otra cuenta no tiene filas: no aparece nada de la demo
        const invented = await get(`${path}?cursor=no-existe-este-id`, demo.key);
        expect(invented.status, JSON.stringify(invented.body)).toBeLessThan(500);
      }
    });

    it('E9: filtrar por una persona de otra cuenta no devuelve nada', async () => {
      const demo = await reader('daniel@redzilla.co');
      const other = await reader('dueno@sonrisa.co');
      const demoOpp = await prisma.opportunity.findFirstOrThrow({ where: { accountId: demo.session.accountId }, select: { personId: true } });
      expect((await get(`/v1/opportunities?personId=${demoOpp.personId}`, other.key).expect(200)).body.data).toEqual([]);
      expect((await get(`/v1/conversations?personId=${demoOpp.personId}`, other.key).expect(200)).body.data).toEqual([]);
    });

    it('E10: sin el permiso responde 403, y leer personas no da leer oportunidades ni conversaciones', async () => {
      const onlyOpp = await reader('daniel@redzilla.co', ['opportunities:read']);
      const onlyConv = await reader('daniel@redzilla.co', ['conversations:read']);
      const people = await reader('daniel@redzilla.co', ['people:read', 'people:write', 'tags:read']);
      await get('/v1/opportunities', onlyConv.key).expect(403);
      await get('/v1/conversations', onlyOpp.key).expect(403);
      await get('/v1/opportunities', people.key).expect(403);
      await get('/v1/conversations', people.key).expect(403);
      await get('/v1/opportunities', onlyOpp.key).expect(200);
      await get('/v1/conversations', onlyConv.key).expect(200);
      await get('/v1/people', onlyOpp.key).expect(403);
    });

    it('E11/E12: filtros inválidos dan 400, un JWT de sesión no sirve y las llamadas quedan registradas', async () => {
      const { key, id, session } = await reader();
      for (const q of ['/v1/opportunities?kind=abierta', '/v1/opportunities?take=0', '/v1/conversations?status=open', '/v1/conversations?take=101']) await get(q, key).expect(400);
      await request(app.getHttpServer()).get('/api/v1/opportunities').set('authorization', `Bearer ${session.token}`).expect(401);
      await get('/v1/opportunities?take=1', key).expect(200);
      await get('/v1/conversations?take=1', key).expect(200);
      const calls = async () =>
        (await request(app.getHttpServer()).get(`/api/api-keys/${id}/calls?take=100`).set('authorization', `Bearer ${session.token}`).set('x-account-id', session.accountId).expect(200)).body
          .data as { route: string }[];
      await vi.waitFor(async () => expect((await calls()).filter((c) => c.route === '/v1/opportunities' || c.route === '/v1/conversations').length).toBeGreaterThanOrEqual(2), { timeout: 5_000 });
    });
  });

  describe('PR 5: documentación OpenAPI de /v1', () => {
    type Json = Record<string, any>;
    const fetchDoc = async () => (await request(app.getHttpServer()).get('/api/v1/openapi.json').expect(200)).body as Json;
    const deref = (doc: Json, node: Json): Json => {
      if (typeof node?.$ref !== 'string') return node;
      return deref(doc, node.$ref.replace(/^#\//, '').split('/').reduce<Json>((acc, key) => acc[key], doc));
    };
    const sortedKeys = (o: Json) => Object.keys(o).sort();
    const all = ['people:read', 'people:write', 'tags:read', 'opportunities:read', 'conversations:read'];

    it('F10: el documento y la página son públicos: se leen sin llave ni sesión, con la aplicación completa y su guard global', async () => {
      const doc = await fetchDoc();
      expect(doc.openapi).toBe('3.1.0');
      // 8 rutas y 9 operaciones: GET y POST comparten /v1/people
      expect(Object.keys(doc.paths)).toHaveLength(8);
      expect(Object.values(doc.paths as Json).flatMap((item) => Object.keys(item))).toHaveLength(9);
      const page = await request(app.getHttpServer()).get('/api/v1/docs').expect(200);
      expect(page.headers['content-type']).toMatch(/html/);
      // una cabecera de autorización inválida tampoco la bloquea: no se mira
      await request(app.getHttpServer()).get('/api/v1/openapi.json').set('authorization', 'Bearer basura').expect(200);
    });

    it('F9/F12: no documenta ninguna ruta interna ni de administración de llaves, y la documentación interna no existe', async () => {
      const doc = await fetchDoc();
      for (const path of Object.keys(doc.paths)) expect(path.startsWith('/v1/'), path).toBe(true);
      expect(JSON.stringify(doc)).not.toMatch(/api-keys|\/auth|X-Account-Id/);
      await request(app.getHttpServer()).get('/api/docs').expect(404);
      await request(app.getHttpServer()).get('/api/v1/docs-json').expect(404);
    });

    it('F8: lo que devuelve la API viva coincide con lo que promete el documento, ruta por ruta', async () => {
      const doc = await fetchDoc();
      const { key, session } = await createKey('daniel@redzilla.co', { name: 'e2e-doc', scopes: all });
      const call = (path: string) => request(app.getHttpServer()).get(`/api${path}`).set('authorization', `Bearer ${key}`);
      const schemaOf = (path: string) => deref(doc, deref(doc, doc.paths[path].get.responses['200']).content['application/json'].schema);

      // ids reales de la demo para las rutas con {id}
      const person = await prisma.person.findFirstOrThrow({ where: { accountId: session.accountId, mergedIntoId: null } });
      const opportunity = await prisma.opportunity.findFirstOrThrow({ where: { accountId: session.accountId } });
      const conversation = await prisma.conversation.findFirstOrThrow({ where: { accountId: session.accountId, messages: { some: { type: { not: 'NOTE' } } } } });

      const checks: { path: string; real: string; item: 'page' | 'list' | 'single' }[] = [
        { path: '/v1/people', real: '/v1/people?take=100', item: 'page' },
        { path: '/v1/people/{id}', real: `/v1/people/${person.id}`, item: 'single' },
        { path: '/v1/tags', real: '/v1/tags', item: 'list' },
        { path: '/v1/opportunities', real: '/v1/opportunities?take=100', item: 'page' },
        { path: '/v1/opportunities/{id}', real: `/v1/opportunities/${opportunity.id}`, item: 'single' },
        { path: '/v1/conversations', real: '/v1/conversations?take=100', item: 'page' },
        { path: '/v1/conversations/{id}', real: `/v1/conversations/${conversation.id}`, item: 'single' },
        { path: '/v1/conversations/{id}/messages', real: `/v1/conversations/${conversation.id}/messages?take=100`, item: 'page' },
      ];
      for (const { path, real, item } of checks) {
        const res = await call(real).expect(200);
        const schema = schemaOf(path);
        if (item === 'single') {
          expect(sortedKeys(res.body), path).toEqual(sortedKeys(schema.properties));
          for (const required of schema.required as string[]) expect(res.body, `${path} · ${required}`).toHaveProperty(required);
        } else {
          expect(sortedKeys(res.body), path).toEqual(sortedKeys(schema.properties));
          const itemSchema = deref(doc, schema.properties.data.items);
          expect((res.body.data as unknown[]).length, `${path} sin datos de demo`).toBeGreaterThan(0);
          for (const row of res.body.data as Json[]) {
            expect(sortedKeys(row), path).toEqual(sortedKeys(itemSchema.properties));
            for (const required of itemSchema.required as string[]) expect(row, `${path} · ${required}`).toHaveProperty(required);
          }
        }
      }
    });

    it('F8: los valores de los enums de lo que devuelve la API viva están todos en el documento', async () => {
      const doc = await fetchDoc();
      const { key } = await createKey('daniel@redzilla.co', { name: 'e2e-doc-enums', scopes: all });
      const get = async (path: string) => (await request(app.getHttpServer()).get(`/api${path}`).set('authorization', `Bearer ${key}`).expect(200)).body.data as Json[];
      const conv = deref(doc, doc.components.schemas.Conversation).properties;
      for (const c of await get('/v1/conversations?take=100')) {
        expect(conv.status.enum).toContain(c.status);
        expect(conv.channelType.enum).toContain(c.channelType);
      }
      const opp = deref(doc, doc.components.schemas.Opportunity).properties;
      for (const o of await get('/v1/opportunities?take=100')) expect(opp.stage.properties.kind.enum).toContain(o.stage.kind);
      const person = deref(doc, doc.components.schemas.Person).properties;
      for (const p of await get('/v1/people?take=100')) for (const i of p.identifiers) expect(person.identifiers.items.properties.type.enum).toContain(i.type);
      const conversation = await prisma.conversation.findFirstOrThrow({ where: { messages: { some: {} } } });
      const msg = deref(doc, doc.components.schemas.Message).properties;
      for (const m of await get(`/v1/conversations/${conversation.id}/messages?take=100`)) {
        expect(msg.type.enum).toContain(m.type);
        expect(msg.direction.enum).toContain(m.direction);
        expect(msg.senderType.enum).toContain(m.senderType);
        expect(msg.status.enum).toContain(m.status);
      }
    });

    it('F4/F6: lo que el documento dice de los parámetros y errores es lo que hace la API viva', async () => {
      const doc = await fetchDoc();
      const { key } = await createKey('daniel@redzilla.co', { name: 'e2e-doc-errores', scopes: all });
      const get = (path: string, auth = key) => request(app.getHttpServer()).get(`/api${path}`).set('authorization', `Bearer ${auth}`);
      // take: de 1 a 100, como dice el documento
      const take = deref(doc, doc.paths['/v1/opportunities'].get.parameters.find((p: Json) => p.name === 'take')).schema;
      expect(take).toMatchObject({ minimum: 1, maximum: 100 });
      await get(`/v1/opportunities?take=${take.maximum}`).expect(200);
      await get(`/v1/opportunities?take=${take.maximum + 1}`).expect(400);
      await get(`/v1/opportunities?take=${take.minimum - 1}`).expect(400);
      // los errores documentados existen y tienen la forma del esquema Error
      const required = deref(doc, doc.components.schemas.Error).required as string[];
      for (const [path, status] of [['/v1/opportunities?kind=INVENTADA', 400], ['/v1/people/no-existe', 404]] as const) {
        const res = await get(path).expect(status);
        for (const field of required) expect(res.body, path).toHaveProperty(field);
        expect(Object.keys(deref(doc, doc.paths[path.split('?')[0].replace('/no-existe', '/{id}')].get.responses)).includes(String(status))).toBe(true);
      }
      const unauthorized = await request(app.getHttpServer()).get('/api/v1/people').expect(401);
      for (const field of required) expect(unauthorized.body).toHaveProperty(field);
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
