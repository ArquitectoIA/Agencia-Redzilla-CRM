import { PATH_METADATA, METHOD_METADATA, INTERCEPTORS_METADATA } from '@nestjs/common/constants.js';
import { RequestMethod, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { z } from 'zod';
import {
  ChannelType,
  ConversationStatus,
  IdentifierType,
  MessageDirection,
  MessageStatus,
  MessageType,
  SenderType,
  StageKind,
} from '../../generated/prisma/enums.js';
import { API_KEY_SCOPES } from './api-key.js';
import { REQUIRED_SCOPE } from './api-key.guard.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';
import { buildPublicApiDocument, mountPublicApiDocs, PUBLIC_V1_CONTROLLERS } from './public-api-docs.js';
import { createPersonSchema, listPeopleQuery } from './public-people.controller.js';
import { listOpportunitiesQuery } from './public-opportunities.controller.js';
import { listConversationsQuery, listMessagesQuery } from './public-conversations.controller.js';
import { ATTRIBUTION_KEYS, toPublicOpportunity } from './public-opportunity.js';
import { toPublicConversation } from './public-conversation.js';
import { toPublicMessage } from './public-message.js';
import { toPublicPerson } from './public-person.js';

type Json = Record<string, any>;
const doc = buildPublicApiDocument() as unknown as Json;

/** Resuelve un `$ref` interno del documento. */
const deref = (node: Json): Json => {
  if (typeof node?.$ref !== 'string') return node;
  const target = node.$ref.replace(/^#\//, '').split('/').reduce<Json | undefined>((acc, key) => acc?.[key], doc);
  if (!target) throw new Error(`Referencia sin resolver: ${node.$ref}`);
  return deref(target);
};

const operations = Object.entries(doc.paths as Json).flatMap(([path, item]) =>
  Object.entries(item as Json)
    .filter(([method]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method))
    .map(([method, op]) => ({ method: method.toUpperCase(), path, op: op as Json })),
);

/** Las rutas reales de los controladores de /v1, leídas de los metadatos de Nest. */
function realRoutes() {
  return PUBLIC_V1_CONTROLLERS.flatMap((controller) => {
    const base = Reflect.getMetadata(PATH_METADATA, controller) as string;
    const proto = controller.prototype as unknown as Record<string, unknown>;
    return Object.getOwnPropertyNames(proto)
      .filter((name) => name !== 'constructor')
      .flatMap((name) => {
        const handler = proto[name] as object;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
        if (method === undefined) return [];
        const sub = (Reflect.getMetadata(PATH_METADATA, handler) as string) ?? '/';
        const path = '/' + [base, sub].filter((p) => p && p !== '/').join('/');
        return [
          {
            method: RequestMethod[method],
            path: path.replace(/:(\w+)/g, '{$1}'),
            // el permiso del método manda sobre el de la clase, como en el guard
            scope: (Reflect.getMetadata(REQUIRED_SCOPE, handler) ?? Reflect.getMetadata(REQUIRED_SCOPE, controller)) as string,
            idempotent: ((Reflect.getMetadata(INTERCEPTORS_METADATA, handler) ?? []) as unknown[]).includes(IdempotencyInterceptor),
          },
        ];
      });
  });
}

const sorted = (values: Iterable<string>) => [...values].sort();
const keysOf = (schema: Json) => sorted(Object.keys(deref(schema).properties));

describe('Documento OpenAPI de /v1: estructura (F1, F3)', () => {
  it('F1: es OpenAPI 3.1.0 con título, versión, descripción en español y el servidor /api', () => {
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info.title).toMatch(/API p[úu]blica/i);
    expect(doc.info.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(doc.servers).toEqual([expect.objectContaining({ url: '/api' })]);
    for (const topic of ['rzk_', 'Idempotency-Key', 'cursor', 'X-RateLimit', 'permiso']) expect(doc.info.description).toContain(topic);
  });

  it('F3: declara el esquema de llave (Bearer rzk_…) y lo exige por defecto', () => {
    expect(doc.components.securitySchemes.ApiKey).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(doc.security).toEqual([{ ApiKey: [] }]);
  });

  it('el documento es JSON puro: no cambia al serializarlo', () => {
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });

  it('todas las referencias internas resuelven', () => {
    const refs: string[] = [];
    const walk = (node: unknown) => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          if (key === '$ref' && typeof value === 'string') refs.push(value);
          else walk(value);
        }
      }
    };
    walk(doc);
    expect(refs.length).toBeGreaterThan(10);
    for (const ref of refs) {
      expect(ref.startsWith('#/'), ref).toBe(true);
      expect(() => deref({ $ref: ref }), ref).not.toThrow();
    }
  });

  it('cada operación tiene id único, etiqueta, resumen y al menos una respuesta de éxito', () => {
    const ids = operations.map((o) => o.op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { op, method, path } of operations) {
      expect(op.operationId, `${method} ${path}`).toBeTruthy();
      expect(op.tags?.length, `${method} ${path}`).toBeGreaterThan(0);
      expect(op.summary, `${method} ${path}`).toBeTruthy();
      expect(Object.keys(op.responses).some((code) => code.startsWith('2')), `${method} ${path}`).toBe(true);
    }
  });
});

