/**
 * Crear (enviar ahora o programar), vista previa, cancelar y arrancar una programada, sin borradores (plan difusiones
 * T09b: M19, M20, M21, M24, M25, M27; R1, R6, R7, R8, R11, R37–R42) contra la base real. Crea dos cuentas propias con sufijo único y, al terminar, borra solo esas cuentas, sus usuarios y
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
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';

type Who = 'owner' | 'manager' | 'adv1' | 'adv2' | 'noperm';
interface Fx {
  accountId: string;
  users: Record<Who, { id: string; token: string }>;
  channelId: string;
}

describe('Ciclo de vida de la difusión sin borradores (T09b, e2e)', () => {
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

  const definition = (fx: Fx, tagId: string, over: Record<string, unknown> = {}) => ({
    name: 'Promo Secreta Ana',
    channelId: fx.channelId,
    template: { name: 'saludo', language: 'es' },
    variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } },
    audience: { filters: { tagIds: [tagId] } },
    ...over,
  });
  let keys = 0;
  const nextKey = () => `ciclo-${suffix}-${++keys}`;
  /** POST /api/broadcasts con casilla y una llave nueva (a menos que `over` diga otra cosa). Sin `at`, envía ahora. */
  const send = (fx: Fx, who: Who, tagId: string, over: Record<string, unknown> = {}) =>
    request(server()).post('/api/broadcasts').set(as(fx, who)).send({ ...definition(fx, tagId), consent: true, requestKey: nextKey(), ...over });
  const sendOk = async (fx: Fx, who: Who, tagId: string, over: Record<string, unknown> = {}) => (await send(fx, who, tagId, over).expect(201)).body.id as string;
  const countOf = (fx: Fx) => prisma.broadcast.count({ where: { accountId: fx.accountId } });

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

  it('M20, R7: sin `consent` no se crea nada (ni enviando ni programada); con ella queda quién y cuándo', async () => {
    const tag = await makeTag(A, 'consent');
    await people(A, tag, 3);
    const before = await countOf(A);
    for (const consent of [undefined, false]) {
      for (const at of [undefined, inFuture()]) {
        expect((await send(A, 'owner', tag, { consent, at }).expect(400)).body.code).toBe('CONSENT_REQUIRED');
      }
    }
    expect(await countOf(A)).toBe(before);

    const t0 = Date.now();
    const id = await sendOk(A, 'owner', tag);
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row.consentById).toBe(A.users.owner.id);
    expect(row.consentAt!.getTime()).toBeGreaterThanOrEqual(t0 - 1000);
  });

  it('M19, M21, R37, R42: de 100 candidatos (5 sin identificador, 3 de baja, 2 bloqueados, 1 fusionado) nace SENDING con 90 filas PENDING y los excluidos guardados', async () => {
    const tag = await makeTag(A, 'cien');
    const ok = await people(A, tag, 90);
    const [target] = await people(A, await makeTag(A, 'destino'), 1);
    await people(A, tag, 5, { phone: false });
    await people(A, tag, 3, { optedOut: true });
    await people(A, tag, 2, { blocked: true });
    await people(A, tag, 1, { merged: target });

    const before = await countOf(A);
    const prev = await request(server()).post('/api/broadcasts/preview').set(as(A, 'owner')).send(definition(A, tag)).expect(200);
    expect(prev.body).toEqual({ missing: [], recipients: 90, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 }, cap: 5000, over: 0 });
    // Abandonar tras la vista previa no deja ninguna fila en Broadcast.
    expect(await countOf(A)).toBe(before);

    const res = await send(A, 'owner', tag).expect(201);
    expect(res.body).toMatchObject({ status: 'SENDING', counters: { recipients: 90, pending: 90 }, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
    const id = res.body.id as string;
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'SENDING', recipientsCount: 90, pendingCount: 90, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
    expect(row.startedAt).toBeInstanceOf(Date);
    const rows = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } });
    expect(rows).toHaveLength(90);
    expect(rows.every((r) => r.status === 'PENDING' && r.accountId === A.accountId)).toBe(true);
    expect(new Set(rows.map((r) => r.personId))).toEqual(new Set(ok));
    // El valor del hueco ya está resuelto por persona (R11: filas con sus valores).
    expect(rows[0].values).toEqual({ 'body.1': 'Ana' });
    // La vista previa y la difusión cuadran.
    expect(prev.body.recipients).toBe(row.recipientsCount);
  });

  it('M21: una audiencia vacía, o solo de excluidos, se rechaza al enviar y al programar, y no crea nada', async () => {
    const empty = await makeTag(A, 'vacia');
    const onlyOut = await makeTag(A, 'soloexcluidos');
    await people(A, onlyOut, 2, { optedOut: true });
    const before = await countOf(A);
    for (const tag of [empty, onlyOut]) {
      for (const at of [undefined, inFuture()]) {
        expect((await send(A, 'owner', tag, { at }).expect(422)).body.code).toBe('AUDIENCE_EMPTY');
      }
    }
    expect(await countOf(A)).toBe(before);
  });

  it('R8: con `missing` no vacío no se crea nada, ni enviando ni programada', async () => {
    const tag = await makeTag(A, 'faltan');
    await people(A, tag, 2);
    const before = await countOf(A);
    for (const at of [undefined, inFuture()]) {
      const res = await send(A, 'owner', tag, { variables: {}, at }).expect(422);
      expect(res.body).toMatchObject({ code: 'NOT_READY', missing: ['VARIABLES'] });
    }
    expect(await countOf(A)).toBe(before);
    expect(await prisma.broadcastRecipient.count({ where: { accountId: A.accountId, personId: { in: (await prisma.personTag.findMany({ where: { tagId: tag } })).map((t) => t.personId) } } })).toBe(0);
  });

  it('M24, M25, R38: instante pasado se rechaza; la programada nace sin filas, no se edita y se cancela', async () => {
    const tag = await makeTag(A, 'prog');
    await people(A, tag, 4);
    const before = await countOf(A);
    for (const at of [new Date(Date.now() - 60_000).toISOString(), new Date().toISOString()]) {
      expect((await send(A, 'owner', tag, { at }).expect(422)).body.code).toBe('SCHEDULE_IN_PAST');
    }
    expect(await countOf(A)).toBe(before);

    const at = inFuture();
    const ok = await send(A, 'owner', tag, { at }).expect(201);
    expect(ok.body).toMatchObject({ status: 'SCHEDULED', scheduledAt: new Date(at).toISOString(), counters: { recipients: 0 }, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 } });
    const id = ok.body.id as string;
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'SCHEDULED', consentById: A.users.owner.id, startedAt: null });
    expect(row.scheduledAt!.toISOString()).toBe(new Date(at).toISOString());
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);

    // No se edita: ni PUT ni nada parecido.
    await request(server()).put(`/api/broadcasts/${id}`).set(as(A, 'owner')).send({ ...definition(A, tag, { name: 'Otra' }), consent: true }).expect(404);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).name).toBe('Promo Secreta Ana');

    const canceled = await post(A, 'owner', `${id}/cancel`).expect(201);
    expect(canceled.body.status).toBe('CANCELED');
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CANCELED', cancelReason: 'MANUAL' });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    // Cancelar una cancelada: 409.
    await post(A, 'owner', `${id}/cancel`).expect(409);
  });

  it('cancelar una terminada da 409 y no la toca', async () => {
    const tag = await makeTag(A, 'terminada');
    await people(A, tag, 2);
    const id = await sendOk(A, 'owner', tag);
    await prisma.broadcast.update({ where: { id }, data: { status: 'FINISHED', finishedAt: new Date() } });
    await post(A, 'owner', `${id}/cancel`).expect(409);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status).toBe('FINISHED');
  });

  it('M27: cancelar en curso deja los pendientes CANCELED y no toca los enviados', async () => {
    const tag = await makeTag(A, 'curso');
    await people(A, tag, 10);
    const id = await sendOk(A, 'owner', tag);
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

  it('R1, R39: un asesor no cancela la difusión de otro; un gerente sí; un asesor solo alcanza a sus contactos', async () => {
    const tag = await makeTag(A, 'asesor');
    const mine = await people(A, tag, 3, { ownerId: A.users.adv1.id });
    await people(A, tag, 4, { ownerId: A.users.adv2.id });
    await people(A, tag, 2);
    const prev = (who: Who) => request(server()).post('/api/broadcasts/preview').set(as(A, who)).send(definition(A, tag));
    expect((await prev('adv1').expect(200)).body.recipients).toBe(3);
    expect((await prev('manager').expect(200)).body.recipients).toBe(9);

    const id = await sendOk(A, 'adv1', tag);
    const rows = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } });
    expect(new Set(rows.map((r) => r.personId))).toEqual(new Set(mine));
    await post(A, 'adv2', `${id}/cancel`).expect(404);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status).toBe('SENDING');
    await post(A, 'manager', `${id}/cancel`).expect(201);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status).toBe('CANCELED');
  });

  it('otra cuenta no alcanza ninguna ruta y sin permiso responde 403', async () => {
    const tag = await makeTag(A, 'aislada');
    await people(A, tag, 2);
    const id = await sendOk(A, 'owner', tag);
    await post(B, 'owner', `${id}/cancel`).expect(404);
    await post(A, 'noperm', `${id}/cancel`).expect(403);
    await send(A, 'noperm', tag).expect(403);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SENDING' });
    // Los ids de otra cuenta en el cuerpo responden «no existe» y no crean nada.
    const before = await countOf(B);
    await send(B, 'owner', tag).expect(404);
    expect(await countOf(B)).toBe(before);
  });

  it('R6: la auditoría de crear y cancelar no contiene teléfonos ni nombres', async () => {
    const tag = await makeTag(A, 'audit');
    await people(A, tag, 3, {}, 'Zacarías Fantasma');
    const one = await sendOk(A, 'owner', tag);
    await post(A, 'owner', `${one}/cancel`).expect(201);
    const two = await sendOk(A, 'owner', tag, { at: inFuture() });
    const logs = await prisma.auditLog.findMany({ where: { accountId: A.accountId, entityId: { in: [one, two] } } });
    expect(logs.map((l) => l.action).sort()).toEqual(['broadcast.canceled', 'broadcast.created', 'broadcast.created']);
    expect(logs.every((l) => l.actorId === A.users.owner.id)).toBe(true);
    const text = JSON.stringify(logs.map((l) => l.diff));
    expect(text).not.toMatch(/Zacar|Fantasma|Promo Secreta|Ana|57\d{8,}/);
  });

  /** Una transacción cuyo segundo lote de filas falla: prueba de verdad que se deshace todo (R11). */
  async function failingSecondBatch<T>(fn: () => Promise<T>) {
    const real = prisma.$transaction.bind(prisma) as (cb: (tx: unknown) => Promise<unknown>, opts?: unknown) => Promise<unknown>;
    const spy = vi.spyOn(prisma, '$transaction').mockImplementation(((cb: (tx: never) => Promise<unknown>, opts?: unknown) =>
      real(async (tx) => {
        let batches = 0;
        const wrapped = new Proxy(tx as object, {
          get(target, key) {
            const value = (target as Record<string | symbol, unknown>)[key];
            if (key !== 'broadcastRecipient') return value;
            return {
              createMany: async (args: unknown) => {
                if (++batches === 2) throw new Error('fallo a mitad');
                return (value as { createMany: (a: unknown) => Promise<unknown> }).createMany(args);
              },
            };
          },
        });
        return cb(wrapped as never);
      }, opts)) as never);
    try {
      return await fn();
    } finally {
      spy.mockRestore();
    }
  }

  it('R11, R37: si la creación de filas falla a mitad no queda ni la difusión ni ninguna fila', async () => {
    const tag = await makeTag(A, 'rollback');
    const ids = await people(A, tag, 1500);
    const before = await countOf(A);
    const key = nextKey();
    await failingSecondBatch(() => send(A, 'owner', tag, { requestKey: key }).expect((r) => expect(r.status).toBeGreaterThanOrEqual(500)));
    expect(await countOf(A)).toBe(before);
    expect(await prisma.broadcast.count({ where: { accountId: A.accountId, requestKey: key } })).toBe(0);
    expect(await prisma.broadcastRecipient.count({ where: { accountId: A.accountId, personId: { in: ids } } })).toBe(0);
    // Con la misma llave, un reintento posterior crea la difusión completa (la falla no «quemó» la llave).
    const retry = await send(A, 'owner', tag, { requestKey: key }).expect(201);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: retry.body.id } })).toBe(1500);
}, 60_000);

  it('R40: la misma llave devuelve la misma difusión, seguida o a la vez, sin filas duplicadas ni segundo trabajo', async () => {
    const tag = await makeTag(A, 'llave');
    await people(A, tag, 40);
    const enqueue = vi.spyOn(app.get(BroadcastEngineService), 'enqueue');
    try {
      const key = nextKey();
      const first = await send(A, 'owner', tag, { requestKey: key }).expect(201);
      const again = await send(A, 'owner', tag, { requestKey: key }).expect(201);
      expect(again.body.id).toBe(first.body.id);
      expect(await prisma.broadcast.count({ where: { accountId: A.accountId, requestKey: key } })).toBe(1);
      expect(await prisma.broadcastRecipient.count({ where: { broadcastId: first.body.id } })).toBe(40);
      // Desde la revisión de T09b la repetición de una que sigue SENDING vuelve a encolar; el trabajo es uno solo (llave fija).
      expect(enqueue.mock.calls.length).toBeGreaterThanOrEqual(1);
      expect(new Set(enqueue.mock.calls.map((c) => c[0]))).toEqual(new Set([first.body.id]));

      enqueue.mockClear();
      const race = nextKey();
      const results = await Promise.all(Array.from({ length: 4 }, () => send(A, 'owner', tag, { requestKey: race })));
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
      expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
      expect(await prisma.broadcast.count({ where: { accountId: A.accountId, requestKey: race } })).toBe(1);
      expect(await prisma.broadcastRecipient.count({ where: { broadcastId: results[0].body.id } })).toBe(40);
      expect(enqueue.mock.calls.length).toBeGreaterThanOrEqual(1);
      expect(new Set(enqueue.mock.calls.map((c) => c[0]))).toEqual(new Set([results[0].body.id]));
      expect(await prisma.auditLog.count({ where: { accountId: A.accountId, entityId: results[0].body.id, action: 'broadcast.created' } })).toBe(1);

      // Programadas a la vez: igual.
      const raceAt = nextKey();
      const at = inFuture();
      const scheduled = await Promise.all([0, 1, 2].map(() => send(A, 'owner', tag, { requestKey: raceAt, at })));
      expect(new Set(scheduled.map((r) => r.body.id)).size).toBe(1);
      expect(await prisma.broadcast.count({ where: { accountId: A.accountId, requestKey: raceAt } })).toBe(1);
    } finally {
      enqueue.mockRestore();
    }
  }, 60_000);

  it('R40: la llave es por cuenta; otra persona de la cuenta no recibe la difusión ajena (409)', async () => {
    const tagA = await makeTag(A, 'llave-cuenta');
    const tagB = await makeTag(B, 'llave-cuenta');
    await people(A, tagA, 2);
    await people(B, tagB, 2);
    const key = nextKey();
    const a = await send(A, 'owner', tagA, { requestKey: key }).expect(201);
    const b = await send(B, 'owner', tagB, { requestKey: key }).expect(201);
    expect(b.body.id).not.toBe(a.body.id);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id: b.body.id } })).toMatchObject({ accountId: B.accountId });
    const stolen = await send(A, 'manager', tagA, { requestKey: key }).expect(409);
    expect(stolen.body.code).toBe('REQUEST_KEY_TAKEN');
    expect(await prisma.broadcast.count({ where: { accountId: A.accountId, requestKey: key } })).toBe(1);
  });

  describe('launchScheduled: lo que usará el reloj (R39)', () => {
    const lifecycle = () => app.get(BroadcastLifecycleService);
    const scheduled = async (who: Who, tag: string) => sendOk(A, who, tag, { at: inFuture() });

    it('crea las filas y pasa a SENDING con el alcance de quien la creó, no el de un gerente', async () => {
      const tag = await makeTag(A, 'reloj');
      const mine = await people(A, tag, 3, { ownerId: A.users.adv1.id });
      await people(A, tag, 5, { ownerId: A.users.adv2.id });
      const id = await scheduled('adv1', tag);
      // Entre que se programó y llegó la hora, la audiencia cambió: una persona de adv1 se da de baja y otra entra.
      await prisma.person.update({ where: { id: mine[0] }, data: { optedOutAt: new Date() } });
      const [late] = await people(A, tag, 1, { ownerId: A.users.adv1.id });

      const res = await lifecycle().launchScheduled(id, A.accountId);
      expect(res).toMatchObject({ state: 'started', recipients: 3, excluded: { OPTED_OUT: 1 } });
      const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ status: 'SENDING', recipientsCount: 3, pendingCount: 3, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 1, BLOCKED: 0 } });
      expect(row.startedAt).toBeInstanceOf(Date);
      const rows = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } });
      expect(new Set(rows.map((r) => r.personId))).toEqual(new Set([mine[1], mine[2], late]));
      expect(rows.every((r) => r.status === 'PENDING' && r.accountId === A.accountId)).toBe(true);
      // Una segunda vez ya no hace nada: no duplica filas.
      expect(await lifecycle().launchScheduled(id, A.accountId)).toEqual({ state: 'lost' });
      expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(3);
    });

    it('una programada cancelada antes de su hora no crea filas; otra cuenta no la alcanza', async () => {
      const tag = await makeTag(A, 'reloj-cancelada');
      await people(A, tag, 3);
      const id = await scheduled('owner', tag);
      expect(await lifecycle().launchScheduled(id, B.accountId)).toEqual({ state: 'lost' });
      expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status).toBe('SCHEDULED');
      await post(A, 'owner', `${id}/cancel`).expect(201);
      expect(await lifecycle().launchScheduled(id, A.accountId)).toEqual({ state: 'lost' });
      expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CANCELED', recipientsCount: 0 });
      expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    });

    it('si quien la creó perdió el permiso o dejó la cuenta, no arranca y no escribe nada', async () => {
      const tag = await makeTag(A, 'reloj-permiso');
      await people(A, tag, 3, { ownerId: A.users.adv1.id });
      const id = await scheduled('adv1', tag);
      const membership = await prisma.membership.findFirstOrThrow({ where: { accountId: A.accountId, userId: A.users.adv1.id } });
      try {
        await prisma.membership.update({ where: { id: membership.id }, data: { canSendBroadcasts: false } });
        expect(await lifecycle().launchScheduled(id, A.accountId)).toEqual({ state: 'no_permission' });
        await prisma.membership.update({ where: { id: membership.id }, data: { canSendBroadcasts: true, isActive: false } });
        expect(await lifecycle().launchScheduled(id, A.accountId)).toEqual({ state: 'no_permission' });
      } finally {
        await prisma.membership.update({ where: { id: membership.id }, data: { canSendBroadcasts: true, isActive: true } });
      }
      expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SCHEDULED', recipientsCount: 0 });
      expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    });

    it('si ya no queda a quién enviar, no escribe nada y lo dice', async () => {
      const tag = await makeTag(A, 'reloj-vacia');
      const ids = await people(A, tag, 2);
      const id = await scheduled('owner', tag);
      await prisma.person.updateMany({ where: { id: { in: ids } }, data: { blockedAt: new Date() } });
      expect(await lifecycle().launchScheduled(id, A.accountId)).toEqual({ state: 'empty', excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 2 } });
      expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SCHEDULED', recipientsCount: 0 });
    });

    it('arrancar y cancelar a la vez nunca deja una cancelada con filas pendientes, ni filas sin difusión en curso', async () => {
      const tag = await makeTag(A, 'reloj-carrera');
      await people(A, tag, 200);
      for (let i = 0; i < 4; i++) {
        const id = await scheduled('owner', tag);
        const [launch, cancel] = await Promise.all([lifecycle().launchScheduled(id, A.accountId), post(A, 'owner', `${id}/cancel`)]);
        const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
        const pending = await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: 'PENDING' } });
        const total = await prisma.broadcastRecipient.count({ where: { broadcastId: id } });
        expect(cancel.status, `ronda ${i}`).toBe(201);
        if (launch.state === 'started') {
          // Ganó el arranque y la cancelación llegó después: sin pendientes.
          expect(row.status).toBe('CANCELED');
          expect(pending).toBe(0);
          expect(total).toBe(200);
        } else {
          // Ganó la cancelación: el arranque no creó nada.
          expect(launch).toEqual({ state: 'lost' });
          expect(row.status).toBe('CANCELED');
          expect(total).toBe(0);
        }
      }
    });
  });

  it('5 000 destinatarios: crear enviando guarda la difusión y las 5 000 filas en una transacción y se mide el tiempo', async () => {
    const tag = await makeTag(A, 'cinco-mil');
    await people(A, tag, 5000);
    const t0 = Date.now();
    const id = await sendOk(A, 'owner', tag);
    const ms = Date.now() - t0;
    console.log(`T09b: crear con 5 000 destinatarios tardó ${ms} ms (incluye audiencia, valores y transacción)`);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: 'PENDING' } })).toBe(5000);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ recipientsCount: 5000, pendingCount: 5000, status: 'SENDING' });
    expect(ms).toBeLessThan(30_000);
  }, 120_000);
});
