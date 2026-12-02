import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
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
import { ApiCallLogService } from './api-call-log.service.js';
import { generateApiKey } from './api-key.js';
import { PublicPeopleController } from './public-people.controller.js';
import { RateLimiter, type CounterStore } from './rate-limiter.js';

const LIMIT = 20;
/** Contador en memoria: la ventana nace en el primer golpe, como en Redis. */
function memoryStore(): CounterStore {
  const entries = new Map<string, { count: number; expiresAt: number }>();
  return {
    async hit(key, windowSeconds) {
      let entry = entries.get(key);
      if (!entry || entry.expiresAt <= Date.now()) {
        entry = { count: 0, expiresAt: Date.now() + windowSeconds * 1000 };
        entries.set(key, entry);
      }
      entry.count += 1;
      return { count: entry.count, ttlSeconds: Math.ceil((entry.expiresAt - Date.now()) / 1000) };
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

describe('GET /v1/people (HTTP, sin base de datos)', () => {
  let app: INestApplication<App>;
  const keyA = generateApiKey();
  const keyB = generateApiKey();
  const keyC = generateApiKey();
  const tracked: { accountId: string; apiKeyId: string }[] = [];
  const keys = new Map(
    [
      [keyA, 'key-a', 'acc-a'],
      [keyB, 'key-b', 'acc-b'],
      [keyC, 'key-c', 'acc-a'],
    ].map(([k, id, accountId]) => [
      (k as typeof keyA).prefix,
      { id, accountId, keyHash: (k as typeof keyA).hash, scopes: ['people:read'], revokedAt: null, expiresAt: null, lastUsedAt: null, account: { status: 'ACTIVE' } },
    ]),
  );
  const people = [person('1', 'acc-a'), person('2', 'acc-a'), person('3', 'acc-b'), person('9', 'acc-a', { mergedIntoId: '1' })];

  beforeAll(async () => {
    const identity = {
      // Igual que el servicio real: filtra siempre por la cuenta del contexto y deja fuera las fusionadas.
      list: async () => ({ items: people.filter((p) => p.accountId === TenantContext.current().accountId && !p.mergedIntoId), nextCursor: null }),
      get: async (id: string) => {
        const found = people.find((p) => p.id === id && p.accountId === TenantContext.current().accountId);
        if (!found) throw new (await import('@nestjs/common')).NotFoundException('Contacto no encontrado');
        return found;
      },
    };
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [PublicPeopleController],
      providers: [
        { provide: IdentityService, useValue: identity },
        { provide: PrismaService, useValue: { apiKey: { findUnique: async ({ where }: { where: { prefix: string } }) => keys.get(where.prefix) ?? null, update: async () => ({}) }, user: { findUnique: async () => null } } },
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

  it('B15/B19: cada llave ve solo las personas de su cuenta', async () => {
    const a = await get('/v1/people', keyA.key).expect(200);
    const b = await get('/v1/people', keyB.key).expect(200);
    expect(a.body.data.map((p: { id: string }) => p.id)).toEqual(['1', '2']);
    expect(b.body.data.map((p: { id: string }) => p.id)).toEqual(['3']);
  });

  it('B18: las personas fusionadas no aparecen en la lista ni por id', async () => {
    const list = await get('/v1/people', keyA.key).expect(200);
    expect(list.body.data.map((p: { id: string }) => p.id)).not.toContain('9');
    await get('/v1/people/9', keyA.key).expect(404);
  });

  it('B16/B19: por id, la propia da 200 y la de otra cuenta da 404', async () => {
    await get('/v1/people/1', keyA.key).expect(200);
    await get('/v1/people/3', keyA.key).expect(404);
    await get('/v1/people/1', keyB.key).expect(404);
  });

  it('B17: devuelve el contrato público y no filtra campos internos', async () => {
    const res = await get('/v1/people/1', keyA.key).expect(200);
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
  });

  it('C2: cada respuesta atendida lleva las cabeceras del límite', async () => {
    const res = await get('/v1/people', keyA.key).expect(200);
    expect(res.headers['x-ratelimit-limit']).toBe(String(LIMIT));
    expect(Number(res.headers['x-ratelimit-remaining'])).toBeLessThan(LIMIT);
    expect(Number(res.headers['x-ratelimit-reset'])).toBeGreaterThan(0);
  });

  it('C1/C3: al pasar el tope hay 429 con Retry-After, y otra llave de la misma cuenta sigue entrando', async () => {
    for (let i = 0; i < LIMIT; i++) await get('/v1/people', keyC.key).expect(200);
    const blocked = await get('/v1/people', keyC.key).expect(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
    expect(blocked.body.message).toContain('Superaste el límite');
    // key-a es de la misma cuenta que key-c y no se ve afectada
    await get('/v1/people', keyA.key).expect(200);
  });

  it('C8: toda llamada de una llave válida se registra, también el 429', async () => {
    const before = tracked.filter((t) => t.apiKeyId === 'key-c').length;
    await get('/v1/people', keyC.key).expect(429);
    expect(tracked.filter((t) => t.apiKeyId === 'key-c')).toHaveLength(before + 1);
    expect(tracked.at(-1)).toEqual({ accountId: 'acc-a', apiKeyId: 'key-c' });
  });

  it('C4: una llave inventada no consume cupo de nadie ni se registra', async () => {
    const count = tracked.length;
    await get('/v1/people', generateApiKey().key).expect(401);
    expect(tracked).toHaveLength(count);
  });

  it('valida la consulta: take fuera de rango da 400', async () => {
    await get('/v1/people?take=1000', keyA.key).expect(400);
    await get('/v1/people?take=0', keyA.key).expect(400);
  });
});