describe('Documento OpenAPI de /v1: rutas y permisos contra los controladores reales (F2, F9, F14)', () => {
  it('F2/F14: documenta exactamente las rutas y métodos que existen, ni una más ni una menos', () => {
    const real = realRoutes().map((r) => `${r.method} ${r.path}`);
    const documented = operations.map((o) => `${o.method} ${o.path}`);
    expect(sorted(documented)).toEqual(sorted(real));
    expect(real).toHaveLength(9);
  });

  it('F3/F14: el permiso de cada operación es el que exige el guard', () => {
    for (const route of realRoutes()) {
      const op = operations.find((o) => o.method === route.method && o.path === route.path)!;
      expect(op.op['x-required-scope'], `${route.method} ${route.path}`).toBe(route.scope);
    }
  });

  it('F3: todos los permisos de la API se usan en alguna operación y ninguno es inventado', () => {
    const used = new Set(operations.map((o) => o.op['x-required-scope'] as string));
    expect(sorted(used)).toEqual(sorted(API_KEY_SCOPES));
  });

  it('F5: la cabecera Idempotency-Key es obligatoria justo en las escrituras y en ninguna lectura', () => {
    for (const route of realRoutes()) {
      const op = operations.find((o) => o.method === route.method && o.path === route.path)!;
      const header = ((op.op.parameters ?? []) as Json[]).map(deref).find((p) => p.in === 'header' && p.name === 'Idempotency-Key');
      expect(Boolean(header), `${route.method} ${route.path}`).toBe(route.idempotent);
      if (header) expect(header.required).toBe(true);
    }
    expect(realRoutes().filter((r) => r.idempotent).map((r) => `${r.method} ${r.path}`)).toEqual(['POST /v1/people']);
  });

  it('F9: todas las rutas son de /v1 y no aparece nada interno ni de administración de llaves', () => {
    for (const { path } of operations) expect(path.startsWith('/v1/'), path).toBe(true);
    const text = JSON.stringify(doc);
    for (const internal of ['/api-keys', '/auth', '/contacts', '/tenancy', '/webhooks', 'accountId', 'X-Account-Id']) expect(text).not.toContain(internal);
  });
});

