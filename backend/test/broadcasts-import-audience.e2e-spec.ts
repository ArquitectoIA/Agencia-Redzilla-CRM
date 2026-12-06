/**
 * Una carga de archivo como audiencia y sus columnas como origen de datos (plan difusiones T17: M8, M11, M16, M18, R1, R8, R24,
 * R26, R41) contra la base real.
 * El motor está sustituido por uno que no hace nada: aquí se prueba qué filas de destinatarios nacen y con qué valores, no el
 * envío. Nada sale hacia Meta.
 * Crea dos cuentas propias con sufijo único y al terminar borra solo lo suyo, por id.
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
import { BroadcastClockService } from '../src/modules/broadcasts/clock.service.js';
import { BroadcastEngineService } from '../src/modules/broadcasts/engine.service.js';
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';

type Who = 'owner' | 'manager' | 'adv1' | 'adv2';
interface Fx {
  accountId: string;
  users: Record<Who, { id: string; token: string }>;
  channelId: string;
  tagId: string;
  importId: string;
  /** Personas por nombre corto. */
  p: Record<'both' | 'filterOnly' | 'fileOnly' | 'fileEmpty' | 'optedOut' | 'ofAdv2', string>;
}

describe('Archivo como audiencia y columnas como datos (T17, e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let A: Fx;
  let B: Fx;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  const server = () => app.getHttpServer();
  const as = (fx: Fx, who: Who) => ({ authorization: `Bearer ${fx.users[who].token}`, 'x-account-id': fx.accountId });

  const COLUMN = { 'body.1': { kind: 'COLUMN', column: 'saldo', fallback: 'tu saldo' } };
  const draft = (fx: Fx, over: Record<string, unknown> = {}) => ({
    name: 'Cobro de prueba',
    channelId: fx.channelId,
    template: { name: 'saludo', language: 'es' },
    variables: COLUMN,
    audience: { filters: { tagIds: [fx.tagId] }, importId: fx.importId },
    ...over,
  });
  let keys = 0;
  const inFuture = (ms = 30 * 86_400_000) => new Date(Date.now() + ms).toISOString();
  const key = () => `t17-${suffix}-${++keys}`;
  /** Envío inmediato (sin `at`): el motor está sustituido, no sale nada. */
  const sendNow = (fx: Fx, who: Who, body: unknown) => request(server()).post('/api/broadcasts').set(as(fx, who)).send({ consent: true, requestKey: key(), ...(body as object) });
  /** Programada muy lejana: nace `SCHEDULED` y sin filas. */
  const schedule = (fx: Fx, who: Who, body: unknown) => sendNow(fx, who, { at: inFuture(), ...(body as object) });
  const preview = (fx: Fx, who: Who, body: unknown) => request(server()).post('/api/broadcasts/preview').set(as(fx, who)).send(body as object);
  const valuesOf = async (broadcastId: string) => {
    const rows = await prisma.broadcastRecipient.findMany({ where: { broadcastId }, select: { personId: true, values: true } });
    return Object.fromEntries(rows.map((r) => [r.personId, (r.values as Record<string, string>)['body.1']]));
  };
  const rowCount = (broadcastId: string) => prisma.broadcastRecipient.count({ where: { broadcastId } });

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Archivo ${label}`, slug: `archivo-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const roles: [Who, 'OWNER' | 'MANAGER' | 'ADVISOR'][] = [['owner', 'OWNER'], ['manager', 'MANAGER'], ['adv1', 'ADVISOR'], ['adv2', 'ADVISOR']];
    const users = {} as Fx['users'];
    for (const [who, role] of roles) {
      const user = await prisma.user.create({ data: { email: `archivo-${who}-${label}-${suffix}@redzilla.test`, name: `Usuario ${who}`, passwordHash: template.passwordHash } });
      userIds.push(user.id);
      await prisma.membership.create({ data: { accountId, userId: user.id, role, canSendBroadcasts: true } });
      users[who] = { id: user.id, token: await app.get(JwtService).signAsync({ sub: user.id }, { secret: env().JWT_ACCESS_SECRET, expiresIn: 600 }) };
    }
    const channel = await prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name: 'uno', externalId: `arch-${label}-${suffix}`, settings: { simulated: true } } });
    await prisma.messageTemplate.create({ data: { accountId, name: 'saludo', language: 'es', body: 'Tu saldo es {{1}}', components: [{ type: 'BODY', text: 'Tu saldo es {{1}}' }] } as never });
    const tag = await prisma.tag.create({ data: { accountId, name: 'vip' } });

    let n = 0;
    const person = async (name: string, data: { ownerId?: string; optedOutAt?: Date; tagged?: boolean }) => {
      const p = await prisma.person.create({ data: { accountId, name, ...(data.ownerId ? { ownerId: data.ownerId } : {}), ...(data.optedOutAt ? { optedOutAt: data.optedOutAt } : {}) } });
      await prisma.personIdentifier.create({ data: { accountId, personId: p.id, type: 'PHONE', value: `57${suffix.slice(-6)}${label === 'a' ? 1 : 2}${String(++n).padStart(6, '0')}` } });
      if (data.tagged) await prisma.personTag.create({ data: { accountId, personId: p.id, tagId: tag.id } });
      return p.id;
    };
    const adv1 = users.adv1.id;
    const p = {
      both: await person('Ana', { ownerId: adv1, tagged: true }),
      filterOnly: await person('Beto', { ownerId: adv1, tagged: true }),
      fileOnly: await person('Carla', { ownerId: adv1 }),
      fileEmpty: await person('Dario', { ownerId: adv1 }),
      optedOut: await person('Eva', { ownerId: adv1, optedOutAt: new Date() }),
      ofAdv2: await person('Fede', { ownerId: users.adv2.id }),
    };
    const imp = await prisma.contactImport.create({ data: { accountId, fileName: 'cobros.csv', uploadedById: adv1, columns: ['telefono', 'saldo'], confirmedAt: new Date() } });
    const rowOf = (rowNumber: number, personId: string, saldo: string) => ({ accountId, importId: imp.id, rowNumber, personId, data: ['573000000000', saldo] });
    await prisma.contactImportRow.createMany({
      data: [
        rowOf(1, p.both, '100'),
        rowOf(2, p.fileOnly, '250'),
        rowOf(3, p.fileEmpty, ''),
        rowOf(4, p.optedOut, '70'),
        rowOf(5, p.ofAdv2, '999'),
        // Una fila rechazada al confirmar: sin persona, no cuenta.
        { accountId, importId: imp.id, rowNumber: 6, personId: null, data: ['abc', '5'] },
      ],
    });
    return { accountId, users, channelId: channel.id, tagId: tag.id, importId: imp.id, p };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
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
  });

  it('M8, M16, R26: filtros y archivo se suman sin repetir; cada quien recibe el valor de su fila, la reserva si la celda está vacía o si entra solo por filtro', async () => {
    const res = await sendNow(A, 'manager', draft(A)).expect(201);
    expect(res.body).toMatchObject({ status: 'SENDING', counters: { recipients: 5, pending: 5 } });
    const values = await valuesOf(res.body.id);
    expect(values).toEqual({
      [A.p.both]: '100', // está en el filtro y en el archivo: una sola fila, con el valor del archivo
      [A.p.filterOnly]: 'tu saldo', // solo por filtro: no tiene fila en el archivo
      [A.p.fileOnly]: '250',
      [A.p.fileEmpty]: 'tu saldo', // celda vacía
      [A.p.ofAdv2]: '999', // un gerente alcanza a todos
    });
    expect(await rowCount(res.body.id)).toBe(5);
    // La de baja queda fuera con su motivo; la fila rechazada no suma a nadie.
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: res.body.id } })).excluded).toEqual({ NO_IDENTIFIER: 0, OPTED_OUT: 1, BLOCKED: 0 });
  });

  it('la vista previa y lo que se crea dan los mismos números, con filtros, con archivo solo y con ambos', async () => {
    const cases: [Record<string, unknown>, number][] = [
      [{ filters: { tagIds: [A.tagId] }, importId: A.importId }, 5],
      [{ importId: A.importId }, 4],
      [{ filters: { tagIds: [A.tagId] } }, 2],
    ];
    for (const [audience, recipients] of cases) {
      const variables = 'importId' in audience ? COLUMN : { 'body.1': { kind: 'TEXT', text: 'hola' } };
      const pre = (await preview(A, 'manager', draft(A, { audience, variables })).expect(200)).body;
      expect(pre).toMatchObject({ missing: [], recipients });
      const made = (await sendNow(A, 'manager', draft(A, { audience, variables })).expect(201)).body;
      expect(made.counters.recipients).toBe(recipients);
      expect(await rowCount(made.id)).toBe(recipients);
    }
  });

  it('una persona que figura en dos filas del archivo recibe un solo mensaje, con la primera fila', async () => {
    const imp = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: 'repetidas.csv', uploadedById: A.users.owner.id, columns: ['telefono', 'saldo'], confirmedAt: new Date() } });
    await prisma.contactImportRow.createMany({
      data: [
        { accountId: A.accountId, importId: imp.id, rowNumber: 1, personId: A.p.both, data: ['x', 'primera'] },
        { accountId: A.accountId, importId: imp.id, rowNumber: 2, personId: A.p.both, data: ['x', 'segunda'] },
      ],
    });
    const made = (await sendNow(A, 'owner', draft(A, { audience: { importId: imp.id } })).expect(201)).body;
    expect(await valuesOf(made.id)).toEqual({ [A.p.both]: 'primera' });
  });

  it('M18, R1, R2: un asesor alcanza solo sus contactos aunque el archivo traiga otros, y solo usa sus propias cargas', async () => {
    const pre = (await preview(A, 'adv1', draft(A)).expect(200)).body;
    expect(pre).toMatchObject({ missing: [], recipients: 4, excluded: { OPTED_OUT: 1 } });
    const made = (await sendNow(A, 'adv1', draft(A)).expect(201)).body;
    const values = await valuesOf(made.id);
    expect(Object.keys(values).sort()).toEqual([A.p.both, A.p.filterOnly, A.p.fileOnly, A.p.fileEmpty].sort());
    expect(values[A.p.ofAdv2]).toBeUndefined();
    // La carga la subió adv1: otro asesor no la encuentra, ni para ver ni para crear; el gerente sí.
    for (const call of [preview, sendNow]) expect((await call(A, 'adv2', draft(A))).status).toBe(404);
    // Un asesor con los contactos del archivo que no son suyos: nada.
    const mineless = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: 'ajenos.csv', uploadedById: A.users.adv2.id, columns: ['telefono', 'saldo'], confirmedAt: new Date() } });
    await prisma.contactImportRow.create({ data: { accountId: A.accountId, importId: mineless.id, rowNumber: 1, personId: A.p.both, data: ['x', '1'] } });
    expect((await sendNow(A, 'adv2', draft(A, { audience: { importId: mineless.id } })).expect(422)).body.code).toBe('AUDIENCE_EMPTY');
  });

  it('otra cuenta no alcanza la carga ni sus filas', async () => {
    for (const call of [preview, sendNow]) expect((await call(B, 'owner', draft(B, { audience: { importId: A.importId } }))).status).toBe(404);
    expect((await sendNow(B, 'owner', draft(B)).expect(201)).body.counters.recipients).toBe(5);
    const own = await prisma.broadcastRecipient.findMany({ where: { accountId: B.accountId }, select: { personId: true } });
    expect(own.every((r) => Object.values(B.p).includes(r.personId))).toBe(true);
  });

  it('R8: sin confirmar, vencida (sin filas) o con columna que no existe no deja crear ni programar, aunque haya filtros que sí sirvan', async () => {
    const unconfirmed = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: 'sin-confirmar.csv', uploadedById: A.users.owner.id, columns: ['telefono', 'saldo'] } });
    await prisma.contactImportRow.create({ data: { accountId: A.accountId, importId: unconfirmed.id, rowNumber: 1, data: ['1', '2'] } });
    const expired = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: 'vencida.csv', uploadedById: A.users.owner.id, columns: ['telefono', 'saldo'], confirmedAt: new Date() } });
    const before = await prisma.broadcast.count({ where: { accountId: A.accountId } });
    for (const create of [sendNow, schedule]) {
      const sin = await create(A, 'owner', draft(A, { audience: { filters: { tagIds: [A.tagId] }, importId: unconfirmed.id } })).expect(422);
      expect(sin.body).toMatchObject({ code: 'NOT_READY', missing: ['AUDIENCE'] });
      const old = await create(A, 'owner', draft(A, { audience: { filters: { tagIds: [A.tagId] }, importId: expired.id } })).expect(422);
      expect(old.body.code).toBe('IMPORT_EXPIRED');
      expect((await create(A, 'owner', draft(A, { variables: { 'body.1': { kind: 'COLUMN', column: 'no_existe', fallback: 'x' } } })).expect(422)).body.message).toMatch(/no_existe/);
    }
    expect((await preview(A, 'owner', draft(A, { audience: { importId: expired.id } })).expect(422)).body.code).toBe('IMPORT_EXPIRED');
    expect((await preview(A, 'owner', draft(A, { audience: { importId: unconfirmed.id } })).expect(200)).body.missing).toEqual(['AUDIENCE']);
    expect(await prisma.broadcast.count({ where: { accountId: A.accountId } })).toBe(before);
  });

  it('R41, R24: una programada con una carga de más de 30 días conserva sus filas tras la limpieza y al llegar su hora sale con los valores del archivo', async () => {
    const made = (await schedule(A, 'manager', draft(A)).expect(201)).body;
    expect(made.status).toBe('SCHEDULED');
    expect(await rowCount(made.id)).toBe(0);
    const old = new Date(Date.now() - 45 * 86_400_000);
    await prisma.contactImportRow.updateMany({ where: { importId: A.importId }, data: { createdAt: old } });
    await app.get(BroadcastClockService).purgeImports(new Date(), { accountIds: [A.accountId] });
    expect(await prisma.contactImportRow.count({ where: { importId: A.importId } })).toBe(6);

    const launched = await app.get(BroadcastLifecycleService).launchScheduled(made.id, A.accountId);
    expect(launched).toMatchObject({ state: 'started', recipients: 5 });
    expect(await valuesOf(made.id)).toMatchObject({ [A.p.both]: '100', [A.p.filterOnly]: 'tu saldo', [A.p.fileEmpty]: 'tu saldo', [A.p.ofAdv2]: '999' });
    // Una sola fila por persona, aunque esté en el filtro y en el archivo.
    expect(await rowCount(made.id)).toBe(5);
  });

  it('R41: si las filas de la carga se pierden antes de la hora, la programada no sale a medias y no crea filas', async () => {
    const imp = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: 'se-pierde.csv', uploadedById: A.users.owner.id, columns: ['telefono', 'saldo'], confirmedAt: new Date() } });
    await prisma.contactImportRow.create({ data: { accountId: A.accountId, importId: imp.id, rowNumber: 1, personId: A.p.both, data: ['x', '5'] } });
    const made = (await schedule(A, 'owner', draft(A, { audience: { filters: { tagIds: [A.tagId] }, importId: imp.id } })).expect(201)).body;
    await prisma.contactImportRow.deleteMany({ where: { importId: imp.id } });
    const launched = await app.get(BroadcastLifecycleService).launchScheduled(made.id, A.accountId);
    expect(launched).toMatchObject({ state: 'not_ready', cause: 'OTHER' });
    expect(await rowCount(made.id)).toBe(0);
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: made.id } })).status).toBe('SCHEDULED');
  });
});
