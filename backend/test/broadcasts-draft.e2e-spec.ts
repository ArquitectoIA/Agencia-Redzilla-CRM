/**
 * Difusión en borrador (plan difusiones T07: M3, M5, M6, M10, M11; R1, R3, R34) contra la base real.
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

describe('Difusión en borrador (T07, e2e)', () => {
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
  const create = (fx: Fx, who: Who, body: unknown) => request(server()).post('/api/broadcasts').set(as(fx, who)).send(body as object);
  const get = (fx: Fx, who: Who, id: string) => request(server()).get(`/api/broadcasts/${id}`).set(as(fx, who));
  const readiness = (fx: Fx, who: Who, id: string) => request(server()).get(`/api/broadcasts/${id}/readiness`).set(as(fx, who));
  const put = (fx: Fx, who: Who, id: string, body: unknown) => request(server()).put(`/api/broadcasts/${id}`).set(as(fx, who)).send(body as object);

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
    const imp = (confirmedAt: Date | null) => prisma.contactImport.create({ data: { accountId, fileName: 'a.csv', uploadedById: users.adv1.id, columns: ['telefono', 'saldo'], confirmedAt } });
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
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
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

  it('M5: crea un borrador con una plantilla aprobada y enviable, y queda auditado sin datos personales', async () => {
    const res = await create(A, 'owner', draft(A)).expect(201);
    expect(res.body).toMatchObject({ status: 'DRAFT', name: 'Promo de prueba', counters: { recipients: 0, pending: 0 }, draft: { channelId: A.channelId, template: { name: 'saludo', language: 'es' } } });
    const stored = await prisma.broadcast.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored).toMatchObject({ accountId: A.accountId, createdById: A.users.owner.id, templateName: 'saludo', status: 'DRAFT' });
    const log = await prisma.auditLog.findFirst({ where: { accountId: A.accountId, entity: 'Broadcast', entityId: res.body.id, action: 'broadcast.created' } });
    expect(log).toMatchObject({ actorId: A.users.owner.id });
    expect(JSON.stringify(log?.diff ?? {})).not.toContain('Promo de prueba');
    const read = await get(A, 'owner', res.body.id).expect(200);
    expect(read.body.draft).toMatchObject({ audience: { filters: { tagIds: [A.tagId] } }, variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } } });
  });

  it('M5: solo plantillas aprobadas y enviables; una inexistente no existe', async () => {
    await create(A, 'owner', draft(A, { template: { name: 'pendiente', language: 'es' } })).expect(422);
    await create(A, 'owner', draft(A, { template: { name: 'autenticacion', language: 'es' } })).expect(422);
    await create(A, 'owner', draft(A, { template: { name: 'no_existe', language: 'es' } })).expect(404);
    await create(A, 'owner', draft(A, { template: { name: 'saludo', language: 'en' } })).expect(404);
  });

  it('M6: un hueco sin origen y una plantilla sin su archivo salen en `missing`', async () => {
    const noVars = (await create(A, 'owner', draft(A, { variables: {} })).expect(201)).body.id;
    expect((await readiness(A, 'owner', noVars).expect(200)).body).toEqual({ ready: false, missing: ['VARIABLES'] });
    const textEmpty = (await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'TEXT', text: 'Hola' } } })).expect(201)).body.id;
    expect((await readiness(A, 'owner', textEmpty).expect(200)).body).toEqual({ ready: true, missing: [] });

    const noFile = (await create(A, 'owner', draft(A, { template: { name: 'con_imagen', language: 'es' } })).expect(201)).body.id;
    expect((await readiness(A, 'owner', noFile).expect(200)).body).toEqual({ ready: false, missing: ['MEDIA'] });
    const withFile = await create(A, 'owner', draft(A, { template: { name: 'con_imagen', language: 'es' }, mediaFileId: A.fileId })).expect(201);
    expect((await readiness(A, 'owner', withFile.body.id).expect(200)).body).toEqual({ ready: true, missing: [] });
    // R34: el borrador guarda el archivo de la biblioteca, nunca un identificador de Meta.
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: withFile.body.id } })).media).toEqual({ fileId: A.fileId });
    expect(withFile.body.draft.mediaFileId).toBe(A.fileId);

    // Plantilla con dos huecos y cabecera: faltan los tres, y se nombran bien con uno puesto.
    const named = (await create(A, 'owner', draft(A, { template: { name: 'nombrada', language: 'es' }, variables: { 'body.nombre': { kind: 'TEXT', text: 'x' } } })).expect(201)).body.id;
    expect((await readiness(A, 'owner', named).expect(200)).body.missing).toEqual(['VARIABLES']);

    // Plantilla sin huecos: no necesita variables.
    const none = (await create(A, 'owner', draft(A, { template: { name: 'sin_huecos', language: 'es' }, variables: {} })).expect(201)).body.id;
    expect((await readiness(A, 'owner', none).expect(200)).body.ready).toBe(true);
  });

  it('M6: la plantilla que deja de estar aprobada sale como TEMPLATE; una carga sin confirmar, como AUDIENCE', async () => {
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    await prisma.messageTemplate.updateMany({ where: { accountId: A.accountId, name: 'saludo' }, data: { status: 'PENDING' } });
    try {
      expect((await readiness(A, 'owner', id).expect(200)).body.missing).toContain('TEMPLATE');
    } finally {
      await prisma.messageTemplate.updateMany({ where: { accountId: A.accountId, name: 'saludo' }, data: { status: 'APPROVED' } });
    }
    const unconfirmed = (await create(A, 'owner', draft(A, { audience: { importId: A.unconfirmedImportId } })).expect(201)).body.id;
    expect((await readiness(A, 'owner', unconfirmed).expect(200)).body).toEqual({ ready: false, missing: ['AUDIENCE'] });
  });

  it('M11: `COLUMN` sin archivo se rechaza, y con un archivo se exige que la columna exista', async () => {
    const col = (column: string) => ({ 'body.1': { kind: 'COLUMN', column, fallback: 'cliente' } });
    await create(A, 'owner', draft(A, { variables: col('saldo') })).expect(422);
    await create(A, 'owner', draft(A, { variables: col('no_existe'), audience: { importId: A.importId } })).expect(422);
    const ok = await create(A, 'owner', draft(A, { variables: col('saldo'), audience: { importId: A.importId } })).expect(201);
    expect((await readiness(A, 'owner', ok.body.id).expect(200)).body.ready).toBe(true);
    // También al editar: quitar el archivo con un hueco de columna se rechaza.
    await put(A, 'owner', ok.body.id, draft(A, { variables: col('saldo') })).expect(422);
  });

  it('un hueco que la plantilla no tiene, o un archivo en una plantilla sin archivo, se rechaza', async () => {
    await create(A, 'owner', draft(A, { variables: { 'body.9': { kind: 'TEXT', text: 'x' } } })).expect(422);
    await create(A, 'owner', draft(A, { mediaFileId: A.fileId })).expect(422);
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
    for (const [label, over] of foreign) {
      const res = await create(A, 'owner', draft(A, over));
      expect(res.status, label).toBe(404);
    }
    // Lo mismo al editar.
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    for (const [label, over] of foreign) expect((await put(A, 'owner', id, draft(A, over))).status, `editar ${label}`).toBe(404);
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
    for (const [label, audience] of bad) expect((await create(A, 'owner', draft(A, { audience }))).status, label).toBe(400);
    const all = await create(A, 'owner', draft(A, { audience: { all: true } })).expect(201);
    expect((await readiness(A, 'owner', all.body.id).expect(200)).body.ready).toBe(true);
    // Un archivo junto con filtros con criterio vale (se suman).
    await create(A, 'owner', draft(A, { audience: { filters: { tagIds: [A.tagId] }, importId: A.importId } })).expect(201);
  });

  it('validación del cuerpo: nombre, origen de cada hueco y fechas', async () => {
    await create(A, 'owner', draft(A, { name: '   ' })).expect(400);
    await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'FIELD', field: 'phone', fallback: 'x' } } })).expect(400);
    await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'FIELD', field: 'name', fallback: '' } } })).expect(400);
    await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'TEXT', text: '' } } })).expect(400);
    await create(A, 'owner', draft(A, { audience: { filters: { lastMessage: { before: 'ayer' } } } })).expect(400);
    await create(A, 'owner', draft(A, { audience: { filters: { lastMessage: { after: '2026-01-01T00:00:00Z' } } } })).expect(201);
  });

  it('M3: otra cuenta no la encuentra, ni con su propia sesión ni usando la cuenta ajena', async () => {
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    await get(B, 'owner', id).expect(404);
    await readiness(B, 'owner', id).expect(404);
    await put(B, 'owner', id, draft(B)).expect(404);
    await request(server()).get(`/api/broadcasts/${id}`).set({ authorization: `Bearer ${B.users.owner.token}`, 'x-account-id': A.accountId }).expect(403);
    expect((await request(server()).get('/api/broadcasts').set(as(B, 'owner')).expect(200)).body.broadcasts.map((b: { id: string }) => b.id)).not.toContain(id);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).name).toBe('Promo de prueba');
  });

  it('sin permiso de difusiones (y el observador) todo responde 403', async () => {
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    for (const who of ['noperm', 'observer'] as const) {
      await create(A, who, draft(A)).expect(403);
      await get(A, who, id).expect(403);
      await readiness(A, who, id).expect(403);
      await put(A, who, id, draft(A)).expect(403);
    }
    await request(server()).post('/api/broadcasts').set('x-account-id', A.accountId).send(draft(A)).expect(401);
  });

  it('R1: un asesor no ve ni edita la difusión de otro asesor; un gerente y el propietario sí', async () => {
    const mine = (await create(A, 'adv1', draft(A, { name: 'De asesor uno' })).expect(201)).body.id;
    await get(A, 'adv2', mine).expect(404);
    await readiness(A, 'adv2', mine).expect(404);
    await put(A, 'adv2', mine, draft(A, { name: 'Robada' })).expect(404);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: mine } })).name).toBe('De asesor uno');
    const listOf = async (who: Who) => (await request(server()).get('/api/broadcasts').set(as(A, who)).expect(200)).body.broadcasts.map((b: { id: string }) => b.id);
    expect(await listOf('adv1')).toContain(mine);
    expect(await listOf('adv2')).not.toContain(mine);
    expect(await listOf('manager')).toContain(mine);
    await get(A, 'adv1', mine).expect(200);
    await get(A, 'manager', mine).expect(200);
    await readiness(A, 'owner', mine).expect(200);
    await put(A, 'manager', mine, draft(A, { name: 'Editada por gerente' })).expect(200);
    expect((await get(A, 'adv1', mine).expect(200)).body.name).toBe('Editada por gerente');
  });

  it('un asesor no usa como audiencia la carga de otro asesor (R1, R3)', async () => {
    // La carga de A la subió adv1: adv2 no la alcanza.
    await create(A, 'adv2', draft(A, { audience: { importId: A.importId } })).expect(404);
    await create(A, 'adv1', draft(A, { audience: { importId: A.importId } })).expect(201);
    await create(A, 'manager', draft(A, { audience: { importId: A.importId } })).expect(201);
  });

  it('editar: solo en borrador o programada; programada exige la casilla; queda auditado', async () => {
    const id = (await create(A, 'owner', draft(A)).expect(201)).body.id;
    const edited = await put(A, 'owner', id, draft(A, { name: 'Nuevo nombre', variables: {} })).expect(200);
    expect(edited.body).toMatchObject({ id, name: 'Nuevo nombre' });
    expect(await prisma.auditLog.count({ where: { accountId: A.accountId, entity: 'Broadcast', entityId: id, action: 'broadcast.updated' } })).toBe(1);

    await prisma.broadcast.update({ where: { id }, data: { status: 'SCHEDULED', scheduledAt: new Date(Date.now() + 3_600_000) } });
    await put(A, 'owner', id, draft(A, { name: 'Sin casilla' })).expect(400);
    await put(A, 'owner', id, { ...draft(A, { name: 'Sin casilla' }), consent: false }).expect(400);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).name).toBe('Nuevo nombre');
    await put(A, 'owner', id, { ...draft(A, { name: 'Con casilla' }), consent: true }).expect(200);

    for (const status of ['SENDING', 'FINISHED', 'CANCELED'] as const) {
      await prisma.broadcast.update({ where: { id }, data: { status } });
      await put(A, 'owner', id, { ...draft(A), consent: true }).expect(409);
    }
  });

  it('el borrador no puede nacer con casilla ni estado: esos campos no se aceptan por la ruta', async () => {
    const res = await create(A, 'owner', { ...draft(A), status: 'SENDING', consentById: A.users.owner.id, recipientsCount: 9 }).expect(201);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id: res.body.id } })).toMatchObject({ status: 'DRAFT', consentById: null, recipientsCount: 0 });
  });

  it('readiness vuelve a mirar el entorno: archivo borrado de la biblioteca, hueco nuevo en la plantilla y columna que ya no está', async () => {
    // Archivo borrado de la biblioteca después de crear el borrador.
    const file = await prisma.messageAttachment.create({ data: { accountId: A.accountId, kind: 'IMAGE', mimeType: 'image/png', fileName: 'b.png', storageRef: `ref-borrado-${suffix}`, status: 'READY' } });
    const withFile = (await create(A, 'owner', draft(A, { template: { name: 'con_imagen', language: 'es' }, mediaFileId: file.id })).expect(201)).body.id;
    expect((await readiness(A, 'owner', withFile).expect(200)).body.ready).toBe(true);
    await prisma.messageAttachment.delete({ where: { id: file.id } });
    expect((await readiness(A, 'owner', withFile).expect(200)).body).toEqual({ ready: false, missing: ['MEDIA'] });

    // La plantilla gana un hueco que el borrador no cubre.
    const id = (await create(A, 'owner', draft(A, { template: { name: 'sin_huecos', language: 'es' }, variables: {} })).expect(201)).body.id;
    expect((await readiness(A, 'owner', id).expect(200)).body.ready).toBe(true);
    await prisma.messageTemplate.updateMany({ where: { accountId: A.accountId, name: 'sin_huecos' }, data: { body: 'Hola {{1}}', components: [{ type: 'BODY', text: 'Hola {{1}}' }] } });
    try {
      expect((await readiness(A, 'owner', id).expect(200)).body).toEqual({ ready: false, missing: ['VARIABLES'] });
    } finally {
      await prisma.messageTemplate.updateMany({ where: { accountId: A.accountId, name: 'sin_huecos' }, data: { body: 'Hola a todos', components: [{ type: 'BODY', text: 'Hola a todos' }] } });
    }

    // La carga pierde la columna que un hueco usa.
    const imp = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: 'c.csv', uploadedById: A.users.adv1.id, columns: ['telefono', 'saldo'], confirmedAt: new Date() } });
    const col = (await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'COLUMN', column: 'saldo', fallback: 'x' } }, audience: { importId: imp.id } })).expect(201)).body.id;
    expect((await readiness(A, 'owner', col).expect(200)).body.ready).toBe(true);
    await prisma.contactImport.update({ where: { id: imp.id }, data: { columns: ['telefono'] } });
    expect((await readiness(A, 'owner', col).expect(200)).body).toEqual({ ready: false, missing: ['VARIABLES'] });
  });
});
