/**
 * Carga de contactos desde un archivo (plan difusiones T16: M13, M15, M17, M18; R1, R6, R24, R25, R41) contra la base real.
 * Crea dos cuentas propias con sufijo único, con sus usuarios, y al terminar borra solo esas cuentas y esos usuarios, por id
 * (los contactos, etiquetas, cargas y difusiones cuelgan de las cuentas).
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
import { IMPORT_RATE_PER_MINUTE } from '../src/modules/broadcasts/import-rate.js';

type Who = 'owner' | 'manager' | 'adv1' | 'adv2' | 'noperm' | 'observer';
interface Fx {
  accountId: string;
  users: Record<Who, { id: string; token: string }>;
}

describe('Carga de contactos desde un archivo (T16, e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let A: Fx;
  let B: Fx;
  let passwordHash: string;
  let agencyId: string;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  const server = () => app.getHttpServer();
  const as = (fx: Fx, who: Who) => ({ authorization: `Bearer ${fx.users[who].token}`, 'x-account-id': fx.accountId });
  let counter = 0;
  /** Un teléfono nacional de 10 dígitos que solo usa esta corrida. */
  const phone = () => `3${suffix.slice(-5)}${String(++counter).padStart(4, '0')}`;
  const e164 = (national: string) => `57${national}`;
  const csv = (rows: string[][]) => rows.map((r) => r.join(',')).join('\n');

  const read = (fx: Fx, who: Who, body: string | Buffer, filename = 'clientes.csv') =>
    request(server()).post('/api/broadcasts/imports/read').set(as(fx, who)).attach('file', Buffer.isBuffer(body) ? body : Buffer.from(body), { filename, contentType: 'text/csv' });
  const confirm = (fx: Fx, who: Who, importId: string, body: Record<string, unknown> = { phoneColumn: 'Teléfono', nameColumn: 'Nombre' }) =>
    request(server()).post(`/api/broadcasts/imports/${importId}/confirm`).set(as(fx, who)).send(body);
  const upload = async (fx: Fx, who: Who, rows: string[][]) => (await read(fx, who, csv([['Nombre', 'Teléfono', 'Saldo'], ...rows])).expect(200)).body as { importId: string };

  async function makeUser(accountId: string, label: string, role: 'OWNER' | 'MANAGER' | 'ADVISOR' | 'VIEWER', canSendBroadcasts: boolean) {
    const user = await prisma.user.create({ data: { email: `carga-${label}-${suffix}-${userIds.length}@redzilla.test`, name: `Usuario ${label}`, passwordHash } });
    userIds.push(user.id);
    await prisma.membership.create({ data: { accountId, userId: user.id, role, canSendBroadcasts } });
    // Se firma el token directo: el inicio de sesión tiene límite de ritmo.
    return { id: user.id, token: await app.get(JwtService).signAsync({ sub: user.id }, { secret: env().JWT_ACCESS_SECRET, expiresIn: 600 }) };
  }

  /** La misma cuenta con un propietario nuevo: cada persona tiene su propio cupo de ritmo por minuto. */
  const solo = async (fx: Fx): Promise<Fx> => ({ accountId: fx.accountId, users: { ...fx.users, owner: await makeUser(fx.accountId, 'solo', 'OWNER', false) } });

  async function makeAccount(label: string): Promise<Fx> {
    const account = await prisma.account.create({ data: { agencyId, name: `Carga ${label}`, slug: `carga-${label}-${suffix}` } });
    accountIds.push(account.id);
    const roles: [Who, 'OWNER' | 'MANAGER' | 'ADVISOR' | 'VIEWER', boolean][] = [
      ['owner', 'OWNER', false],
      ['manager', 'MANAGER', true],
      ['adv1', 'ADVISOR', true],
      ['adv2', 'ADVISOR', true],
      ['noperm', 'ADVISOR', false],
      ['observer', 'VIEWER', true],
    ];
    const users = {} as Fx['users'];
    for (const [who, role, can] of roles) users[who] = await makeUser(account.id, who, role, can);
    return { accountId: account.id, users };
  }

  /** Un contacto que ya existe, con su teléfono guardado en la forma normal. */
  async function existing(fx: Fx, national: string, ownerId: string | null, name = 'Existente') {
    const p = await prisma.person.create({ data: { accountId: fx.accountId, name, ownerId } });
    await prisma.personIdentifier.create({ data: { accountId: fx.accountId, personId: p.id, type: 'PHONE', value: e164(national) } });
    return p.id;
  }
  const personByPhone = (fx: Fx, national: string) =>
    prisma.personIdentifier.findFirst({ where: { accountId: fx.accountId, type: 'PHONE', value: e164(national) }, select: { personId: true, person: { select: { ownerId: true, name: true } } } });
  const persons = (fx: Fx) => prisma.person.count({ where: { accountId: fx.accountId } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    passwordHash = template.passwordHash;
    agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    A = await makeAccount('a');
    B = await makeAccount('b');
  }, 60_000);

  afterAll(async () => {
    // Solo las cuentas y los usuarios de esta prueba, por id.
    await prisma.auditLog.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  }, 60_000);

  it('M13: 3 buenas, 1 sin teléfono y 1 repetida (escrita distinto): se leen 5 filas y se aceptan 3 con 2 rechazadas con su motivo', async () => {
    const p1 = phone();
    const p2 = phone();
    const p3 = phone();
    const spaced = `+57 ${p1.slice(0, 3)} ${p1.slice(3, 6)} ${p1.slice(6)}`;
    const body = (await read(A, 'owner', csv([['Nombre', 'Teléfono', 'Saldo'], ['Ana', p1, '10'], ['Beto', p2, '20'], ['Sin', '', '30'], ['Carla', p3, '40'], ['Repe', spaced, '50']])).expect(200)).body;
    expect(body).toMatchObject({ columns: ['Nombre', 'Teléfono', 'Saldo'], rows: 5, suggested: { phoneColumn: 'Teléfono', nameColumn: 'Nombre' } });
    expect(body.sample).toHaveLength(5);
    expect(body.fileName).toBe('clientes.csv');
    const before = await persons(A);

    const res = (await confirm(A, 'owner', body.importId).expect(200)).body;
    expect(res).toMatchObject({ importId: body.importId, accepted: 3, rejectedCount: 2, truncated: false, rejected: [{ row: 3, reason: 'NO_PHONE' }, { row: 5, reason: 'DUPLICATE' }] });
    expect(await persons(A)).toBe(before + 3);

    const imp = await prisma.contactImport.findFirstOrThrow({ where: { id: body.importId } });
    expect(imp).toMatchObject({ accountId: A.accountId, accepted: 3, rejected: 2, phoneColumn: 'Teléfono', nameColumn: 'Nombre', uploadedById: A.users.owner.id, tagId: res.tag.id });
    expect(imp.confirmedAt).toBeInstanceOf(Date);
    const rows = await prisma.contactImportRow.findMany({ where: { importId: body.importId }, orderBy: { rowNumber: 'asc' } });
    expect(rows.map((r) => !!r.personId)).toEqual([true, true, false, true, false]);
    expect(rows[0].data).toEqual({ Nombre: 'Ana', Teléfono: p1, Saldo: '10' });
    // Nuevos: a nombre de quien sube, con el nombre de la fila y la etiqueta de la carga.
    for (const [n, name] of [[p1, 'Ana'], [p2, 'Beto'], [p3, 'Carla']] as const) {
      const found = await personByPhone(A, n);
      expect(found?.person).toEqual({ ownerId: A.users.owner.id, name });
      expect(await prisma.personTag.count({ where: { accountId: A.accountId, personId: found!.personId, tagId: res.tag.id } })).toBe(1);
    }
    expect(await prisma.tag.count({ where: { id: res.tag.id, accountId: A.accountId } })).toBe(1);
  });

  it('M15: un teléfono que ya es contacto no se duplica y conserva su responsable; el nuevo queda a nombre de quien sube; los dos con la etiqueta', async () => {
    const known = phone();
    const fresh = phone();
    const knownId = await existing(A, known, A.users.adv2.id);
    const before = await persons(A);
    const { importId } = await upload(A, 'manager', [['Otro nombre', `${known.slice(0, 3)}-${known.slice(3, 6)}-${known.slice(6)}`, '1'], ['Nuevo', fresh, '2']]);
    const res = (await confirm(A, 'manager', importId).expect(200)).body;
    expect(res).toMatchObject({ accepted: 2, rejectedCount: 0, rejected: [] });
    expect(await persons(A)).toBe(before + 1);
    expect(await prisma.personIdentifier.count({ where: { accountId: A.accountId, value: e164(known) } })).toBe(1);
    expect((await personByPhone(A, known))?.person).toEqual({ ownerId: A.users.adv2.id, name: 'Existente' }); // ni dueño ni nombre cambian
    expect((await personByPhone(A, fresh))?.person.ownerId).toBe(A.users.manager.id);
    const tagged = await prisma.personTag.findMany({ where: { accountId: A.accountId, tagId: res.tag.id }, select: { personId: true } });
    expect(tagged.map((t) => t.personId)).toContain(knownId);
    expect(tagged).toHaveLength(2);
  });

  it('confirmar dos veces da el mismo resultado y no crea ni etiqueta de más ni audita dos veces', async () => {
    const { importId } = await upload(A, 'owner', [['Uno', phone(), '1'], ['Dos', '', '2'], ['Tres', 'no es un número', '3']]);
    const first = (await confirm(A, 'owner', importId).expect(200)).body;
    expect(first).toMatchObject({ accepted: 1, rejectedCount: 2, rejected: [{ row: 2, reason: 'NO_PHONE' }, { row: 3, reason: 'NOT_LOADED' }] });
    const before = { persons: await persons(A), tags: await prisma.tag.count({ where: { accountId: A.accountId } }), personTags: await prisma.personTag.count({ where: { accountId: A.accountId } }) };
    // La segunda vez ni mira las columnas que manda: vale la primera elección.
    const second = (await confirm(A, 'owner', importId, { phoneColumn: 'Saldo' }).expect(200)).body;
    expect(second).toEqual(first);
    expect({ persons: await persons(A), tags: await prisma.tag.count({ where: { accountId: A.accountId } }), personTags: await prisma.personTag.count({ where: { accountId: A.accountId } }) }).toEqual(before);
    expect(await prisma.auditLog.count({ where: { accountId: A.accountId, entity: 'ContactImport', entityId: importId } })).toBe(1);
  });

  it('dos confirmaciones a la vez no crean contactos de más ni dos etiquetas', async () => {
    const { importId } = await upload(A, 'owner', [['Uno', phone(), '1'], ['Dos', phone(), '2']]);
    const before = await persons(A);
    const [a, b] = await Promise.all([confirm(A, 'owner', importId), confirm(A, 'owner', importId)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.accepted).toBe(2);
    expect(b.body.accepted).toBe(2);
    expect(await persons(A)).toBe(before + 2);
    const imp = await prisma.contactImport.findFirstOrThrow({ where: { id: importId } });
    expect(await prisma.tag.count({ where: { accountId: A.accountId, id: imp.tagId! } })).toBe(1);
    expect(await prisma.tag.count({ where: { accountId: A.accountId, name: { contains: `#${importId.slice(-5)}` } } })).toBe(1);
  });

  it('M18: un asesor con el teléfono de un contacto que no ve recibe «no se pudo cargar», igual que con un teléfono inválido, y el contacto no cambia', async () => {
    const other = phone();
    const mine = phone();
    const unowned = phone();
    const otherId = await existing(A, other, A.users.adv2.id);
    await existing(A, mine, A.users.adv1.id);
    await existing(A, unowned, null);
    const { importId } = await upload(A, 'adv1', [['Ajeno', other, '1'], ['Inválido', 'abc', '2'], ['Mío', mine, '3'], ['SinDueño', unowned, '4'], ['Nuevo', phone(), '5']]);
    const res = (await confirm(A, 'adv1', importId).expect(200)).body;
    expect(res.accepted).toBe(2); // el suyo y el nuevo
    expect(res.rejected).toEqual([{ row: 1, reason: 'NOT_LOADED' }, { row: 2, reason: 'NOT_LOADED' }, { row: 4, reason: 'NOT_LOADED' }]);
    expect(await prisma.personTag.count({ where: { personId: otherId, tagId: res.tag.id } })).toBe(0);
    expect((await personByPhone(A, other))?.person.ownerId).toBe(A.users.adv2.id);
  });

  it('una carga de un asesor la usa solo él (y propietario, administrador o gerente); otro asesor no la encuentra', async () => {
    const other = phone();
    await existing(A, other, A.users.adv2.id);
    const { importId } = await upload(A, 'adv1', [['Ajeno', other, '1'], ['Nuevo', phone(), '2']]);
    await confirm(A, 'adv2', importId).expect(404);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).confirmedAt).toBeNull();
    // El gerente sí puede confirmarla; los contactos nuevos quedan a nombre de quien subió, y los ajenos al asesor siguen sin cargarse.
    const res = (await confirm(A, 'manager', importId).expect(200)).body;
    expect(res).toMatchObject({ accepted: 1, rejected: [{ row: 1, reason: 'NOT_LOADED' }] });
    const imp = await prisma.contactImport.findFirstOrThrow({ where: { id: importId }, include: { rows: { where: { personId: { not: null } }, select: { personId: true } } } });
    expect((await prisma.person.findFirstOrThrow({ where: { id: imp.rows[0].personId! } })).ownerId).toBe(A.users.adv1.id);
  });

  it('una carga de otra cuenta no se encuentra, y un mismo teléfono en otra cuenta no cuenta como contacto existente', async () => {
    const shared = phone();
    await existing(B, shared, B.users.adv1.id);
    const bBefore = await persons(B);
    const { importId } = await upload(A, 'owner', [['Ana', shared, '1']]);
    await confirm(B, 'owner', importId).expect(404);
    await request(server()).post(`/api/broadcasts/imports/${importId}/confirm`).set({ ...as(A, 'owner'), 'x-account-id': B.accountId }).send({ phoneColumn: 'Teléfono' }).expect(403);
    const res = (await confirm(A, 'owner', importId).expect(200)).body;
    expect(res.accepted).toBe(1);
    expect(await persons(B)).toBe(bBefore);
    expect(await prisma.personIdentifier.count({ where: { accountId: A.accountId, value: e164(shared) } })).toBe(1);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).accountId).toBe(A.accountId);
  });

  it('un confirmar con una columna que no existe se rechaza y no crea nada', async () => {
    const S = await solo(A);
    const { importId } = await upload(S, 'owner', [['Ana', phone(), '1']]);
    const before = await persons(A);
    expect((await confirm(S, 'owner', importId, { phoneColumn: 'Celular' }).expect(422)).body).toMatchObject({ code: 'COLUMN_NOT_FOUND' });
    expect((await confirm(S, 'owner', importId, { phoneColumn: 'Teléfono', nameColumn: 'Apodo' }).expect(422)).body).toMatchObject({ code: 'COLUMN_NOT_FOUND' });
    expect((await confirm(S, 'owner', importId, { phoneColumn: 'Teléfono', nameColumn: 'Teléfono' }).expect(422)).body).toMatchObject({ code: 'COLUMN_REPEATED' });
    await confirm(S, 'owner', importId, {}).expect(400);
    expect(await persons(A)).toBe(before);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).confirmedAt).toBeNull();
  });

  it('M17: la ruta corta en 5 MB al recibir: responde 413 con el código del lector y no guarda nada', async () => {
    const before = await prisma.contactImport.count({ where: { accountId: A.accountId } });
    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 'a');
    const res = await read(A, 'owner', big).expect(413);
    expect(res.body).toMatchObject({ code: 'FILE_TOO_LARGE' });
    expect(res.body.message).toContain('5 MB');
    expect(await prisma.contactImport.count({ where: { accountId: A.accountId } })).toBe(before);
  });

  it('M17: un archivo que no es .xlsx ni .csv, o vacío, o ausente, se rechaza con el código del lector y su mensaje', async () => {
    const before = await prisma.contactImport.count({ where: { accountId: A.accountId } });
    const pdf = await read(A, 'manager', Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200, 1)]), 'doc.pdf').expect(422);
    expect(pdf.body).toMatchObject({ code: 'FILE_TYPE_NOT_SUPPORTED' });
    expect(pdf.body.message).toMatch(/xlsx/);
    expect((await read(A, 'manager', 'solo,titulos\n').expect(422)).body).toMatchObject({ code: 'FILE_NO_DATA' });
    expect((await read(A, 'manager', Buffer.alloc(0)).expect(422)).body).toMatchObject({ code: 'FILE_EMPTY' });
    expect((await request(server()).post('/api/broadcasts/imports/read').set(as(A, 'manager')).expect(422)).body).toMatchObject({ code: 'FILE_EMPTY' });
    expect(await prisma.contactImport.count({ where: { accountId: A.accountId } })).toBe(before);
  });

  it('sin permiso de difusiones (asesor sin permiso, observador) responde 403 antes de leer nada', async () => {
    const before = await prisma.contactImport.count({ where: { accountId: A.accountId } });
    await read(A, 'noperm', 'Nombre,Teléfono\nAna,3001112233').expect(403);
    await read(A, 'observer', 'Nombre,Teléfono\nAna,3001112233').expect(403);
    const { importId } = await upload(A, 'owner', [['Ana', phone(), '1']]);
    await confirm(A, 'noperm', importId).expect(403);
    await confirm(A, 'observer', importId).expect(403);
    await request(server()).post('/api/broadcasts/imports/read').attach('file', Buffer.from('a,b\n1,2'), 'x.csv').expect(401);
    expect(await prisma.contactImport.count({ where: { accountId: A.accountId } })).toBe(before + 1);
  });

  it('R25: la lectura número N+1 en un minuto se rechaza por ritmo, y no afecta a otra persona', async () => {
    const heavy = await makeUser(A.accountId, 'ritmo', 'MANAGER', true);
    const fx: Fx = { accountId: A.accountId, users: { ...A.users, owner: heavy } };
    for (let i = 0; i < IMPORT_RATE_PER_MINUTE; i++) await read(fx, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(200);
    const res = await read(fx, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(429);
    expect(res.body).toMatchObject({ code: 'IMPORT_RATE_LIMITED' });
    expect(res.body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    await read(A, 'adv2', 'Nombre,Teléfono\nAna,3001112233').expect(200);
  });

  it('R25: la confirmación número N+1 en un minuto se rechaza por ritmo (aparte de las lecturas)', async () => {
    const heavy = await makeUser(A.accountId, 'ritmo2', 'MANAGER', true);
    const fx: Fx = { accountId: A.accountId, users: { ...A.users, owner: heavy } };
    const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1']]);
    for (let i = 0; i < IMPORT_RATE_PER_MINUTE; i++) await confirm(fx, 'owner', importId).expect(200);
    expect((await confirm(fx, 'owner', importId).expect(429)).body).toMatchObject({ code: 'IMPORT_RATE_LIMITED' });
  });

  it('R6/R25: confirmar queda auditado con cantidades y motivos, sin teléfonos ni nombres', async () => {
    const S = await solo(A);
    const p = phone();
    const { importId } = await upload(S, 'owner', [['Nombre Secreto', p, '1'], ['Otro', '', '2'], ['Repe', p, '3']]);
    await confirm(S, 'owner', importId).expect(200);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { accountId: A.accountId, entity: 'ContactImport', entityId: importId } });
    expect(log).toMatchObject({ action: 'contact_import.confirmed', actorId: S.users.owner.id });
    expect(log.diff).toMatchObject({ accepted: 1, rejected: 2, created: 1, reasons: { NO_PHONE: 1, DUPLICATE: 1, NOT_LOADED: 0 } });
    const text = JSON.stringify(log.diff);
    expect(text).not.toContain(p);
    expect(text).not.toContain('Secreto');
  });

  it('los títulos de columna peligrosos («__proto__», «constructor») se guardan como llaves propias y no tocan ningún prototipo', async () => {
    const S = await solo(A);
    const p = phone();
    const res = (await read(S, 'owner', csv([['Teléfono', '__proto__', 'constructor', 'toString'], [p, 'Pepe', 'x', 'y']])).expect(200)).body;
    expect(res.columns).toEqual(['Teléfono', '__proto__', 'constructor', 'toString']);
    const row = await prisma.contactImportRow.findFirstOrThrow({ where: { importId: res.importId } });
    const data = row.data as Record<string, string>;
    const stored = await prisma.$queryRaw<{ t: string }[]>`SELECT "data"::text AS t FROM "ContactImportRow" WHERE "id" = ${row.id}`;
    expect(stored[0].t).toContain('"__proto__"');
    expect(Object.getPrototypeOf(data)).toBe(Object.prototype);
    expect(Object.hasOwn(data, '__proto__')).toBe(true);
    expect(Object.keys(data).sort()).toEqual(['Teléfono', '__proto__', 'constructor', 'toString'].sort());
    expect(({} as Record<string, unknown>).constructor).toBe(Object);
    const done = (await confirm(S, 'owner', res.importId, { phoneColumn: 'Teléfono', nameColumn: '__proto__' }).expect(200)).body;
    expect(done.accepted).toBe(1);
    expect((await personByPhone(A, p))?.person.name).toBe('Pepe');
  });

  it('R24 con R41: las filas de más de 30 días se borran por el reloj; las de una carga que usa una difusión programada se conservan', async () => {
    const old = new Date(Date.now() - 31 * 86_400_000);
    const recent = new Date(Date.now() - 29 * 86_400_000);
    const mkImport = async (label: string, createdAt: Date) => {
      const imp = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: `${label}.csv`, uploadedById: A.users.owner.id, columns: ['Teléfono'], confirmedAt: createdAt, createdAt } });
      await prisma.contactImportRow.createMany({ data: [1, 2].map((rowNumber) => ({ accountId: A.accountId, importId: imp.id, rowNumber, data: { Teléfono: `${rowNumber}` }, createdAt })) });
      return imp.id;
    };
    const oldFree = await mkImport('vieja', old);
    const oldUsed = await mkImport('vieja-programada', old);
    const oldDraftOnly = await mkImport('vieja-cancelada', old);
    const fresh = await mkImport('reciente', recent);
    const channel = await prisma.channelConnection.create({ data: { accountId: A.accountId, type: 'WHATSAPP', name: 'canal-limpieza', externalId: `limpieza-${suffix}`, settings: { simulated: true } } });
    const mkBroadcast = (status: 'SCHEDULED' | 'CANCELED', importId: string) =>
      prisma.broadcast.create({ data: { accountId: A.accountId, name: `Limpieza ${status}`, channelId: channel.id, templateName: 'saludo', templateLanguage: 'es', audience: { importId }, status, scheduledAt: new Date(Date.now() + 86_400_000), createdById: A.users.owner.id } });
    await mkBroadcast('SCHEDULED', oldUsed);
    await mkBroadcast('CANCELED', oldDraftOnly); // una difusión que ya no está programada no retiene las filas
    await app.get(BroadcastClockService).runDue(new Date(), { accountIds: [A.accountId] });
    const rowsOf = (id: string) => prisma.contactImportRow.count({ where: { importId: id } });
    expect(await rowsOf(oldFree)).toBe(0);
    expect(await rowsOf(oldUsed)).toBe(2);
    expect(await rowsOf(oldDraftOnly)).toBe(0);
    expect(await rowsOf(fresh)).toBe(2);
    // La ficha de la carga se conserva (cantidades y etiqueta).
    expect(await prisma.contactImport.count({ where: { id: { in: [oldFree, oldUsed, oldDraftOnly, fresh] } } })).toBe(4);
    // Si la difusión programada se cancela, a la siguiente vuelta ya se limpian.
    await prisma.broadcast.updateMany({ where: { accountId: A.accountId, status: 'SCHEDULED', audience: { path: ['importId'], equals: oldUsed } }, data: { status: 'CANCELED' } });
    await app.get(BroadcastClockService).runDue(new Date(), { accountIds: [A.accountId] });
    expect(await rowsOf(oldUsed)).toBe(0);
  });
});
