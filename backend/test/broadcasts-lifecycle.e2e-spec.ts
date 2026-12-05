/**
 * Resumen, enviar, programar y cancelar (plan difusiones T09: M19, M20, M21, M24, M25, M27; R1, R6, R7, R8, R11)
 * contra la base real. Crea dos cuentas propias con sufijo único y, al terminar, borra solo esas cuentas, sus usuarios y
 * sus registros de auditoría, por id. Requiere el Postgres de docker-compose migrado.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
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

type Who = 'owner' | 'manager' | 'adv1' | 'adv2' | 'noperm';
interface Fx {
  accountId: string;
  users: Record<Who, { id: string; token: string }>;
  channelId: string;
}

describe('Ciclo de vida de la difusión (T09, e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let A: Fx;
  let B: Fx;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  const tagIds = new Map<string, string>();
  let counter = 0;
  const server = () => app.getHttpServer();
  const as = (fx: Fx, who: Who, accountId = fx.accountId) => ({ authorization: `Bearer ${fx.users[who].token}`, 'x-account-id': accountId });
  const inFuture = (ms = 3_600_000) => new Date(Date.now() + ms).toISOString();
  const post = (fx: Fx, who: Who, path: string, body: unknown = {}) => request(server()).post(`/api/broadcasts/${path}`).set(as(fx, who)).send(body as object);
  const getReq = (fx: Fx, who: Who, path: string) => request(server()).get(`/api/broadcasts/${path}`).set(as(fx, who));

  const draftBody = (fx: Fx, tagId: string, over: Record<string, unknown> = {}) => ({
    name: 'Promo Secreta Ana',
    channelId: fx.channelId,
    template: { name: 'saludo', language: 'es' },
    variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } },
    audience: { filters: { tagIds: [tagId] } },
    ...over,
  });
  const createDraft = async (fx: Fx, who: Who, tagId: string, over: Record<string, unknown> = {}) =>
    (await request(server()).post('/api/broadcasts').set(as(fx, who)).send(draftBody(fx, tagId, over)).expect(201)).body.id as string;

  async function makeTag(fx: Fx, name: string) {
    const tag = await prisma.tag.create({ data: { accountId: fx.accountId, name: `${name}-${++counter}` } });
    tagIds.set(tag.id, fx.accountId);
    return tag.id;
  }

  interface PersonOpts { phone?: boolean; optedOut?: boolean; blocked?: boolean; ownerId?: string; merged?: string }
  /** Crea personas por lotes (ids propios) con etiqueta; sirve igual para 100 que para 5 000. */
  async function people(fx: Fx, tagId: string, n: number, o: PersonOpts = {}, name = 'Ana Pérez') {
    const ids = Array.from({ length: n }, () => randomUUID());
    for (let i = 0; i < n; i += 1000) {
      const part = ids.slice(i, i + 1000);
      await prisma.person.createMany({
        data: part.map((id) => ({ id, accountId: fx.accountId, name, ownerId: o.ownerId ?? null, optedOutAt: o.optedOut ? new Date() : null, blockedAt: o.blocked ? new Date() : null, mergedIntoId: o.merged ?? null })),
      });
      if (o.phone !== false) {
        await prisma.personIdentifier.createMany({ data: part.map((id) => ({ accountId: fx.accountId, personId: id, type: 'PHONE' as const, value: `57${suffix.slice(-6)}${String(++counter).padStart(8, '0')}` })) });
      }
      await prisma.personTag.createMany({ data: part.map((id) => ({ accountId: fx.accountId, personId: id, tagId })) });
    }
    return ids;
  }

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Ciclo ${label}`, slug: `ciclo-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const roles: [Who, 'OWNER' | 'MANAGER' | 'ADVISOR', boolean][] = [['owner', 'OWNER', false], ['manager', 'MANAGER', true], ['adv1', 'ADVISOR', true], ['adv2', 'ADVISOR', true], ['noperm', 'ADVISOR', false]];
    const users = {} as Fx['users'];
    for (const [who, role, canSendBroadcasts] of roles) {
      const user = await prisma.user.create({ data: { email: `ciclo-${who}-${label}-${suffix}@redzilla.test`, name: `Usuario ${who}`, passwordHash: template.passwordHash } });
      userIds.push(user.id);
      await prisma.membership.create({ data: { accountId, userId: user.id, role, canSendBroadcasts } });
      users[who] = { id: user.id, token: await app.get(JwtService).signAsync({ sub: user.id }, { secret: env().JWT_ACCESS_SECRET, expiresIn: 600 }) };
    }
    const channel = await prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name: 'uno', externalId: `ciclo-${label}-${suffix}`, settings: { simulated: true } } });
    await prisma.messageTemplate.create({ data: { accountId, name: 'saludo', language: 'es', body: 'Hola {{1}}', components: [{ type: 'BODY', text: 'Hola {{1}}' }] } as never });
    return { accountId, users, channelId: channel.id };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Este archivo prueba el ciclo de vida, no el envío: sin motor, las filas se quedan PENDING (el motor tiene su propia prueba).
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
    await prisma.auditLog.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.messageTemplate.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  }, 120_000);

  it('M20, R7: sin `consent` start y schedule se rechazan, cada uno; con ella queda quién y cuándo', async () => {
    const tag = await makeTag(A, 'consent');
    await people(A, tag, 3);
    const id = await createDraft(A, 'owner', tag);
    for (const body of [{}, { consent: false }]) {
      expect((await post(A, 'owner', `${id}/start`, body).expect(400)).body.code).toBe('CONSENT_REQUIRED');
      expect((await post(A, 'owner', `${id}/schedule`, { at: inFuture(), ...body }).expect(400)).body.code).toBe('CONSENT_REQUIRED');
    }
    const untouched = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(untouched).toMatchObject({ status: 'DRAFT', consentById: null, consentAt: null, recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);

    const before = Date.now();
    await post(A, 'owner', `${id}/start`, { consent: true }).expect(201);
    const started = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(started.consentById).toBe(A.users.owner.id);
    expect(started.consentAt!.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('M19, M21: de 100 candidatos (5 sin identificador, 3 de baja, 2 bloqueados, 1 fusionado) quedan 90 filas PENDING', async () => {
    const tag = await makeTag(A, 'cien');
    const ok = await people(A, tag, 90);
    const [target] = await people(A, await makeTag(A, 'destino'), 1);
    await people(A, tag, 5, { phone: false });
    await people(A, tag, 3, { optedOut: true });
    await people(A, tag, 2, { blocked: true });
    await people(A, tag, 1, { merged: target });
    const id = await createDraft(A, 'owner', tag);

    const summary = await getReq(A, 'owner', `${id}/summary`).expect(200);
    expect(summary.body).toEqual({ recipients: 90, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });

    const res = await post(A, 'owner', `${id}/start`, { consent: true }).expect(201);
    expect(res.body).toMatchObject({ status: 'SENDING', recipients: 90, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'SENDING', recipientsCount: 90, pendingCount: 90 });
    expect(row.startedAt).toBeInstanceOf(Date);
    const rows = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } });
    expect(rows).toHaveLength(90);
    expect(rows.every((r) => r.status === 'PENDING' && r.accountId === A.accountId)).toBe(true);
    expect(new Set(rows.map((r) => r.personId))).toEqual(new Set(ok));
    // El valor del hueco ya está resuelto por persona (R11: filas con sus valores).
    expect(rows[0].values).toEqual({ 'body.1': 'Ana' });
    // El resumen y las filas cuadran: recipients = filas = destinatarios del resumen.
    expect(summary.body.recipients).toBe(row.recipientsCount);
  });

  it('M21: una audiencia vacía, o solo de excluidos, se rechaza al empezar y al programar', async () => {
    const empty = await makeTag(A, 'vacia');
    const onlyOut = await makeTag(A, 'soloexcluidos');
    await people(A, onlyOut, 2, { optedOut: true });
    for (const tag of [empty, onlyOut]) {
      const id = await createDraft(A, 'owner', tag);
      expect((await post(A, 'owner', `${id}/start`, { consent: true }).expect(422)).body.code).toBe('AUDIENCE_EMPTY');
      expect((await post(A, 'owner', `${id}/schedule`, { at: inFuture(), consent: true }).expect(422)).body.code).toBe('AUDIENCE_EMPTY');
      expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'DRAFT', recipientsCount: 0 });
    }
  });

  it('R8: start y schedule se rechazan con `missing` no vacío', async () => {
    const tag = await makeTag(A, 'faltan');
    await people(A, tag, 2);
    const id = await createDraft(A, 'owner', tag, { variables: {} });
    for (const [path, body] of [['start', { consent: true }], ['schedule', { at: inFuture(), consent: true }]] as const) {
      const res = await post(A, 'owner', `${id}/${path}`, body).expect(422);
      expect(res.body).toMatchObject({ code: 'NOT_READY', missing: ['VARIABLES'] });
    }
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
  });

  it('M24, M25: instante pasado se rechaza; programada se edita (con casilla) y se cancela sin crear filas', async () => {
    const tag = await makeTag(A, 'prog');
    await people(A, tag, 4);
    const id = await createDraft(A, 'owner', tag);
    expect((await post(A, 'owner', `${id}/schedule`, { at: new Date(Date.now() - 60_000).toISOString(), consent: true }).expect(422)).body.code).toBe('SCHEDULE_IN_PAST');
    const at = inFuture();
    const ok = await post(A, 'owner', `${id}/schedule`, { at, consent: true }).expect(201);
    expect(ok.body).toMatchObject({ status: 'SCHEDULED', recipients: 4 });
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'SCHEDULED', consentById: A.users.owner.id });
    expect(row.scheduledAt!.toISOString()).toBe(new Date(at).toISOString());
    expect(row.consentAt).toBeInstanceOf(Date);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);

    const put = (body: unknown) => request(server()).put(`/api/broadcasts/${id}`).set(as(A, 'owner')).send(body as object);
    await put(draftBody(A, tag, { name: 'Otra' })).expect(400);
    await put({ ...draftBody(A, tag, { name: 'Otra' }), consent: true }).expect(200);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).name).toBe('Otra');

    const canceled = await post(A, 'owner', `${id}/cancel`).expect(201);
    expect(canceled.body.status).toBe('CANCELED');
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CANCELED', cancelReason: 'MANUAL' });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    await post(A, 'owner', `${id}/start`, { consent: true }).expect(409);
    await post(A, 'owner', `${id}/cancel`).expect(409);
  });

  it('M27: cancelar en curso deja los pendientes CANCELED y no toca los enviados', async () => {
    const tag = await makeTag(A, 'curso');
    await people(A, tag, 10);
    const id = await createDraft(A, 'owner', tag);
    await post(A, 'owner', `${id}/start`, { consent: true }).expect(201);
    const rows = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id }, orderBy: { id: 'asc' } });
    const sentAt = new Date();
    await prisma.broadcastRecipient.updateMany({ where: { id: { in: rows.slice(0, 3).map((r) => r.id) } }, data: { status: 'SENT', sentAt } });
    await prisma.broadcastRecipient.updateMany({ where: { id: rows[3].id }, data: { status: 'SENDING', claimToken: 'x' } });
    await prisma.broadcast.update({ where: { id }, data: { sentCount: 3, pendingCount: 7 } });

    await post(A, 'owner', `${id}/cancel`).expect(201);
    const after = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } });
    const count = (s: string) => after.filter((r) => r.status === s).length;
    expect([count('SENT'), count('SENDING'), count('CANCELED'), count('PENDING')]).toEqual([3, 1, 6, 0]);
    expect(after.filter((r) => r.status === 'SENT').every((r) => r.sentAt?.getTime() === sentAt.getTime())).toBe(true);
    // Solo queda pendiente lo que sigue en envío.
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CANCELED', sentCount: 3, pendingCount: 1, recipientsCount: 10 });
  });

  it('R1: un asesor no cancela ni empieza la difusión de otro; un gerente sí; un asesor solo alcanza a sus contactos', async () => {
    const tag = await makeTag(A, 'asesor');
    const mine = await people(A, tag, 3, { ownerId: A.users.adv1.id });
    await people(A, tag, 4, { ownerId: A.users.adv2.id });
    await people(A, tag, 2);
    const id = await createDraft(A, 'adv1', tag);
    await post(A, 'adv2', `${id}/cancel`).expect(404);
    await post(A, 'adv2', `${id}/start`, { consent: true }).expect(404);
    await post(A, 'adv2', `${id}/schedule`, { at: inFuture(), consent: true }).expect(404);
    await getReq(A, 'adv2', `${id}/summary`).expect(404);
    expect((await getReq(A, 'adv1', `${id}/summary`).expect(200)).body.recipients).toBe(3);
    expect((await getReq(A, 'manager', `${id}/summary`).expect(200)).body.recipients).toBe(9);

    await post(A, 'adv1', `${id}/start`, { consent: true }).expect(201);
    const rows = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } });
    expect(new Set(rows.map((r) => r.personId))).toEqual(new Set(mine));
    await post(A, 'adv2', `${id}/cancel`).expect(404);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status).toBe('SENDING');
    await post(A, 'manager', `${id}/cancel`).expect(201);
  });

  it('otra cuenta no alcanza ninguna ruta nueva y sin permiso responde 403', async () => {
    const tag = await makeTag(A, 'aislada');
    await people(A, tag, 2);
    const id = await createDraft(A, 'owner', tag);
    const routes: [string, string, object][] = [['get', 'summary', {}], ['post', 'start', { consent: true }], ['post', 'schedule', { at: inFuture(), consent: true }], ['post', 'cancel', {}]];
    for (const [method, path, body] of routes) {
      const call = (fx: Fx, who: Who) => (method === 'get' ? getReq(fx, who, `${id}/${path}`) : post(fx, who, `${id}/${path}`, body));
      await call(B, 'owner').expect(404);
      await call(A, 'noperm').expect(403);
    }
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'DRAFT', recipientsCount: 0 });
  });

  it('R6: la auditoría de cada acción no contiene teléfonos ni nombres', async () => {
    const tag = await makeTag(A, 'audit');
    await people(A, tag, 3, {}, 'Zacarías Fantasma');
    const one = await createDraft(A, 'owner', tag);
    await post(A, 'owner', `${one}/start`, { consent: true }).expect(201);
    await post(A, 'owner', `${one}/cancel`).expect(201);
    const two = await createDraft(A, 'owner', tag);
    await post(A, 'owner', `${two}/schedule`, { at: inFuture(), consent: true }).expect(201);
    const logs = await prisma.auditLog.findMany({ where: { accountId: A.accountId, entityId: { in: [one, two] } } });
    expect(logs.map((l) => l.action).sort()).toEqual(['broadcast.canceled', 'broadcast.created', 'broadcast.created', 'broadcast.scheduled', 'broadcast.started']);
    expect(logs.every((l) => l.actorId === A.users.owner.id)).toBe(true);
    const text = JSON.stringify(logs.map((l) => l.diff));
    expect(text).not.toMatch(/Zacar|Fantasma|Promo Secreta|Ana|57\d{8,}/);
  });

  it('R11: si la creación de filas falla a mitad no queda ninguna, recipients sigue en 0 y el estado no cambia', async () => {
    const tag = await makeTag(A, 'rollback');
    const ids = await people(A, tag, 1500);
    const id = await createDraft(A, 'owner', tag);
    // Una fila ya existente para una persona del segundo lote: el segundo `createMany` choca con la unicidad.
    const rest = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } });
    expect(rest).toHaveLength(0);
    await prisma.broadcastRecipient.create({ data: { accountId: A.accountId, broadcastId: id, personId: ids[1400] } });
    await post(A, 'owner', `${id}/start`, { consent: true }).expect((r) => expect(r.status).toBeGreaterThanOrEqual(500));
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'DRAFT', recipientsCount: 0, pendingCount: 0, consentById: null, startedAt: null });
    // Solo queda la fila que puse yo; ninguna de las 1 000 del primer lote.
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { accountId: A.accountId, entityId: id, action: 'broadcast.started' } })).toBe(0);
  });

  it('start vuelve a comprobar `readiness` en ese momento: la plantilla que dejó de estar aprobada impide empezar una programada', async () => {
    const tag = await makeTag(A, 'recheck');
    await people(A, tag, 2);
    const id = await createDraft(A, 'owner', tag);
    await post(A, 'owner', `${id}/schedule`, { at: inFuture(), consent: true }).expect(201);
    await prisma.messageTemplate.updateMany({ where: { accountId: A.accountId, name: 'saludo' }, data: { status: 'PENDING' } });
    try {
      expect((await post(A, 'owner', `${id}/start`, { consent: true }).expect(422)).body).toMatchObject({ code: 'NOT_READY', missing: ['TEMPLATE'] });
      expect((await post(A, 'owner', `${id}/schedule`, { at: inFuture(), consent: true }).expect(422)).body.code).toBe('NOT_READY');
    } finally {
      await prisma.messageTemplate.updateMany({ where: { accountId: A.accountId, name: 'saludo' }, data: { status: 'APPROVED' } });
    }
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SCHEDULED', recipientsCount: 0 });
  });

  it('5 000 destinatarios: empezar crea las 5 000 filas en una transacción y se mide el tiempo', async () => {
    const tag = await makeTag(A, 'cinco-mil');
    await people(A, tag, 5000);
    const id = await createDraft(A, 'owner', tag);
    const t0 = Date.now();
    await post(A, 'owner', `${id}/start`, { consent: true }).expect(201);
    const ms = Date.now() - t0;
    console.log(`T09: start con 5 000 destinatarios tardó ${ms} ms (incluye audiencia, valores y transacción)`);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: 'PENDING' } })).toBe(5000);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ recipientsCount: 5000, pendingCount: 5000, status: 'SENDING' });
    expect(ms).toBeLessThan(30_000);
  }, 120_000);
});
