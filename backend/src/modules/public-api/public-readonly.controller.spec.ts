import { NotFoundException, StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

vi.mock('../../config/env.js', () => ({ env: () => ({ JWT_ACCESS_SECRET: 'secreto-de-prueba-con-mas-de-32-caracteres' }) }));

import { TenantContext } from '../../common/context/tenant-context.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';
import { ApiCallLogService } from './api-call-log.service.js';
import { generateApiKey } from './api-key.js';
import { PublicConversationsController } from './public-conversations.controller.js';
import { PublicOpportunitiesController } from './public-opportunities.controller.js';
import { RateLimiter } from './rate-limiter.js';

const date = new Date('2026-12-01T10:00:00Z');
const opp = (id: string, accountId: string, extra: Record<string, unknown> = {}) => ({
  id,
  accountId,
  personId: `p-${id}`,
  conversationId: null,
  pipelineId: 'pl1',
  title: `Oportunidad ${id}`,
  value: { toNumber: () => 1000 },
  currency: 'COP',
  stageEnteredAt: date,
  closedAt: null,
  lostReason: null,
  createdAt: date,
  updatedAt: date,
  ownerId: 'user-secreto',
  score: 77,
  attribution: { gclid: 'secreto' },
  lostNote: 'nota interna',
  stage: { id: 's1', name: 'Nuevo', kind: 'OPEN' },
  ...extra,
});
const conv = (id: string, accountId: string, extra: Record<string, unknown> = {}) => ({
  id,
  accountId,
  personId: `p-${id}`,
  status: 'OPEN',
  lastMessageAt: date,
  lastInboundAt: null,
  createdAt: date,
  assigneeId: 'user-secreto',
  lastMessagePreview: 'texto privado del cliente',
  summary: 'resumen de IA',
  channel: { type: 'WHATSAPP' },
  ...extra,
});

describe('/v1/opportunities y /v1/conversations (HTTP, sin base de datos)', () => {
  let app: INestApplication<App>;
  const make = (id: string, accountId: string, scopes: string[]) => ({ id, accountId, scopes, generated: generateApiKey() });
  const keyA = make('key-a', 'acc-a', ['opportunities:read', 'conversations:read']);
  const keyB = make('key-b', 'acc-b', ['opportunities:read', 'conversations:read']);
  const keyOpp = make('key-opp', 'acc-a', ['opportunities:read']);
  const keyConv = make('key-conv', 'acc-a', ['conversations:read']);
  const keyPeople = make('key-people', 'acc-a', ['people:read', 'people:write', 'tags:read']);
  const rows = new Map(
    [keyA, keyB, keyOpp, keyConv, keyPeople].map((k) => [
      k.generated.prefix,
      { id: k.id, accountId: k.accountId, keyHash: k.generated.hash, scopes: k.scopes, revokedAt: null, expiresAt: null, lastUsedAt: null, account: { status: 'ACTIVE' } },
    ]),
  );
  const opps = [
    opp('1', 'acc-a'),
    opp('2', 'acc-a', { stage: { id: 's9', name: 'Ganado', kind: 'WON' }, personId: 'p-comun' }),
    opp('3', 'acc-a', { stage: { id: 's8', name: 'Perdido', kind: 'LOST' }, lostReason: 'Precio' }),
    opp('4', 'acc-b'),
  ];
  const convs = [conv('1', 'acc-a'), conv('2', 'acc-a', { status: 'RESOLVED', personId: 'p-comun' }), conv('3', 'acc-b')];
  const calls = { opp: [] as Record<string, unknown>[], conv: [] as Record<string, unknown>[] };

  /** Imita al servicio real: filtra por la cuenta del contexto y por los filtros pedidos. */
  const page = <T extends { id: string; accountId: string }>(all: T[], filter: (row: T) => boolean, params: { cursor?: string; take?: number }) => {
    const mine = all.filter((r) => r.accountId === TenantContext.current().accountId && filter(r));
    const start = params.cursor ? mine.findIndex((r) => r.id === params.cursor) + 1 : 0;
    const take = Math.min(params.take ?? 50, 100);
    const items = mine.slice(start, start + take);
    return { items, nextCursor: start + take < mine.length ? items[items.length - 1].id : null };
  };

  beforeAll(async () => {
    const pipeline = {
      listPage: async (params: { kind?: string; personId?: string; cursor?: string; take?: number }) => {
        calls.opp.push(params);
        return page(opps, (r) => (!params.kind || r.stage.kind === params.kind) && (!params.personId || r.personId === params.personId), params);
      },
      findOne: async (id: string) => {
        const found = opps.find((r) => r.id === id && r.accountId === TenantContext.current().accountId);
        if (!found) throw new NotFoundException('Oportunidad no encontrada');
        return found;
      },
    };
    const inbox = {
      listPage: async (params: { status?: string; personId?: string; cursor?: string; take?: number }) => {
        calls.conv.push(params);
        return page(convs, (r) => (!params.status || r.status === params.status) && (!params.personId || r.personId === params.personId), params);
      },
      findOne: async (id: string) => {
        const found = convs.find((r) => r.id === id && r.accountId === TenantContext.current().accountId);
        if (!found) throw new NotFoundException('Conversación no encontrada');
        return found;
      },
    };
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [PublicOpportunitiesController, PublicConversationsController],
      providers: [
        { provide: PipelineService, useValue: pipeline },
        { provide: InboxService, useValue: inbox },
        {
          provide: PrismaService,
          useValue: { apiKey: { findUnique: async ({ where }: { where: { prefix: string } }) => rows.get(where.prefix) ?? null, update: async () => ({}) }, user: { findUnique: async () => null } },
        },
        {
          provide: RateLimiter,
          useValue: { check: async () => ({ allowed: true, limit: 120, remaining: 119, resetSeconds: 60 }) },
        },
        { provide: ApiCallLogService, useValue: { track: () => undefined } },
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

  const get = (path: string, key?: { generated: { key: string } } | string) => {
    const req = request(app.getHttpServer()).get(path);
    const token = typeof key === 'string' ? key : key?.generated.key;
    return token ? req.set('authorization', `Bearer ${token}`) : req;
  };
  const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((r) => r.id);

  // ───────── Oportunidades ─────────

  describe('GET /v1/opportunities', () => {
    it('E1/E9: cada llave ve solo las oportunidades de su cuenta', async () => {
      expect(ids(await get('/v1/opportunities', keyA).expect(200))).toEqual(['1', '2', '3']);
      expect(ids(await get('/v1/opportunities', keyB).expect(200))).toEqual(['4']);
    });

    it('E2: filtra por tipo de etapa y por persona', async () => {
      expect(ids(await get('/v1/opportunities?kind=WON', keyA).expect(200))).toEqual(['2']);
      expect(ids(await get('/v1/opportunities?kind=LOST', keyA).expect(200))).toEqual(['3']);
      expect(ids(await get('/v1/opportunities?personId=p-comun', keyA).expect(200))).toEqual(['2']);
    });

    it('E9: filtrar por una persona de otra cuenta no devuelve nada ajeno', async () => {
      expect(ids(await get('/v1/opportunities?personId=p-4', keyA).expect(200))).toEqual([]);
    });

    it('E1: pagina con cursor sin repetir y reenvía take y cursor al servicio', async () => {
      const first = await get('/v1/opportunities?take=2', keyA).expect(200);
      expect(ids(first)).toEqual(['1', '2']);
      expect(first.body.nextCursor).toBe('2');
      const second = await get(`/v1/opportunities?take=2&cursor=${first.body.nextCursor}`, keyA).expect(200);
      expect(ids(second)).toEqual(['3']);
      expect(second.body.nextCursor).toBeNull();
      expect(calls.opp.at(-1)).toMatchObject({ take: 2, cursor: '2' });
    });

    it('E3/E9: por id, la propia da 200 y la de otra cuenta da 404', async () => {
      await get('/v1/opportunities/1', keyA).expect(200);
      await get('/v1/opportunities/4', keyA).expect(404);
      await get('/v1/opportunities/1', keyB).expect(404);
      await get('/v1/opportunities/no-existe', keyA).expect(404);
    });

    it('E4: devuelve el contrato público y no filtra campos internos', async () => {
      const res = await get('/v1/opportunities/3', keyA).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(
        ['closedAt', 'conversationId', 'createdAt', 'currency', 'id', 'lostReason', 'personId', 'pipelineId', 'stage', 'stageEnteredAt', 'title', 'updatedAt', 'value'].sort(),
      );
      expect(res.body).toMatchObject({ value: 1000, lostReason: 'Precio', stage: { kind: 'LOST', name: 'Perdido' } });
      const json = JSON.stringify(res.body);
      for (const internal of ['user-secreto', 'ownerId', 'score', 'attribution', 'gclid', 'lostNote', 'nota interna', 'accountId', 'acc-a']) expect(json).not.toContain(internal);
      const list = await get('/v1/opportunities', keyA).expect(200);
      for (const internal of ['user-secreto', 'attribution', 'lostNote', 'accountId']) expect(JSON.stringify(list.body)).not.toContain(internal);
    });

    it('E11: filtros inválidos responden 400 sin consultar', async () => {
      const before = calls.opp.length;
      for (const q of ['kind=ABIERTA', 'kind=open', 'take=0', 'take=101', 'take=abc', `personId=${'x'.repeat(65)}`, `cursor=${'x'.repeat(65)}`]) {
        await get(`/v1/opportunities?${q}`, keyA).expect(400);
      }
      expect(calls.opp).toHaveLength(before);
    });

    it('E10: sin el permiso responde 403, también con permisos de otros recursos', async () => {
      await get('/v1/opportunities', keyConv).expect(403);
      await get('/v1/opportunities/1', keyConv).expect(403);
      await get('/v1/opportunities', keyPeople).expect(403);
    });
  });

  // ───────── Conversaciones ─────────

  describe('GET /v1/conversations', () => {
    it('E5/E9: cada llave ve solo las conversaciones de su cuenta', async () => {
      expect(ids(await get('/v1/conversations', keyA).expect(200))).toEqual(['1', '2']);
      expect(ids(await get('/v1/conversations', keyB).expect(200))).toEqual(['3']);
    });

    it('E6: filtra por estado y por persona', async () => {
      expect(ids(await get('/v1/conversations?status=RESOLVED', keyA).expect(200))).toEqual(['2']);
      expect(ids(await get('/v1/conversations?status=OPEN', keyA).expect(200))).toEqual(['1']);
      expect(ids(await get('/v1/conversations?personId=p-comun', keyA).expect(200))).toEqual(['2']);
    });

    it('E9: filtrar por una persona de otra cuenta no devuelve nada ajeno', async () => {
      expect(ids(await get('/v1/conversations?personId=p-3', keyA).expect(200))).toEqual([]);
    });

    it('E5: pagina con cursor sin repetir', async () => {
      const first = await get('/v1/conversations?take=1', keyA).expect(200);
      expect(ids(first)).toEqual(['1']);
      expect(first.body.nextCursor).toBe('1');
      const second = await get('/v1/conversations?take=1&cursor=1', keyA).expect(200);
      expect(ids(second)).toEqual(['2']);
      expect(second.body.nextCursor).toBeNull();
    });

    it('E7/E9: por id, la propia da 200 y la de otra cuenta da 404', async () => {
      await get('/v1/conversations/1', keyA).expect(200);
      await get('/v1/conversations/3', keyA).expect(404);
      await get('/v1/conversations/1', keyB).expect(404);
    });

    it('E8: devuelve el contrato público y no filtra mensajes ni campos internos', async () => {
      const res = await get('/v1/conversations/1', keyA).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['channelType', 'createdAt', 'id', 'lastInboundAt', 'lastMessageAt', 'personId', 'status']);
      expect(res.body).toMatchObject({ channelType: 'WHATSAPP', status: 'OPEN', lastInboundAt: null });
      for (const body of [res.body, (await get('/v1/conversations', keyA).expect(200)).body]) {
        const json = JSON.stringify(body);
        for (const internal of ['user-secreto', 'assigneeId', 'texto privado', 'lastMessagePreview', 'resumen de IA', 'summary', 'accountId']) expect(json).not.toContain(internal);
      }
    });

    it('E11: filtros inválidos responden 400 sin consultar', async () => {
      const before = calls.conv.length;
      for (const q of ['status=ABIERTA', 'status=open', 'take=0', 'take=101', 'take=abc']) await get(`/v1/conversations?${q}`, keyA).expect(400);
      expect(calls.conv).toHaveLength(before);
    });

    it('E10: sin el permiso responde 403, también con permisos de otros recursos', async () => {
      await get('/v1/conversations', keyOpp).expect(403);
      await get('/v1/conversations/1', keyOpp).expect(403);
      await get('/v1/conversations', keyPeople).expect(403);
    });
  });

  // ───────── Comunes ─────────

  it('E12: sin llave o con una inventada responde 401 con el mismo mensaje, también para un JWT de sesión', async () => {
    const jwt = await app.get(JwtService).signAsync({ sub: 'user-1' }, { secret: 'secreto-de-prueba-con-mas-de-32-caracteres' });
    for (const path of ['/v1/opportunities', '/v1/opportunities/1', '/v1/conversations', '/v1/conversations/1']) {
      const none = await get(path).expect(401);
      const fake = await get(path, generateApiKey().key).expect(401);
      await get(path, jwt).expect(401);
      expect(none.body.message).toBe(fake.body.message);
    }
  });
});
