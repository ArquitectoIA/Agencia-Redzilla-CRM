/**
 * Definir y crear una difusión, sin borradores (plan difusiones T07 y T09b: M3, M5, M6, M10, M11; R1, R3, R34, R37, R40)
 * contra la base real.
 * Crea dos cuentas propias con sufijo único, con sus usuarios, canal, plantillas, etiqueta, etapa, archivo y carga, y al
 * terminar borra solo esas cuentas y esos usuarios, por id.
 * Requiere el Postgres de docker-compose migrado.
 */
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { env } from '../src/config/env.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { BroadcastEngineService } from '../src/modules/broadcasts/engine.service.js';
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';
import { BroadcastsService } from '../src/modules/broadcasts/broadcasts.service.js';

type Who = 'owner' | 'manager' | 'adv1' | 'adv2' | 'noperm' | 'observer';
interface Fx {
  accountId: string;
  users: Record<Who, { id: string; token: string }>;
  channelId: string;
  otherChannelId: string;
  tagId: string;
  stageId: string;
  ownerUserId: string;
  fileId: string;
  importId: string;
  unconfirmedImportId: string;
}

describe('Crear una difusión sin borradores (T07 y T09b, e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let A: Fx;
  let B: Fx;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  const server = () => app.getHttpServer();
  const as = (fx: Fx, who: Who, accountId = fx.accountId) => ({ authorization: `Bearer ${fx.users[who].token}`, 'x-account-id': accountId });

  const draft = (fx: Fx, over: Record<string, unknown> = {}) => ({
    name: 'Promo de prueba',
    channelId: fx.channelId,
    template: { name: 'saludo', language: 'es' },
    variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } },
    audience: { filters: { tagIds: [fx.tagId] } },
    ...over,
  });
  let keys = 0;
  const inFuture = (ms = 3_600_000) => new Date(Date.now() + ms).toISOString();
  /** Crear programada (sin motor ni filas) con casilla y una llave nueva; `over` pisa cualquier campo del cuerpo. */
  const create = (fx: Fx, who: Who, body: unknown) =>
    request(server()).post('/api/broadcasts').set(as(fx, who)).send({ consent: true, requestKey: `crear-${suffix}-${++keys}`, at: inFuture(), ...(body as object) });
  const preview = (fx: Fx, who: Who, body: unknown) => request(server()).post('/api/broadcasts/preview').set(as(fx, who)).send(body as object);
  const countOf = (fx: Fx) => prisma.broadcast.count({ where: { accountId: fx.accountId } });
  const get = (fx: Fx, who: Who, id: string) => request(server()).get(`/api/broadcasts/${id}`).set(as(fx, who));

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Borrador ${label}`, slug: `borrador-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const roles: [Who, 'OWNER' | 'MANAGER' | 'ADVISOR' | 'VIEWER', boolean][] = [
      ['owner', 'OWNER', false],
      ['manager', 'MANAGER', true],
      ['adv1', 'ADVISOR', true],
      ['adv2', 'ADVISOR', true],
      ['noperm', 'ADVISOR', false],
      ['observer', 'VIEWER', true],
    ];
    const users = {} as Fx['users'];
    for (const [who, role, canSendBroadcasts] of roles) {
      const email = `borrador-${who}-${label}-${suffix}@redzilla.test`;
      const user = await prisma.user.create({ data: { email, name: `Usuario ${who}`, passwordHash: template.passwordHash } });
      userIds.push(user.id);
      await prisma.membership.create({ data: { accountId, userId: user.id, role, canSendBroadcasts } });
      // Se firma el token directo: el inicio de sesión tiene límite de ritmo y aquí hay doce usuarios.
      users[who] = { id: user.id, token: await app.get(JwtService).signAsync({ sub: user.id }, { secret: env().JWT_ACCESS_SECRET, expiresIn: 600 }) };
    }
    const channel = (name: string) => prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name, externalId: `bor-${name}-${label}-${suffix}`, settings: { simulated: true } } });
    const channelId = (await channel('uno')).id;
    const otherChannelId = (await channel('dos')).id;
    const tpl = (name: string, over: Record<string, unknown>) =>
      prisma.messageTemplate.create({ data: { accountId, name, language: 'es', body: 'Hola {{1}}', components: [{ type: 'BODY', text: 'Hola {{1}}' }], ...over } as never });
    await tpl('saludo', {});
    await tpl('pendiente', { status: 'PENDING' });
    await tpl('autenticacion', { category: 'AUTHENTICATION' });
    await tpl('con_imagen', { components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hola {{1}}' }] });
    await tpl('sin_huecos', { body: 'Hola a todos', components: [{ type: 'BODY', text: 'Hola a todos' }] });
    await tpl('nombrada', {
      parameterFormat: 'NAMED',
      body: 'Hola {{nombre}}, saldo {{saldo}}',
      components: [{ type: 'HEADER', format: 'TEXT', text: 'Hola {{titulo}}' }, { type: 'BODY', text: 'Hola {{nombre}}, saldo {{saldo}}' }],
    });
    const tag = await prisma.tag.create({ data: { accountId, name: 'vip' } });
    const pl = await prisma.pipeline.create({ data: { accountId, name: 'Ventas', isDefault: true } });
    const stage = await prisma.stage.create({ data: { accountId, pipelineId: pl.id, name: 'Nuevo', position: 0 } });
    const file = await prisma.messageAttachment.create({ data: { accountId, kind: 'IMAGE', mimeType: 'image/png', fileName: 'a.png', storageRef: `ref-${label}-${suffix}`, status: 'READY' } });
    // Tres contactos con la etiqueta: uno de adv1, uno sin responsable y uno de baja.
    let n = 0;
    const person = async (data: { ownerId?: string; optedOutAt?: Date }) => {
      const p = await prisma.person.create({ data: { accountId, name: 'Ana Pérez', ...data } });
      await prisma.personIdentifier.create({ data: { accountId, personId: p.id, type: 'PHONE', value: `57${suffix.slice(-6)}${label === 'a' ? 1 : 2}${String(++n).padStart(6, '0')}` } });
      await prisma.personTag.create({ data: { accountId, personId: p.id, tagId: tag.id } });
    };
    await person({ ownerId: users.adv1.id });
    await person({});
    await person({ optedOutAt: new Date() });
    const imp = async (confirmedAt: Date | null) => {
      const created = await prisma.contactImport.create({ data: { accountId, fileName: 'a.csv', uploadedById: users.adv1.id, columns: ['telefono', 'saldo'], confirmedAt } });
      // Una carga sin filas está vencida (R24) y no se puede usar: cada una trae la suya.
      await prisma.contactImportRow.create({ data: { accountId, importId: created.id, rowNumber: 1, data: ['573001112233', '10'] } });
      return created;
    };
    return {
      accountId,
      users,
      channelId,
      otherChannelId,
      tagId: tag.id,
      stageId: stage.id,
      ownerUserId: users.adv1.id,
      fileId: file.id,
      importId: (await imp(new Date())).id,
      unconfirmedImportId: (await imp(null)).id,
    };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Este archivo prueba la definición y la creación, no el envío: sin motor, nada sale (el motor tiene su prueba).
      .overrideProvider(BroadcastEngineService)
      .useValue({ enqueue: async () => undefined })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    A = await makeAccount('a');
    B = await makeAccount('b');
  }, 60_000);

  afterAll(async () => {
    // Solo lo creado aquí, por id: las dos cuentas (con todo lo suyo), sus registros de auditoría y sus usuarios.
    await prisma.auditLog.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.messageAttachment.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.messageTemplate.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('M5: crea una difusión con una plantilla aprobada y enviable, y queda auditada sin datos personales', async () => {
    const res = await create(A, 'owner', draft(A)).expect(201);
    expect(res.body).toMatchObject({ status: 'SCHEDULED', name: 'Promo de prueba', counters: { recipients: 0, pending: 0 }, definition: { channelId: A.channelId, template: { name: 'saludo', language: 'es' } } });
    const stored = await prisma.broadcast.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored).toMatchObject({ accountId: A.accountId, createdById: A.users.owner.id, templateName: 'saludo', status: 'SCHEDULED', consentById: A.users.owner.id });
    const log = await prisma.auditLog.findFirst({ where: { accountId: A.accountId, entity: 'Broadcast', entityId: res.body.id, action: 'broadcast.created' } });
    expect(log).toMatchObject({ actorId: A.users.owner.id });
    expect(JSON.stringify(log?.diff ?? {})).not.toMatch(/Promo de prueba|Ana|57\d{8,}/);
    const read = await get(A, 'owner', res.body.id).expect(200);
    expect(read.body.definition).toMatchObject({ audience: { filters: { tagIds: [A.tagId] } }, variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } } });
  });

  it('R37: la vista previa dice cuántos reciben y por qué quedan fuera, con el alcance de quien pregunta, y no escribe NADA', async () => {
    const before = await countOf(A);
    const rowsBefore = await prisma.broadcastRecipient.count({ where: { accountId: A.accountId } });
    const auditBefore = await prisma.auditLog.count({ where: { accountId: A.accountId } });
    const asOwner = await preview(A, 'owner', draft(A)).expect(200);
    expect(asOwner.body).toEqual({ missing: [], recipients: 2, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 1, BLOCKED: 0 }, cap: 5000, over: 0 });
    // Un asesor solo cuenta sus contactos, también los excluidos.
    const asAdvisor = await preview(A, 'adv1', draft(A)).expect(200);
    expect(asAdvisor.body).toEqual({ missing: [], recipients: 1, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 }, cap: 5000, over: 0 });
    // También con faltantes y con una definición rechazada.
    expect((await preview(A, 'owner', draft(A, { variables: {} }))).body.missing).toEqual(['VARIABLES']);
    await preview(A, 'owner', draft(A, { channelId: B.channelId })).expect(404);
    await preview(A, 'owner', draft(A, { audience: {} })).expect(400);
    expect(await countOf(A)).toBe(before);
    expect(await prisma.broadcastRecipient.count({ where: { accountId: A.accountId } })).toBe(rowsBefore);
    expect(await prisma.auditLog.count({ where: { accountId: A.accountId } })).toBe(auditBefore);
  });

  it('R37: PUT, readiness, summary, start y schedule ya no existen (404), con difusión real o sin ella', async () => {
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    const as_ = as(A, 'owner');
    await request(server()).put(`/api/broadcasts/${id}`).set(as_).send(draft(A)).expect(404);
    await request(server()).get(`/api/broadcasts/${id}/readiness`).set(as_).expect(404);
    await request(server()).get(`/api/broadcasts/${id}/summary`).set(as_).expect(404);
    await request(server()).post(`/api/broadcasts/${id}/start`).set(as_).send({ consent: true }).expect(404);
    await request(server()).post(`/api/broadcasts/${id}/schedule`).set(as_).send({ consent: true, at: inFuture() }).expect(404);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SCHEDULED', name: 'Promo de prueba' });
  });

  it('M5: una plantilla sin aprobar o que no se puede enviar es TEMPLATE (vista previa) y se rechaza al crear; una inexistente no existe', async () => {
    const before = await countOf(A);
    for (const name of ['pendiente', 'autenticacion']) {
      const body = draft(A, { template: { name, language: 'es' } });
      expect((await preview(A, 'owner', body).expect(200)).body.missing).toEqual(['TEMPLATE']);
      expect((await create(A, 'owner', body).expect(422)).body).toMatchObject({ code: 'NOT_READY', missing: ['TEMPLATE'] });
    }
    for (const template of [{ name: 'no_existe', language: 'es' }, { name: 'saludo', language: 'en' }]) {
      await preview(A, 'owner', draft(A, { template })).expect(404);
      await create(A, 'owner', draft(A, { template })).expect(404);
    }
    expect(await countOf(A)).toBe(before);
  });

  it('M6: un hueco sin origen y una plantilla sin su archivo salen en `missing`; con todo, la difusión no guarda nada de Meta (R34)', async () => {
    const missing = async (over: Record<string, unknown>) => (await preview(A, 'owner', draft(A, over)).expect(200)).body.missing;
    expect(await missing({ variables: {} })).toEqual(['VARIABLES']);
    expect(await missing({ variables: { 'body.1': { kind: 'TEXT', text: 'Hola' } } })).toEqual([]);
    expect(await missing({ template: { name: 'con_imagen', language: 'es' } })).toEqual(['MEDIA']);
    expect(await missing({ template: { name: 'con_imagen', language: 'es' }, mediaFileId: A.fileId })).toEqual([]);
    // Plantilla con dos huecos y cabecera: falta lo que no se cubrió.
    expect(await missing({ template: { name: 'nombrada', language: 'es' }, variables: { 'body.nombre': { kind: 'TEXT', text: 'x' } } })).toEqual(['VARIABLES']);
    // Plantilla sin huecos: no necesita variables.
    expect(await missing({ template: { name: 'sin_huecos', language: 'es' }, variables: {} })).toEqual([]);

    const noFile = await create(A, 'owner', draft(A, { template: { name: 'con_imagen', language: 'es' } })).expect(422);
    expect(noFile.body).toMatchObject({ code: 'NOT_READY', missing: ['MEDIA'] });
    const withFile = await create(A, 'owner', draft(A, { template: { name: 'con_imagen', language: 'es' }, mediaFileId: A.fileId })).expect(201);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: withFile.body.id } })).media).toEqual({ fileId: A.fileId });
    expect(withFile.body.definition.mediaFileId).toBe(A.fileId);
  });

  it('M6: una carga sin confirmar es AUDIENCE, y no deja crear', async () => {
    const body = draft(A, { audience: { importId: A.unconfirmedImportId } });
    expect((await preview(A, 'owner', body).expect(200)).body.missing).toEqual(['AUDIENCE']);
    expect((await create(A, 'owner', body).expect(422)).body).toMatchObject({ code: 'NOT_READY', missing: ['AUDIENCE'] });
  });

  it('M11: `COLUMN` sin archivo se rechaza, y con un archivo se exige que la columna exista', async () => {
    const col = (column: string) => ({ 'body.1': { kind: 'COLUMN', column, fallback: 'cliente' } });
    for (const call of [preview, create]) {
      await call(A, 'owner', draft(A, { variables: col('saldo') })).expect(422);
      await call(A, 'owner', draft(A, { variables: col('no_existe'), audience: { importId: A.importId } })).expect(422);
    }
    // Una carga confirmada sin personas ligadas aún da audiencia vacía: no se crea, pero la vista previa sí responde.
    expect((await preview(A, 'owner', draft(A, { variables: col('saldo'), audience: { importId: A.importId } })).expect(200)).body).toMatchObject({ missing: [], recipients: 0 });
    expect((await create(A, 'owner', draft(A, { variables: col('saldo'), audience: { importId: A.importId } })).expect(422)).body.code).toBe('AUDIENCE_EMPTY');
  });

  it('un hueco que la plantilla no tiene, o un archivo en una plantilla sin archivo, se rechaza', async () => {
    for (const call of [preview, create]) {
      await call(A, 'owner', draft(A, { variables: { 'body.9': { kind: 'TEXT', text: 'x' } } })).expect(422);
      await call(A, 'owner', draft(A, { mediaFileId: A.fileId })).expect(422);
    }
  });

  it('M3 / R3: un canal, archivo, etiqueta, etapa, responsable, canal de filtro o carga de otra cuenta responde «no existe», uno por uno', async () => {
    const foreign: [string, Record<string, unknown>][] = [
      ['channelId', { channelId: B.channelId }],
      ['archivo', { template: { name: 'con_imagen', language: 'es' }, mediaFileId: B.fileId }],
      ['etiqueta', { audience: { filters: { tagIds: [B.tagId] } } }],
      ['etiqueta mezclada con una propia', { audience: { filters: { tagIds: [A.tagId, B.tagId] } } }],
      ['etapa', { audience: { filters: { stageIds: [B.stageId] } } }],
      ['responsable', { audience: { filters: { ownerIds: [B.ownerUserId] } } }],
      ['canal del filtro', { audience: { filters: { channelIds: [B.channelId] } } }],
      ['carga', { audience: { importId: B.importId } }],
      ['etiqueta que no existe en ninguna cuenta', { audience: { filters: { tagIds: ['no-existe'] } } }],
    ];
    const before = await countOf(A);
    for (const [label, over] of foreign) {
      expect((await create(A, 'owner', draft(A, over))).status, label).toBe(404);
      expect((await preview(A, 'owner', draft(A, over))).status, `vista previa ${label}`).toBe(404);
    }
    expect(await countOf(A)).toBe(before);
    expect(await prisma.broadcast.count({ where: { accountId: B.accountId } })).toBe(0);
  });

  it('A y B: «todos los contactos» es explícito y las listas tienen tope', async () => {
    const bad: [string, unknown][] = [
      ['audiencia vacía', {}],
      ['filtros vacíos', { filters: {} }],
      ['lista vacía', { filters: { tagIds: [] } }],
      ['lastMessage vacío', { filters: { lastMessage: {} } }],
      ['importId vacío', { importId: '' }],
      ['importId vacío con filtros vacíos', { filters: {}, importId: '' }],
      ['all con filtros', { all: true, filters: { tagIds: ['x'] } }],
      ['all con archivo', { all: true, importId: A.importId }],
      ['all falso solo', { all: false }],
      ['201 etiquetas', { filters: { tagIds: Array.from({ length: 201 }, (_, i) => `t${i}`) } }],
      ['201 etapas', { filters: { stageIds: Array.from({ length: 201 }, (_, i) => `t${i}`) } }],
      ['201 responsables', { filters: { ownerIds: Array.from({ length: 201 }, (_, i) => `t${i}`) } }],
      ['201 canales', { filters: { channelIds: Array.from({ length: 201 }, (_, i) => `t${i}`) } }],
    ];
    for (const [label, audience] of bad) {
      expect((await create(A, 'owner', draft(A, { audience }))).status, label).toBe(400);
      expect((await preview(A, 'owner', draft(A, { audience }))).status, `vista previa ${label}`).toBe(400);
    }
    expect((await preview(A, 'owner', draft(A, { audience: { all: true } })).expect(200)).body.missing).toEqual([]);
    await create(A, 'owner', draft(A, { audience: { all: true } })).expect(201);
    // Un archivo junto con filtros con criterio vale (se suman).
    await create(A, 'owner', draft(A, { audience: { filters: { tagIds: [A.tagId] }, importId: A.importId } })).expect(201);
  });

  it('validación del cuerpo: nombre, llave, hora, origen de cada hueco y fechas', async () => {
    await create(A, 'owner', draft(A, { name: '   ' })).expect(400);
    await create(A, 'owner', draft(A, { requestKey: '' })).expect(400);
    const noKey = { ...draft(A), consent: true, at: inFuture() };
    await request(server()).post('/api/broadcasts').set(as(A, 'owner')).send(noKey).expect(400);
    await create(A, 'owner', draft(A, { at: 'mañana' })).expect(400);
    await create(A, 'owner', draft(A, { at: '2030-01-01T10:00:00' })).expect(400);
    await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'FIELD', field: 'phone', fallback: 'x' } } })).expect(400);
    await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'FIELD', field: 'name', fallback: '' } } })).expect(400);
    await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'TEXT', text: '' } } })).expect(400);
    await create(A, 'owner', draft(A, { audience: { filters: { lastMessage: { before: 'ayer' } } } })).expect(400);
    // Una fecha válida con zona pasa la validación (sin chats con ese criterio la audiencia queda vacía).
    expect((await create(A, 'owner', draft(A, { audience: { filters: { lastMessage: { after: '2026-01-01T00:00:00Z' } } } })).expect(422)).body.code).toBe('AUDIENCE_EMPTY');
  });

  it('el estado, la casilla y los contadores no se aceptan por la ruta: nace SCHEDULED con quien la crea', async () => {
    const res = await create(A, 'owner', { ...draft(A), status: 'FINISHED', consentById: A.users.adv1.id, createdById: A.users.adv1.id, recipientsCount: 9, sentCount: 9 }).expect(201);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id: res.body.id } })).toMatchObject({ status: 'SCHEDULED', consentById: A.users.owner.id, createdById: A.users.owner.id, recipientsCount: 0, sentCount: 0 });
  });

  it('M3: otra cuenta no la encuentra, ni con su propia sesión ni usando la cuenta ajena', async () => {
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    await get(B, 'owner', id).expect(404);
    await request(server()).post(`/api/broadcasts/${id}/cancel`).set(as(B, 'owner')).expect(404);
    await request(server()).get(`/api/broadcasts/${id}`).set({ authorization: `Bearer ${B.users.owner.token}`, 'x-account-id': A.accountId }).expect(403);
    expect((await request(server()).get('/api/broadcasts').set(as(B, 'owner')).expect(200)).body.broadcasts.map((b: { id: string }) => b.id)).not.toContain(id);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status).toBe('SCHEDULED');
  });

  it('sin permiso de difusiones (y el observador) todo responde 403, y sin sesión 401', async () => {
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    const before = await countOf(A);
    for (const who of ['noperm', 'observer'] as const) {
      await create(A, who, draft(A)).expect(403);
      await preview(A, who, draft(A)).expect(403);
      await get(A, who, id).expect(403);
      await request(server()).get('/api/broadcasts').set(as(A, who)).expect(403);
      await request(server()).post(`/api/broadcasts/${id}/cancel`).set(as(A, who)).expect(403);
    }
    expect(await countOf(A)).toBe(before);
    await request(server()).post('/api/broadcasts').set('x-account-id', A.accountId).send(draft(A)).expect(401);
    await request(server()).post('/api/broadcasts/preview').set('x-account-id', A.accountId).send(draft(A)).expect(401);
  });

  it('R1: un asesor no ve ni cancela la difusión de otro asesor; un gerente y el propietario sí', async () => {
    const mine = (await create(A, 'adv1', draft(A, { name: 'De asesor uno' })).expect(201)).body.id;
    await get(A, 'adv2', mine).expect(404);
    await request(server()).post(`/api/broadcasts/${mine}/cancel`).set(as(A, 'adv2')).expect(404);
    const listOf = async (who: Who) => (await request(server()).get('/api/broadcasts').set(as(A, who)).expect(200)).body.broadcasts.map((b: { id: string }) => b.id);
    expect(await listOf('adv1')).toContain(mine);
    expect(await listOf('adv2')).not.toContain(mine);
    expect(await listOf('manager')).toContain(mine);
    await get(A, 'adv1', mine).expect(200);
    await get(A, 'manager', mine).expect(200);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: mine } })).status).toBe('SCHEDULED');
  });

  it('un asesor no usa como audiencia la carga de otro asesor (R1, R3)', async () => {
    // La carga de A la subió adv1: adv2 no la alcanza.
    await create(A, 'adv2', draft(A, { audience: { importId: A.importId } })).expect(404);
    await preview(A, 'adv2', draft(A, { audience: { importId: A.importId } })).expect(404);
  });

  it('R39: la audiencia de un asesor son sus contactos aunque pida otro responsable', async () => {
    const res = await create(A, 'adv1', draft(A)).expect(201);
    expect(res.body.excluded).toEqual({ NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 });
    const other = await create(A, 'adv2', draft(A));
    // adv2 no tiene contactos con esa etiqueta: audiencia vacía, no se crea.
    expect(other.status).toBe(422);
    expect(other.body.code).toBe('AUDIENCE_EMPTY');
  });

  it('R42: los excluidos por motivo quedan guardados en la difusión', async () => {
    const res = await create(A, 'owner', draft(A)).expect(201);
    expect(res.body.excluded).toEqual({ NO_IDENTIFIER: 0, OPTED_OUT: 1, BLOCKED: 0 });
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: res.body.id } })).excluded).toEqual({ NO_IDENTIFIER: 0, OPTED_OUT: 1, BLOCKED: 0 });
    expect((await get(A, 'owner', res.body.id).expect(200)).body.excluded).toEqual({ NO_IDENTIFIER: 0, OPTED_OUT: 1, BLOCKED: 0 });
  });

  it('R40: la misma llave con el mismo cuerpo devuelve la misma difusión; con otro cuerpo (canal, definición u hora) responde 409 REQUEST_KEY_REUSED y no crea nada', async () => {
    const requestKey = `reuso-${suffix}`;
    const at = inFuture();
    const first = await create(A, 'owner', draft(A, { requestKey, at })).expect(201);
    const before = await countOf(A);
    const again = await create(A, 'owner', draft(A, { requestKey, at })).expect(201);
    expect(again.body.id).toBe(first.body.id);
    for (const other of [{ channelId: A.otherChannelId }, { name: 'Otro nombre' }, { audience: { all: true } }, { variables: {} }, { at: inFuture(7_200_000) }]) {
      const res = await create(A, 'owner', draft(A, { requestKey, at, ...other }));
      expect(res.status, JSON.stringify(other)).toBe(409);
      expect(res.body.code).toBe('REQUEST_KEY_REUSED');
    }
    expect(await countOf(A)).toBe(before);
  });

  it('R40: repetir una llave de una difusión que sigue SENDING vuelve a encolarla (el trabajo es único), sin crear otra', async () => {
    const enqueue = vi.spyOn(app.get(BroadcastEngineService), 'enqueue').mockResolvedValue(undefined);
    try {
      const requestKey = `reencola-${suffix}`;
      const body = draft(A, { requestKey, at: undefined });
      const first = await request(server()).post('/api/broadcasts').set(as(A, 'owner')).send({ consent: true, ...body }).expect(201);
      expect(first.body.status).toBe('SENDING');
      expect(enqueue).toHaveBeenCalledTimes(1);
      const before = await countOf(A);
      const again = await request(server()).post('/api/broadcasts').set(as(A, 'owner')).send({ consent: true, ...body }).expect(201);
      expect(again.body.id).toBe(first.body.id);
      expect(enqueue).toHaveBeenCalledTimes(2);
      expect(enqueue).toHaveBeenLastCalledWith(first.body.id, A.accountId);
      expect(await countOf(A)).toBe(before);
    } finally {
      enqueue.mockRestore();
    }
  });

  it('una hora a más de un año se rechaza (422 SCHEDULE_TOO_FAR) y no crea nada; un año menos un rato sí', async () => {
    const before = await countOf(A);
    const year = new Date();
    year.setFullYear(year.getFullYear() + 1);
    const far = await create(A, 'owner', draft(A, { at: new Date(year.getTime() + 3_600_000).toISOString() }));
    expect(far.status).toBe(422);
    expect(far.body.code).toBe('SCHEDULE_TOO_FAR');
    expect(await countOf(A)).toBe(before);
    await create(A, 'owner', draft(A, { at: new Date(year.getTime() - 3_600_000).toISOString() })).expect(201);
  });

  it('cancelar justo cuando el reloj la pasó de SCHEDULED a SENDING: relee, reintenta y cancela (no 409); los pendientes quedan CANCELED', async () => {
    const created = await create(A, 'owner', draft(A)).expect(201);
    const id = created.body.id as string;
    const broadcasts = app.get(BroadcastsService);
    const real = broadcasts.findVisible.bind(broadcasts);
    const espia = vi.spyOn(broadcasts, 'findVisible').mockImplementationOnce(async (...args) => {
      const stale = await real(...args); // lo que `cancel` leyó: SCHEDULED
      expect((await app.get(BroadcastLifecycleService).launchScheduled(id, A.accountId)).state).toBe('started'); // el reloj arranca
      return stale;
    });
    // El motor real no debe tomar las filas mientras se comprueba.
    const enqueue = vi.spyOn(app.get(BroadcastEngineService), 'enqueue').mockResolvedValue(undefined);
    try {
      const res = await request(server()).post(`/api/broadcasts/${id}/cancel`).set(as(A, 'owner'));
      expect(res.status).toBe(201);
    } finally {
      espia.mockRestore();
      enqueue.mockRestore();
    }
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'CANCELED', cancelReason: 'MANUAL', pendingCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: { not: 'CANCELED' } } })).toBe(0);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBeGreaterThan(0);
    await request(server()).post(`/api/broadcasts/${id}/cancel`).set(as(A, 'owner')).expect(409);
  });
});
