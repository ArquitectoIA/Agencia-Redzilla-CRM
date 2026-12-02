import { BadRequestException, NotFoundException, StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

vi.mock('../../config/env.js', () => ({ env: () => ({ JWT_ACCESS_SECRET: 'secreto-de-prueba-con-mas-de-32-caracteres' }) }));

import { TenantContext } from '../../common/context/tenant-context.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { TagsService } from '../tags/tags.service.js';
import { ApiCallLogService } from './api-call-log.service.js';
import { generateApiKey } from './api-key.js';
import { fakeIdempotencyPrisma } from './idempotency-fake.helper-spec.js';
import { IdempotencyService } from './idempotency.service.js';
import { PublicPeopleController } from './public-people.controller.js';
import { PublicTagsController } from './public-tags.controller.js';
import { RateLimiter, type WindowStore } from './rate-limiter.js';

const LIMIT = 60;
/** Ventana deslizante en memoria, con la misma semántica que la de Redis (las rechazadas no se anotan). */
function memoryStore(): WindowStore {
  const logs = new Map<string, number[]>();
  return {
    async take(key, limit, windowMs) {
      const now = Date.now();
      const log = (logs.get(key) ?? []).filter((t) => t > now - windowMs);
      const allowed = log.length < limit;
      if (allowed) log.push(now);
      logs.set(key, log);
      return { allowed, count: log.length, resetMs: log.length ? log[0] + windowMs - now : windowMs };
    },
  };
}

const person = (id: string, accountId: string, extra: Record<string, unknown> = {}) => ({
  id,
  accountId,
  name: `Persona ${id}`,
  city: null,
  language: 'es',
  customFields: {},
  summary: 'resumen privado de la IA',
  score: 90,
  ownerId: 'u1',
  mergedIntoId: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  identifiers: [{ type: 'PHONE', value: `57300${id}`, retiredAt: null }],
  tags: [],
  ...extra,
});

describe('/v1 de la API pública (HTTP, sin base de datos)', () => {
  let app: INestApplication<App>;
  const make = (id: string, accountId: string, scopes: string[]) => ({ id, accountId, scopes, generated: generateApiKey() });
  // keyA y keyA2 son dos llaves de la misma cuenta; keyR solo lee personas; keyW solo escribe; keyC es para el límite.
  const keyA = make('key-a', 'acc-a', ['people:read', 'people:write', 'tags:read']);
  const keyA2 = make('key-a2', 'acc-a', ['people:read', 'people:write', 'tags:read']);
  const keyB = make('key-b', 'acc-b', ['people:read', 'people:write', 'tags:read']);
  const keyC = make('key-c', 'acc-a', ['people:read']);
  const keyR = make('key-r', 'acc-a', ['people:read']);
  const keyW = make('key-w', 'acc-a', ['people:write']);
  const allKeys = [keyA, keyA2, keyB, keyC, keyR, keyW];
  const tracked: { accountId: string; apiKeyId: string }[] = [];
  const rows = new Map(
    allKeys.map((k) => [
      k.generated.prefix,
      { id: k.id, accountId: k.accountId, keyHash: k.generated.hash, scopes: k.scopes, revokedAt: null, expiresAt: null, lastUsedAt: null, account: { status: 'ACTIVE' } },
    ]),
  );
  const people = [person('1', 'acc-a'), person('2', 'acc-a'), person('3', 'acc-b'), person('9', 'acc-a', { mergedIntoId: '1' })];
  const tags = [
    { id: 't1', accountId: 'acc-a', name: 'vip', color: '#fff', category: 'servicio', createdAt: new Date() },
    { id: 't2', accountId: 'acc-b', name: 'ajena', color: '#000', category: null, createdAt: new Date() },
  ];
  let createCalls = 0;
  let seq = 0;

  beforeAll(async () => {
    const identity = {
      // Igual que el servicio real: filtra siempre por la cuenta del contexto y deja fuera las fusionadas.
      list: async () => ({ items: people.filter((p) => p.accountId === TenantContext.current().accountId && !p.mergedIntoId), nextCursor: null }),
      get: async (id: string) => {
        const found = people.find((p) => p.id === id && p.accountId === TenantContext.current().accountId);
        if (!found) throw new NotFoundException('Contacto no encontrado');
        return found;
      },
      createUnowned: async (input: { name: string; phone?: string; email?: string }) => {
        createCalls++;
        const { accountId } = TenantContext.current();
        if (input.phone === 'abc') throw new BadRequestException('El teléfono no es válido');
        const existing = people.find(
          (p) => p.accountId === accountId && p.identifiers.some((i) => (input.phone && i.value === input.phone) || (input.email && i.value === input.email)),
        );
        if (existing) return { personId: existing.id, created: false };
        const id = `n${++seq}`;
        const identifiers = [
          ...(input.phone ? [{ type: 'PHONE', value: input.phone, retiredAt: null }] : []),
          ...(input.email ? [{ type: 'EMAIL', value: input.email, retiredAt: null }] : []),
        ];
        people.push(person(id, accountId, { name: input.name, ownerId: null, identifiers }));
        return { personId: id, created: true };
      },
    };
    const fakeIdempotency = fakeIdempotencyPrisma();
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [PublicPeopleController, PublicTagsController],
      providers: [
        { provide: IdentityService, useValue: identity },
        { provide: TagsService, useValue: { list: async () => tags.filter((t) => t.accountId === TenantContext.current().accountId) } },
        {
          provide: PrismaService,
          useValue: {
            apiKey: { findUnique: async ({ where }: { where: { prefix: string } }) => rows.get(where.prefix) ?? null, update: async () => ({}) },
            user: { findUnique: async () => null },
            apiIdempotencyKey: fakeIdempotency.prisma.apiIdempotencyKey,
          },
        },
        IdempotencyService,
        { provide: RateLimiter, useValue: new RateLimiter(memoryStore(), LIMIT) },
        { provide: ApiCallLogService, useValue: { track: (_req: unknown, _res: unknown, ids: { accountId: string; apiKeyId: string }) => tracked.push(ids) } },
        // El guard de sesión global del producto: /v1 debe saltarlo con @Public().
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use((_req: unknown, _res: unknown, next: () => void) => TenantContext.open(next));
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string, key?: string) => {
    const req = request(app.getHttpServer()).get(path);
    return key ? req.set('authorization', `Bearer ${key}`) : req;
  };
  const post = (key: { generated: { key: string } }, body: object | undefined, idempotencyKey?: string) => {
    const req = request(app.getHttpServer()).post('/v1/people').set('authorization', `Bearer ${key.generated.key}`);
    return (idempotencyKey ? req.set('idempotency-key', idempotencyKey) : req).send(body);
  };

  // ───────── Lectura (PR 1 y PR 2) ─────────

  it('B15/B19: cada llave ve solo las personas de su cuenta', async () => {
    const a = await get('/v1/people', keyR.generated.key).expect(200);
    const b = await get('/v1/people', keyB.generated.key).expect(200);
    expect(a.body.data.map((p: { id: string }) => p.id)).toEqual(['1', '2']);
    expect(b.body.data.map((p: { id: string }) => p.id)).toEqual(['3']);
  });

  it('B18: las personas fusionadas no aparecen en la lista ni por id', async () => {
    const list = await get('/v1/people', keyR.generated.key).expect(200);
    expect(list.body.data.map((p: { id: string }) => p.id)).not.toContain('9');
    await get('/v1/people/9', keyR.generated.key).expect(404);
  });

  it('B16/B19: por id, la propia da 200 y la de otra cuenta da 404', async () => {
    await get('/v1/people/1', keyR.generated.key).expect(200);
    await get('/v1/people/3', keyR.generated.key).expect(404);
    await get('/v1/people/1', keyB.generated.key).expect(404);
  });

  it('B17: devuelve el contrato público y no filtra campos internos', async () => {
    const res = await get('/v1/people/1', keyR.generated.key).expect(200);
    expect(Object.keys(res.body).sort()).toEqual(['city', 'createdAt', 'customFields', 'id', 'identifiers', 'language', 'name', 'tags', 'updatedAt']);
    const json = JSON.stringify(res.body);
    for (const internal of ['resumen privado', 'score', 'ownerId', 'accountId', 'acc-a']) expect(json).not.toContain(internal);
  });

  it('B9: sin llave o con una inventada, 401 con el mismo mensaje', async () => {
    const none = await get('/v1/people').expect(401);
    const fake = await get('/v1/people', generateApiKey().key).expect(401);
    expect(none.body.message).toBe(fake.body.message);
  });

  it('B13: un token de sesión (JWT) válido no sirve en /v1', async () => {
    const jwt = await app.get(JwtService).signAsync({ sub: 'user-1' }, { secret: 'secreto-de-prueba-con-mas-de-32-caracteres' });
    await get('/v1/people', jwt).expect(401);
    await request(app.getHttpServer()).post('/v1/people').set('authorization', `Bearer ${jwt}`).set('idempotency-key', 'clave-jwt-0001').send({ name: 'Ana', phone: '1' }).expect(401);
  });

  it('C2: cada respuesta atendida lleva las cabeceras del límite', async () => {
    const res = await get('/v1/people', keyR.generated.key).expect(200);
    expect(res.headers['x-ratelimit-limit']).toBe(String(LIMIT));
    expect(Number(res.headers['x-ratelimit-remaining'])).toBeLessThan(LIMIT);
    expect(Number(res.headers['x-ratelimit-reset'])).toBeGreaterThan(0);
  });

  it('C1/C3: al pasar el tope hay 429 con Retry-After, y otra llave de la misma cuenta sigue entrando', async () => {
    for (let i = 0; i < LIMIT; i++) await get('/v1/people', keyC.generated.key).expect(200);
    const blocked = await get('/v1/people', keyC.generated.key).expect(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
    expect(blocked.body.message).toContain('Superaste el límite');
    await get('/v1/people', keyR.generated.key).expect(200); // misma cuenta, otra llave
  });

  it('C8: toda llamada de una llave válida se registra, también el 429', async () => {
    const before = tracked.filter((t) => t.apiKeyId === 'key-c').length;
    await get('/v1/people', keyC.generated.key).expect(429);
    expect(tracked.filter((t) => t.apiKeyId === 'key-c')).toHaveLength(before + 1);
    expect(tracked.at(-1)).toEqual({ accountId: 'acc-a', apiKeyId: 'key-c' });
  });

  it('C4: una llave inventada no consume cupo de nadie ni se registra', async () => {
    const count = tracked.length;
    await get('/v1/people', generateApiKey().key).expect(401);
    expect(tracked).toHaveLength(count);
  });

  it('valida la consulta: take fuera de rango da 400', async () => {
    await get('/v1/people?take=1000', keyR.generated.key).expect(400);
    await get('/v1/people?take=0', keyR.generated.key).expect(400);
  });

  it('D19: las lecturas no exigen Idempotency-Key', async () => {
    await get('/v1/people', keyA.generated.key).expect(200);
    await get('/v1/tags', keyA.generated.key).expect(200);
  });

  // ───────── Escritura (PR 3) ─────────

  describe('POST /v1/people', () => {
    it('D1/D5: crea la persona en la cuenta de la llave, con 201 y el contrato público', async () => {
      const res = await post(keyA, { name: 'Ana Pérez', phone: '3001110001' }, 'crear-ana-0001').expect(201);
      expect(Object.keys(res.body).sort()).toEqual(['city', 'createdAt', 'customFields', 'id', 'identifiers', 'language', 'name', 'tags', 'updatedAt']);
      expect(res.body).toMatchObject({ name: 'Ana Pérez', identifiers: [{ type: 'PHONE', value: '3001110001' }] });
      const json = JSON.stringify(res.body);
      for (const internal of ['ownerId', 'accountId', 'acc-a', 'apikey']) expect(json).not.toContain(internal);
      // vive en la cuenta de la llave y la otra cuenta no la ve
      await get(`/v1/people/${res.body.id}`, keyA.generated.key).expect(200);
      await get(`/v1/people/${res.body.id}`, keyB.generated.key).expect(404);
      const listB = await get('/v1/people?take=100', keyB.generated.key).expect(200);
      expect(listB.body.data.map((p: { id: string }) => p.id)).not.toContain(res.body.id);
    });

    it('D1: acepta solo correo', async () => {
      const res = await post(keyA, { name: 'Solo Correo', email: 'solo@correo.co' }, 'crear-correo-0001').expect(201);
      expect(res.body.identifiers).toEqual([{ type: 'EMAIL', value: 'solo@correo.co' }]);
    });

    it('D2: si el teléfono ya existe en la cuenta no duplica y responde 200 con esa persona', async () => {
      const first = await post(keyA, { name: 'Beto', phone: '3001110002' }, 'beto-uno-00001').expect(201);
      const before = people.length;
      const second = await post(keyA, { name: 'Beto otra vez', phone: '3001110002' }, 'beto-dos-00002').expect(200);
      expect(second.body.id).toBe(first.body.id);
      expect(people).toHaveLength(before);
    });

    it('D2: el mismo teléfono en otra cuenta es otra persona (no se cruzan cuentas)', async () => {
      const a = await post(keyA, { name: 'Cruce', phone: '3001110003' }, 'cruce-a-000001').expect(201);
      const b = await post(keyB, { name: 'Cruce', phone: '3001110003' }, 'cruce-b-000001').expect(201);
      expect(b.body.id).not.toBe(a.body.id);
    });

    it('D4: una llave que solo lee recibe 403 al escribir y no se crea nada', async () => {
      const before = createCalls;
      await post(keyR, { name: 'Nadie', phone: '3001110004' }, 'solo-lee-000001').expect(403);
      expect(createCalls).toBe(before);
    });

    it('D4: una llave que solo escribe puede crear pero no leer', async () => {
      await post(keyW, { name: 'Escribe', phone: '3001110005' }, 'solo-escribe-01').expect(201);
      await get('/v1/people', keyW.generated.key).expect(403);
      await get('/v1/people/1', keyW.generated.key).expect(403);
    });

    it('D6: un cuerpo inválido responde 400 sin crear nada', async () => {
      const before = createCalls;
      const bodies: object[] = [{}, { name: '' }, { name: '   ', phone: '3001110006' }, { name: 'Ana' }, { name: 'Ana', email: 'no-es-correo' }, { name: 'x'.repeat(121), phone: '3001110006' }];
      for (const [i, body] of bodies.entries()) await post(keyA, body, `invalido-${i}-000001`).expect(400);
      expect(createCalls).toBe(before); // ni siquiera llegan al servicio
    });

    it('D6: un teléfono inválido lo rechaza el servicio con 400', async () => {
      await post(keyA, { name: 'Ana', phone: 'abc' }, 'telefono-malo-001').expect(400);
    });

    it('D8: sin Idempotency-Key, o con un formato inválido, responde 400 y no ejecuta nada', async () => {
      const before = createCalls;
      const missing = await post(keyA, { name: 'Ana', phone: '3001110007' }).expect(400);
      expect(missing.body.message).toContain('Idempotency-Key');
      for (const bad of ['corta', 'con espacios aquí', 'a'.repeat(65), 'con/barra/aaaa']) await post(keyA, { name: 'Ana', phone: '3001110007' }, bad).expect(400);
      expect(createCalls).toBe(before);
    });

    it('D9: repetir la misma petición devuelve el mismo estado y cuerpo, sin ejecutar ni crear otra persona', async () => {
      const first = await post(keyA, { name: 'Repetida', phone: '3001110008' }, 'repetida-000001').expect(201);
      expect(first.headers['idempotent-replayed']).toBeUndefined();
      const calls = createCalls;
      const count = people.length;
      const again = await post(keyA, { name: 'Repetida', phone: '3001110008' }, 'repetida-000001');
      expect(again.status).toBe(201); // el estado original, no un 200
      expect(again.body).toEqual(first.body);
      expect(again.headers['idempotent-replayed']).toBe('true');
      expect(createCalls).toBe(calls);
      expect(people).toHaveLength(count);
    });

    it('D9: el orden de las claves del cuerpo no cambia la petición', async () => {
      await post(keyA, { name: 'Orden', phone: '3001110009' }, 'orden-claves-001').expect(201);
      const again = await post(keyA, { phone: '3001110009', name: 'Orden' }, 'orden-claves-001');
      expect(again.status).toBe(201);
      expect(again.headers['idempotent-replayed']).toBe('true');
    });

    it('D10: la misma llave con un cuerpo distinto responde 422 y no ejecuta', async () => {
      await post(keyA, { name: 'Original', phone: '3001110010' }, 'distinto-000001').expect(201);
      const calls = createCalls;
      const clash = await post(keyA, { name: 'Original', phone: '3001110011' }, 'distinto-000001').expect(422);
      expect(clash.body.message).toContain('Idempotency-Key');
      expect(createCalls).toBe(calls);
    });

    it('D11: peticiones simultáneas con la misma llave ejecutan una sola vez', async () => {
      const calls = createCalls;
      const results = await Promise.all(Array.from({ length: 6 }, () => post(keyA, { name: 'Carrera', phone: '3001110012' }, 'carrera-000001')));
      expect(createCalls).toBe(calls + 1);
      const executed = results.filter((r) => r.status === 201 && !r.headers['idempotent-replayed']);
      expect(executed).toHaveLength(1);
      // el resto fue una repetición (201) o un 409 mientras la primera seguía en curso
      for (const r of results) expect([201, 409]).toContain(r.status);
      for (const r of results.filter((r) => r.status === 409)) expect(r.headers['retry-after']).toBe('1');
    });

    it('D12: si la petición falla, la llave se libera y se puede corregir y reintentar con la misma', async () => {
      await post(keyA, { name: 'Corregir', email: 'mal-correo' }, 'corregir-000001').expect(400);
      const fixed = await post(keyA, { name: 'Corregir', email: 'bien@correo.co' }, 'corregir-000001').expect(201);
      expect(fixed.headers['idempotent-replayed']).toBeUndefined();
    });

    it('D12: un fallo del servicio también libera la llave', async () => {
      await post(keyA, { name: 'Ana', phone: 'abc' }, 'falla-servicio-01').expect(400);
      const retry = await post(keyA, { name: 'Ana', phone: '3001110013' }, 'falla-servicio-01').expect(201);
      expect(retry.headers['idempotent-replayed']).toBeUndefined();
    });

    it('D13: la llave de idempotencia es por llave de API: otra llave de la misma cuenta no la ve ni choca', async () => {
      const first = await post(keyA, { name: 'Compartida', phone: '3001110014' }, 'compartida-00001').expect(201);
      const other = await post(keyA2, { name: 'Compartida', phone: '3001110014' }, 'compartida-00001');
      expect(other.headers['idempotent-replayed']).toBeUndefined(); // no es una repetición de la de keyA
      expect(other.status).toBe(200); // se ejecutó y encontró a la persona ya creada
      expect(other.body.id).toBe(first.body.id);
      // y la de keyA sigue repitiendo su respuesta original
      const replay = await post(keyA, { name: 'Compartida', phone: '3001110014' }, 'compartida-00001');
      expect(replay.status).toBe(201);
      expect(replay.headers['idempotent-replayed']).toBe('true');
    });

    it('D13: la llave de otra cuenta con la misma cadena tampoco ve la respuesta', async () => {
      const a = await post(keyA, { name: 'Ajena', phone: '3001110015' }, 'cadena-comun-0001').expect(201);
      const b = await post(keyB, { name: 'Ajena', phone: '3001110015' }, 'cadena-comun-0001').expect(201);
      expect(b.body.id).not.toBe(a.body.id);
      expect(b.headers['idempotent-replayed']).toBeUndefined();
    });

    it('D16: las escrituras, y también sus repeticiones, cuentan para el registro de llamadas', async () => {
      const before = tracked.filter((t) => t.apiKeyId === 'key-a2').length;
      await post(keyA2, { name: 'Registro', phone: '3001110016' }, 'registro-000001').expect(201);
      await post(keyA2, { name: 'Registro', phone: '3001110016' }, 'registro-000001').expect(201);
      expect(tracked.filter((t) => t.apiKeyId === 'key-a2')).toHaveLength(before + 2);
    });
  });

  // ───────── Etiquetas (PR 3) ─────────

  describe('GET /v1/tags', () => {
    it('D17: lista solo las etiquetas de la cuenta de la llave, con el contrato acordado', async () => {
      const a = await get('/v1/tags', keyA.generated.key).expect(200);
      const b = await get('/v1/tags', keyB.generated.key).expect(200);
      expect(a.body.data).toEqual([{ id: 't1', name: 'vip', color: '#fff', category: 'servicio' }]);
      expect(b.body.data).toEqual([{ id: 't2', name: 'ajena', color: '#000', category: null }]);
      expect(JSON.stringify(a.body)).not.toContain('accountId');
    });

    it('D17: sin el permiso tags:read responde 403, y tags:read no da acceso a personas', async () => {
      await get('/v1/tags', keyR.generated.key).expect(403);
      await get('/v1/tags', keyW.generated.key).expect(403);
      await get('/v1/tags').expect(401);
    });
  });
});
