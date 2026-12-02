import type { INestApplication } from '@nestjs/common';
import { SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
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
import { IDEMPOTENCY_KEY_FORMAT } from './idempotency.js';
import { PublicConversationsController, listConversationsQuery, listMessagesQuery } from './public-conversations.controller.js';
import { PublicOpportunitiesController, listOpportunitiesQuery } from './public-opportunities.controller.js';
import { PublicPeopleController, createPersonSchema, listPeopleQuery } from './public-people.controller.js';
import { PublicTagsController } from './public-tags.controller.js';
import { ATTRIBUTION_KEYS } from './public-opportunity.js';

/** Controladores cuyas rutas documenta el contrato. Una prueba comprueba que coincide con las rutas reales. */
export const PUBLIC_V1_CONTROLLERS = [PublicPeopleController, PublicTagsController, PublicOpportunitiesController, PublicConversationsController];

export const PUBLIC_API_VERSION = '1.0.0';

type Json = Record<string, unknown>;

const ref = (group: string, name: string) => ({ $ref: `#/components/${group}/${name}` });
const nullable = (type: string, extra: Json = {}) => ({ type: [type, 'null'], ...extra });
const values = (enumObject: Record<string, string>, except: string[] = []) => Object.values(enumObject).filter((v) => !except.includes(v));

/** JSON Schema de un esquema de zod: lo mismo que valida las peticiones, sin copiarlo a mano. */
function jsonSchemaOf(schema: z.ZodType): { properties: Record<string, Json>; required?: string[] } & Json {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Json;
  return rest as never;
}

const QUERY_DESCRIPTIONS: Record<string, string> = {
  take: 'Cuántos resultados por página, de 1 a 100 (50 por defecto).',
  cursor: 'Cursor de la página siguiente: el valor `nextCursor` de la respuesta anterior.',
  search: 'Texto a buscar en el nombre o en los identificadores (teléfono, correo…).',
  kind: 'Solo las oportunidades cuya etapa es de este tipo.',
  status: 'Solo las conversaciones en este estado.',
  personId: 'Solo las de esta persona.',
};

/** Parámetros de consulta sacados del esquema de zod que valida la petición. */
function queryParameters(schema: z.ZodType) {
  const json = jsonSchemaOf(schema);
  return Object.entries(json.properties).map(([name, property]) => ({
    name,
    in: 'query',
    required: json.required?.includes(name) ?? false,
    description: QUERY_DESCRIPTIONS[name],
    schema: property,
  }));
}

const idParameter = (what: string) => ({ name: 'id', in: 'path', required: true, description: `Identificador de ${what}.`, schema: { type: 'string' } });
const idempotencyParameter = ref('parameters', 'IdempotencyKey');

const rateLimitHeaders = {
  'X-RateLimit-Limit': ref('headers', 'RateLimitLimit'),
  'X-RateLimit-Remaining': ref('headers', 'RateLimitRemaining'),
  'X-RateLimit-Reset': ref('headers', 'RateLimitReset'),
};

const ok = (description: string, schema: Json, headers: Json = {}) => ({
  description,
  headers: { ...rateLimitHeaders, ...headers },
  content: { 'application/json': { schema } },
});

const errors = (extra: Record<string, Json>) => ({
  '401': ref('responses', 'Unauthorized'),
  '403': ref('responses', 'Forbidden'),
  ...extra,
  '429': ref('responses', 'TooManyRequests'),
});

const DESCRIPTION = `API pública de **Redzy** para conectar un sistema externo (ERP, tablero, formulario) con una cuenta.

## Autenticación
Cada petición lleva una **llave de API** de la cuenta: \`Authorization: Bearer rzk_<prefijo>_<secreto>\`. La llave se crea desde la plataforma (solo propietario o administrador), se muestra **una sola vez** y se puede revocar en cualquier momento. Una llave solo ve los datos de **su** cuenta.

## Permisos
Cada llave lleva los permisos que se le dieron al crearla (\`people:read\`, \`people:write\`, \`tags:read\`, \`opportunities:read\`, \`conversations:read\`). Cada ruta indica el permiso que exige en \`x-required-scope\`; sin él responde 403. Escribir no da permiso de leer.

## Paginación
Las listas usan **cursor**: la respuesta trae \`nextCursor\`; pásalo como \`cursor\` para pedir la página siguiente. Cuando es \`null\`, no hay más.

## Escrituras e idempotencia
Toda escritura exige la cabecera **\`Idempotency-Key\`** (una cadena única por operación). Repetir la misma petición con la misma llave devuelve la misma respuesta, con \`Idempotent-Replayed: true\`, sin volver a ejecutar nada. Usarla con otro cuerpo responde 422. La llave se recuerda 24 horas.

## Límites de uso
Cada llave tiene un tope de peticiones por minuto. Cada respuesta trae \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\` y \`X-RateLimit-Reset\`; al pasarlo responde 429 con \`Retry-After\` (segundos).`;

function buildSchemas() {
  const dateTime = { type: 'string', format: 'date-time' };
  return {
    Person: {
      type: 'object',
      description: 'Una persona de la cuenta.',
      properties: {
        id: { type: 'string' },
        name: nullable('string'),
        city: nullable('string'),
        language: nullable('string'),
        customFields: { type: 'object', additionalProperties: true, description: 'Campos personalizados de la ficha.' },
        identifiers: {
          type: 'array',
          description: 'Identificadores vigentes (teléfono, correo…). No incluye los retirados.',
          items: {
            type: 'object',
            properties: { type: { type: 'string', enum: values(IdentifierType) }, value: { type: 'string' } },
            required: ['type', 'value'],
          },
        },
        tags: { type: 'array', items: { type: 'string' }, description: 'Nombres de las etiquetas.' },
        createdAt: dateTime,
        updatedAt: dateTime,
      },
      required: ['id', 'name', 'city', 'language', 'customFields', 'identifiers', 'tags', 'createdAt', 'updatedAt'],
    },
    Tag: {
      type: 'object',
      properties: { id: { type: 'string' }, name: { type: 'string' }, color: { type: 'string' }, category: nullable('string') },
      required: ['id', 'name', 'color', 'category'],
    },
    Attribution: {
      type: 'object',
      description: 'Origen de la oportunidad. Solo salen estas claves, y solo con valor de texto o número.',
      properties: Object.fromEntries(ATTRIBUTION_KEYS.map((key) => [key, { type: ['string', 'number'] }])),
    },
    Opportunity: {
      type: 'object',
      description: 'Una oportunidad de venta.',
      properties: {
        id: { type: 'string' },
        personId: { type: 'string' },
        conversationId: nullable('string'),
        pipelineId: { type: 'string' },
        ownerId: nullable('string', { description: 'Identificador del usuario que la lleva. Es opaco para quien integra.' }),
        title: { type: 'string' },
        value: { type: 'number', description: 'Valor esperado, en la moneda `currency`.' },
        currency: { type: 'string', example: 'COP' },
        stage: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            kind: { type: 'string', enum: values(StageKind), description: 'OPEN: abierta, WON: ganada, LOST: perdida.' },
          },
          required: ['id', 'name', 'kind'],
        },
        stageEnteredAt: dateTime,
        closedAt: nullable('string', { format: 'date-time' }),
        lostReason: nullable('string'),
        attribution: { oneOf: [ref('schemas', 'Attribution'), { type: 'null' }] },
        createdAt: dateTime,
        updatedAt: dateTime,
      },
      required: ['id', 'personId', 'conversationId', 'pipelineId', 'ownerId', 'title', 'value', 'currency', 'stage', 'stageEnteredAt', 'closedAt', 'lostReason', 'attribution', 'createdAt', 'updatedAt'],
    },
    Conversation: {
      type: 'object',
      description: 'Una conversación con una persona por un canal. Sus mensajes se leen aparte.',
      properties: {
        id: { type: 'string' },
        personId: { type: 'string' },
        assigneeId: nullable('string', { description: 'Identificador del usuario asignado. Es opaco para quien integra.' }),
        channelType: { type: 'string', enum: values(ChannelType) },
        status: { type: 'string', enum: values(ConversationStatus), description: 'BOT: atendida por el agente de IA, OPEN: abierta, RESOLVED: resuelta.' },
        lastMessageAt: dateTime,
        lastInboundAt: nullable('string', { format: 'date-time' }),
        createdAt: dateTime,
      },
      required: ['id', 'personId', 'assigneeId', 'channelType', 'status', 'lastMessageAt', 'lastInboundAt', 'createdAt'],
    },
    Message: {
      type: 'object',
      description: 'Un mensaje de una conversación. Solo el texto: no incluye archivos, ubicación ni las notas internas del equipo, que nunca salen.',
      properties: {
        id: { type: 'string' },
        direction: { type: 'string', enum: values(MessageDirection), description: 'INBOUND: del cliente, OUTBOUND: de la cuenta.' },
        senderType: { type: 'string', enum: values(SenderType) },
        senderUserId: nullable('string', { description: 'Identificador del usuario que lo escribió, si fue una persona del equipo.' }),
        type: { type: 'string', enum: values(MessageType, ['NOTE']) },
        body: nullable('string', { description: 'El texto. Es `null` en mensajes sin texto (archivo, ubicación).' }),
        status: { type: 'string', enum: values(MessageStatus) },
        createdAt: dateTime,
      },
      required: ['id', 'direction', 'senderType', 'senderUserId', 'type', 'body', 'status', 'createdAt'],
    },
    CreatePerson: {
      description: 'Datos para crear una persona. Hace falta al menos un teléfono o un correo.',
      ...jsonSchemaOf(createPersonSchema),
      anyOf: [{ required: ['phone'] }, { required: ['email'] }],
    },
    PersonPage: page('Person'),
    OpportunityPage: page('Opportunity'),
    ConversationPage: page('Conversation'),
    MessagePage: page('Message'),
    TagList: { type: 'object', properties: { data: { type: 'array', items: ref('schemas', 'Tag') } }, required: ['data'] },
    Error: {
      type: 'object',
      properties: {
        statusCode: { type: 'integer' },
        message: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        error: { type: 'string' },
      },
      required: ['statusCode', 'message'],
    },
  };
}