describe('Documento OpenAPI de /v1: entradas desde los esquemas de zod (F4)', () => {
  const paramsOf = (method: string, path: string) =>
    ((operations.find((o) => o.method === method && o.path === path)!.op.parameters ?? []) as Json[]).map(deref);
  const queryOf = (method: string, path: string) => paramsOf(method, path).filter((p) => p.in === 'query');

  it.each([
    ['GET', '/v1/people', listPeopleQuery],
    ['GET', '/v1/opportunities', listOpportunitiesQuery],
    ['GET', '/v1/conversations', listConversationsQuery],
    ['GET', '/v1/conversations/{id}/messages', listMessagesQuery],
  ] as const)('%s %s: los parámetros de consulta son los del esquema que valida las peticiones', (method, path, schema) => {
    const expected = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Json;
    const query = queryOf(method, path);
    expect(sorted(query.map((p) => p.name))).toEqual(sorted(Object.keys(expected.properties)));
    for (const param of query) {
      const { description: _d, ...schemaOnly } = param.schema;
      const { description: _e, ...expectedOnly } = expected.properties[param.name];
      expect(schemaOnly, `${path} ${param.name}`).toEqual(expectedOnly);
      expect(param.required).toBe(expected.required?.includes(param.name) ?? false);
    }
  });

  it('take de 1 a 100 y los valores permitidos de los filtros salen del código', () => {
    const take = queryOf('GET', '/v1/opportunities').find((p) => p.name === 'take')!;
    expect(take.schema).toMatchObject({ type: 'integer', minimum: 1, maximum: 100 });
    expect(queryOf('GET', '/v1/opportunities').find((p) => p.name === 'kind')!.schema.enum).toEqual(['OPEN', 'WON', 'LOST']);
    expect(queryOf('GET', '/v1/conversations').find((p) => p.name === 'status')!.schema.enum).toEqual(['BOT', 'OPEN', 'RESOLVED']);
  });

  it('las rutas con {id} declaran el parámetro de ruta, y las demás no', () => {
    for (const { method, path } of operations) {
      const pathParams = paramsOf(method, path).filter((p) => p.in === 'path');
      const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      expect(sorted(pathParams.map((p) => p.name)), path).toEqual(sorted(names));
      for (const p of pathParams) expect(p.required).toBe(true);
    }
  });

  it('F4: el cuerpo de POST /v1/people sale del esquema de zod y exige teléfono o correo', () => {
    const op = operations.find((o) => o.method === 'POST' && o.path === '/v1/people')!.op;
    const body = deref(op.requestBody.content['application/json'].schema);
    const expected = z.toJSONSchema(createPersonSchema, { io: 'input', unrepresentable: 'any' }) as Json;
    expect(op.requestBody.required).toBe(true);
    expect(sorted(Object.keys(body.properties))).toEqual(sorted(Object.keys(expected.properties)));
    expect(body.required).toEqual(expected.required);
    for (const key of Object.keys(expected.properties)) {
      const { description: _d, ...actual } = body.properties[key];
      expect(actual, key).toEqual(expected.properties[key]);
    }
    // la regla «al menos uno de los dos» no la representa zod: se declara a mano
    expect(body.anyOf).toEqual([{ required: ['phone'] }, { required: ['email'] }]);
  });
});