function page(item: string) {
  return {
    type: 'object',
    properties: { data: { type: 'array', items: ref('schemas', item) }, nextCursor: nullable('string', { description: 'Cursor de la página siguiente, o `null` si no hay más.' }) },
    required: ['data', 'nextCursor'],
  };
}

function errorResponse(description: string, headers: Json = {}) {
  return { description, headers, content: { 'application/json': { schema: ref('schemas', 'Error') } } };
}

function buildOperations() {
  const get = (tag: string, id: string, summary: string, scope: string, extra: Json) => ({
    tags: [tag],
    operationId: id,
    summary,
    description: `Requiere el permiso \`${scope}\`.`,
    'x-required-scope': scope,
    ...extra,
  });
  const withQuery = (schema: z.ZodType) => ({ parameters: queryParameters(schema) });
  const badRequest = { '400': ref('responses', 'BadRequest') };
  const notFound = { '404': ref('responses', 'NotFound') };

  return {
    '/v1/people': {
      get: get('Personas', 'listPeople', 'Listar personas', 'people:read', {
        ...withQuery(listPeopleQuery),
        responses: { '200': ok('Una página de personas.', ref('schemas', 'PersonPage')), ...errors(badRequest) },
      }),
      post: get('Personas', 'createPerson', 'Crear una persona', 'people:write', {
        description:
          'Requiere el permiso `people:write` y la cabecera `Idempotency-Key`. Crea una persona **sin dueño**. Si el teléfono (normalizado) o el correo ya pertenecen a una persona de la cuenta, no duplica: devuelve esa persona con 200.',
        parameters: [idempotencyParameter],
        requestBody: { required: true, content: { 'application/json': { schema: ref('schemas', 'CreatePerson') } } },
        responses: {
          '201': ok('La persona se creó.', ref('schemas', 'Person'), { 'Idempotent-Replayed': ref('headers', 'IdempotentReplayed') }),
          '200': ok('La persona ya existía y no se duplicó.', ref('schemas', 'Person'), { 'Idempotent-Replayed': ref('headers', 'IdempotentReplayed') }),
          ...errors({ ...badRequest, '409': ref('responses', 'Conflict'), '422': ref('responses', 'Unprocessable') }),
        },
      }),
    },
    '/v1/people/{id}': {
      get: get('Personas', 'getPerson', 'Obtener una persona', 'people:read', {
        parameters: [idParameter('la persona')],
        responses: { '200': ok('La persona.', ref('schemas', 'Person')), ...errors(notFound) },
      }),
    },
    '/v1/tags': {
      get: get('Etiquetas', 'listTags', 'Listar las etiquetas de la cuenta', 'tags:read', {
        responses: { '200': ok('Las etiquetas de la cuenta.', ref('schemas', 'TagList')), ...errors({}) },
      }),
    },
    '/v1/opportunities': {
      get: get('Oportunidades', 'listOpportunities', 'Listar oportunidades', 'opportunities:read', {
        description: 'Requiere el permiso `opportunities:read`. De la más recientemente actualizada a la más antigua.',
        ...withQuery(listOpportunitiesQuery),
        responses: { '200': ok('Una página de oportunidades.', ref('schemas', 'OpportunityPage')), ...errors(badRequest) },
      }),
    },
    '/v1/opportunities/{id}': {
      get: get('Oportunidades', 'getOpportunity', 'Obtener una oportunidad', 'opportunities:read', {
        parameters: [idParameter('la oportunidad')],
        responses: { '200': ok('La oportunidad.', ref('schemas', 'Opportunity')), ...errors(notFound) },
      }),
    },
    '/v1/conversations': {
      get: get('Conversaciones', 'listConversations', 'Listar conversaciones', 'conversations:read', {
        description: 'Requiere el permiso `conversations:read`. De la de actividad más reciente a la más antigua.',
        ...withQuery(listConversationsQuery),
        responses: { '200': ok('Una página de conversaciones.', ref('schemas', 'ConversationPage')), ...errors(badRequest) },
      }),
    },
    '/v1/conversations/{id}': {
      get: get('Conversaciones', 'getConversation', 'Obtener una conversación', 'conversations:read', {
        parameters: [idParameter('la conversación')],
        responses: { '200': ok('La conversación.', ref('schemas', 'Conversation')), ...errors(notFound) },
      }),
    },
    '/v1/conversations/{id}/messages': {
      get: get('Conversaciones', 'listConversationMessages', 'Listar los mensajes de una conversación', 'conversations:read', {
        description:
          'Requiere el permiso `conversations:read`. Del más reciente al más antiguo. **Nunca** incluye las notas internas ni las del sistema. Solo el texto.',
        parameters: [idParameter('la conversación'), ...queryParameters(listMessagesQuery)],
        responses: { '200': ok('Una página de mensajes.', ref('schemas', 'MessagePage')), ...errors({ ...badRequest, ...notFound }) },
      }),
    },
  };
}

/** El documento OpenAPI 3.1 de las rutas /v1. Se construye desde el código; ver las pruebas de public-api-docs.spec.ts. */
export function buildPublicApiDocument(): OpenAPIObject {
  const document = {
    openapi: '3.1.0',
    info: { title: 'Redzy — API pública', version: PUBLIC_API_VERSION, description: DESCRIPTION },
    servers: [{ url: '/api', description: 'Esta plataforma' }],
    security: [{ ApiKey: [] }],
    tags: [{ name: 'Personas' }, { name: 'Etiquetas' }, { name: 'Oportunidades' }, { name: 'Conversaciones' }],
    paths: buildOperations(),
    components: {
      securitySchemes: {
        ApiKey: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'rzk_<prefijo>_<secreto>',
          description: 'Llave de API de la cuenta, creada desde la plataforma. `Authorization: Bearer rzk_…`.',
        },
      },
      parameters: {
        IdempotencyKey: {
          name: 'Idempotency-Key',
          in: 'header',
          required: true,
          description: 'Cadena única por operación (de 8 a 64 caracteres). Repetir la petición con la misma llave devuelve la misma respuesta sin ejecutar nada.',
          schema: { type: 'string', minLength: 8, maxLength: 64, pattern: IDEMPOTENCY_KEY_FORMAT.source },
        },
      },
      headers: {
        RateLimitLimit: { description: 'Tope de peticiones por minuto de la llave.', schema: { type: 'integer' } },
        RateLimitRemaining: { description: 'Peticiones que le quedan a la llave en la ventana actual.', schema: { type: 'integer' } },
        RateLimitReset: { description: 'Segundos hasta que se libera el cupo más antiguo.', schema: { type: 'integer' } },
        RetryAfter: { description: 'Segundos que hay que esperar antes de reintentar.', schema: { type: 'integer' } },
        IdempotentReplayed: { description: '`true` si es la respuesta guardada de una petición anterior con la misma `Idempotency-Key`.', schema: { type: 'string', enum: ['true'] } },
      },
      responses: {
        BadRequest: errorResponse('Parámetros o cuerpo inválidos.'),
        Unauthorized: errorResponse('Falta la llave de API, o es inválida, está revocada o venció.'),
        Forbidden: errorResponse('La llave no tiene el permiso que exige la ruta, o la cuenta está suspendida.'),
        NotFound: errorResponse('No existe en la cuenta de la llave.'),
        Conflict: errorResponse('Hay otra petición con la misma `Idempotency-Key` en curso. Reintenta en un momento.', { 'Retry-After': ref('headers', 'RetryAfter') }),
        Unprocessable: errorResponse('Esa `Idempotency-Key` ya se usó con una petición distinta. Usa una llave nueva para una operación nueva.'),
        TooManyRequests: errorResponse('Superaste el límite de peticiones por minuto de la llave.', {
          'Retry-After': ref('headers', 'RetryAfter'),
          'X-RateLimit-Limit': ref('headers', 'RateLimitLimit'),
          'X-RateLimit-Remaining': ref('headers', 'RateLimitRemaining'),
          'X-RateLimit-Reset': ref('headers', 'RateLimitReset'),
        }),
      },
      schemas: buildSchemas(),
    },
  };
  return document as unknown as OpenAPIObject;
}

/**
 * Publica la documentación de /v1: la página interactiva en /api/v1/docs y el JSON en /api/v1/openapi.json.
 * Es contenido público (sin sesión ni llave) y no incluye datos de ninguna cuenta ni rutas internas.
 * Con `enabled` en falso no se registra nada.
 */
export function mountPublicApiDocs(app: INestApplication, enabled: boolean) {
  if (!enabled) return;
  SwaggerModule.setup('api/v1/docs', app, buildPublicApiDocument(), {
    jsonDocumentUrl: 'api/v1/openapi.json',
    raw: ['json'],
    customSiteTitle: 'Redzy · API pública',
  });
}