describe('Documento OpenAPI de /v1: respuestas (F6, F7)', () => {
  const codes = (method: string, path: string) => Object.keys(operations.find((o) => o.method === method && o.path === path)!.op.responses);

  it('F6: toda operación documenta 401, 403 y 429', () => {
    for (const { method, path } of operations) for (const code of ['401', '403', '429']) expect(codes(method, path), `${method} ${path}`).toContain(code);
  });

  it('F6: 400 donde hay parámetros o cuerpo y 404 donde hay {id}', () => {
    for (const { method, path, op } of operations) {
      const hasInput = ((op.parameters ?? []) as Json[]).map(deref).some((p) => p.in === 'query') || Boolean(op.requestBody);
      expect(codes(method, path).includes('400'), `${method} ${path} 400`).toBe(hasInput);
      expect(codes(method, path).includes('404'), `${method} ${path} 404`).toBe(path.includes('{'));
    }
  });

  it('F6: POST /v1/people documenta además 409 y 422', () => {
    expect(codes('POST', '/v1/people')).toEqual(expect.arrayContaining(['201', '200', '400', '409', '422']));
  });

  it('F7: las respuestas de éxito llevan las cabeceras del límite, y el 429 el Retry-After', () => {
    for (const { method, path, op } of operations) {
      for (const [code, response] of Object.entries(op.responses as Json)) {
        const headers = Object.keys(deref(response).headers ?? {});
        if (code.startsWith('2')) {
          for (const h of ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset']) expect(headers, `${method} ${path} ${code}`).toContain(h);
        }
        if (code === '429') expect(headers, `${method} ${path}`).toContain('Retry-After');
      }
    }
  });

  it('F7: las respuestas de POST /v1/people declaran Idempotent-Replayed', () => {
    const op = operations.find((o) => o.method === 'POST' && o.path === '/v1/people')!.op;
    for (const code of ['200', '201']) expect(Object.keys(deref(op.responses[code]).headers)).toContain('Idempotent-Replayed');
  });

  it('las respuestas de éxito de las listas son páginas con data y nextCursor', () => {
    for (const { op, method, path } of operations.filter((o) => o.method === 'GET' && !o.path.includes('{') && o.path !== '/v1/tags')) {
      const schema = deref(deref(op.responses['200']).content['application/json'].schema);
      expect(sorted(Object.keys(schema.properties)), `${method} ${path}`).toEqual(['data', 'nextCursor']);
    }
  });

  it('el error tiene la forma que responde la API', () => {
    expect(Object.keys(doc.components.schemas.Error.properties).sort()).toEqual(['error', 'message', 'statusCode']);
  });
});

describe('Documento OpenAPI de /v1: contratos de salida contra las funciones toPublic* (F8, F15)', () => {
  const schemas = doc.components.schemas as Json;
  const date = new Date('2026-12-01T10:00:00Z');

  it('Person coincide con toPublicPerson', () => {
    const out = toPublicPerson({ id: 'p', name: 'A', city: null, language: null, customFields: {}, createdAt: date, updatedAt: date, identifiers: [{ type: 'PHONE', value: '1' }], tags: [{ tag: { name: 't' } }] });
    expect(keysOf(schemas.Person)).toEqual(sorted(Object.keys(out)));
    expect(deref(schemas.Person).required.sort()).toEqual(sorted(Object.keys(out)));
    expect(keysOf(schemas.Person.properties.identifiers.items)).toEqual(['type', 'value']);
  });

  it('Opportunity coincide con toPublicOpportunity, con su etapa y su atribución', () => {
    const out = toPublicOpportunity({
      id: 'o', personId: 'p', conversationId: null, pipelineId: 'pl', ownerId: null, title: 't', value: 1, currency: 'COP',
      stageEnteredAt: date, closedAt: null, lostReason: null, attribution: null, createdAt: date, updatedAt: date, stage: { id: 's', name: 'n', kind: 'OPEN' },
    });
    expect(keysOf(schemas.Opportunity)).toEqual(sorted(Object.keys(out)));
    expect(deref(schemas.Opportunity).required.sort()).toEqual(sorted(Object.keys(out)));
    expect(keysOf(schemas.Opportunity.properties.stage)).toEqual(sorted(Object.keys(out.stage)));
    expect(keysOf(schemas.Attribution)).toEqual(sorted(ATTRIBUTION_KEYS));
  });

  it('Conversation coincide con toPublicConversation', () => {
    const out = toPublicConversation({ id: 'c', personId: 'p', assigneeId: null, status: 'OPEN', lastMessageAt: date, lastInboundAt: null, createdAt: date, channel: { type: 'WHATSAPP' } });
    expect(keysOf(schemas.Conversation)).toEqual(sorted(Object.keys(out)));
    expect(deref(schemas.Conversation).required.sort()).toEqual(sorted(Object.keys(out)));
  });

  it('Message coincide con toPublicMessage', () => {
    const out = toPublicMessage({ id: 'm', direction: 'INBOUND', senderType: 'CONTACT', senderUserId: null, type: 'TEXT', body: 'x', status: 'RECEIVED', createdAt: date });
    expect(keysOf(schemas.Message)).toEqual(sorted(Object.keys(out)));
    expect(deref(schemas.Message).required.sort()).toEqual(sorted(Object.keys(out)));
  });

  it('Tag tiene las propiedades acordadas', () => {
    expect(keysOf(schemas.Tag)).toEqual(['category', 'color', 'id', 'name']);
  });

  it('F15: los enums del documento son los de la base', () => {
    const values = (enumObject: Record<string, string>) => sorted(Object.values(enumObject));
    expect(sorted(schemas.Person.properties.identifiers.items.properties.type.enum)).toEqual(values(IdentifierType));
    expect(sorted(schemas.Opportunity.properties.stage.properties.kind.enum)).toEqual(values(StageKind));
    expect(sorted(schemas.Conversation.properties.status.enum)).toEqual(values(ConversationStatus));
    expect(sorted(schemas.Conversation.properties.channelType.enum)).toEqual(values(ChannelType));
    expect(sorted(schemas.Message.properties.direction.enum)).toEqual(values(MessageDirection));
    expect(sorted(schemas.Message.properties.senderType.enum)).toEqual(values(SenderType));
    expect(sorted(schemas.Message.properties.type.enum)).toEqual(values(MessageType).filter((t) => t !== 'NOTE'));
    expect(sorted(schemas.Message.properties.status.enum)).toEqual(values(MessageStatus));
  });

  it('el tipo NOTE (notas internas) nunca aparece como tipo de mensaje documentado', () => {
    expect(schemas.Message.properties.type.enum).not.toContain('NOTE');
  });

  it('el valor de la oportunidad se documenta como número', () => {
    expect(schemas.Opportunity.properties.value.type).toBe('number');
  });
});

describe('Publicación de la documentación (F10, F11)', () => {
  async function appWith(enabled: boolean) {
    const moduleRef = await Test.createTestingModule({}).compile();
    const app: INestApplication<App> = moduleRef.createNestApplication();
    mountPublicApiDocs(app, enabled);
    await app.init();
    return app;
  }

  it('F10: con el interruptor encendido sirve el JSON y la página, sin autenticación', async () => {
    const app = await appWith(true);
    try {
      const json = await request(app.getHttpServer()).get('/api/v1/openapi.json').expect(200);
      expect(json.headers['content-type']).toMatch(/json/);
      expect(json.body).toEqual(JSON.parse(JSON.stringify(buildPublicApiDocument())));
      const page = await request(app.getHttpServer()).get('/api/v1/docs').expect(200);
      expect(page.headers['content-type']).toMatch(/html/);
      expect(page.text).toMatch(/swagger/i);
    } finally {
      await app.close();
    }
  });

  it.each(['/api/v1/docs', '/api/v1/docs/'])('F10: la página %s carga de verdad: todos los archivos que pide, resueltos como los resuelve un navegador, se sirven', async (pageUrl) => {
    const app = await appWith(true);
    try {
      const page = await request(app.getHttpServer()).get(pageUrl).expect(200);
      const assets = [...page.text.matchAll(/(?:src|href)="([^"#]+\.(?:js|css))"/g)].map((m) => m[1]);
      expect(assets.length).toBeGreaterThanOrEqual(3); // estilos, script y arranque de Swagger UI
      for (const asset of assets) {
        const url = new URL(asset, `http://local${pageUrl}`).pathname; // los enlaces son relativos a la URL de la página
        const res = await request(app.getHttpServer()).get(url);
        expect(res.status, `${pageUrl} → ${url}`).toBe(200);
        expect(res.headers['content-type'], url).toMatch(/javascript|css/);
      }
    } finally {
      await app.close();
    }
  });

  it('F10: el arranque de la página lleva nuestro documento, no uno de ejemplo', async () => {
    const app = await appWith(true);
    try {
      const init = await request(app.getHttpServer()).get('/api/v1/docs/swagger-ui-init.js').expect(200);
      expect(init.text).toContain('Redzy — API pública');
      for (const path of Object.keys(buildPublicApiDocument().paths)) expect(init.text, path).toContain(path);
      expect(init.text).not.toMatch(/petstore/i);
    } finally {
      await app.close();
    }
  });

  it('F11: con el interruptor apagado no existe ninguna de las dos rutas', async () => {
    const app = await appWith(false);
    try {
      await request(app.getHttpServer()).get('/api/v1/openapi.json').expect(404);
      await request(app.getHttpServer()).get('/api/v1/docs').expect(404);
    } finally {
      await app.close();
    }
  });

  it('F12: solo publica la documentación de /v1, no otras rutas de documentación', async () => {
    const app = await appWith(true);
    try {
      for (const path of ['/api/docs', '/api/docs-json', '/api/v1/docs-json']) await request(app.getHttpServer()).get(path).expect(404);
    } finally {
      await app.close();
    }
  });
});
