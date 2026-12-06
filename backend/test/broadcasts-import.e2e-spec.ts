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
import { IMPORT_RATE_PER_MINUTE, MAX_PENDING_IMPORTS } from '../src/modules/broadcasts/import-rate.js';
import { importTagName } from '../src/modules/broadcasts/imports.service.js';
import { IdentityService } from '../src/modules/identity/identity.service.js';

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
    // Los valores van por posición (los títulos viven una sola vez en `ContactImport.columns`).
    expect(rows[0].data).toEqual(['Ana', p1, '10']);
    expect(imp.columns).toEqual(['Nombre', 'Teléfono', 'Saldo']);
    expect(res).toMatchObject({ phoneColumn: 'Teléfono', nameColumn: 'Nombre' });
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

  it('T2: importContacts se puede repetir contra la base real: las mismas filas y la misma etiqueta dos veces no lanzan ni duplican contactos ni etiquetas de contacto', async () => {
    const identity = app.get(IdentityService);
    const tag = await prisma.tag.create({ data: { accountId: A.accountId, name: `Repetible ${suffix}-${++counter}` } });
    const [p1, p2] = [phone(), phone()];
    const rows = [{ phone: p1, name: 'Uno' }, { phone: p2, name: 'Dos' }, { phone: '' }];
    const opts = { ownerId: A.users.owner.id, tagId: tag.id };
    const first = await identity.importContacts(A.accountId, rows, opts);
    const afterFirst = { persons: await persons(A), tagged: await prisma.personTag.count({ where: { tagId: tag.id } }) };
    const second = await identity.importContacts(A.accountId, rows, opts); // no lanza P2002
    expect(afterFirst.tagged).toBe(2);
    expect({ persons: await persons(A), tagged: await prisma.personTag.count({ where: { tagId: tag.id } }) }).toEqual(afterFirst);
    expect(first.results.map((r) => [r.created, r.reason])).toEqual([[true, undefined], [true, undefined], [false, 'NO_PHONE']]);
    expect(second.results.map((r) => [r.created, r.reason])).toEqual([[false, undefined], [false, undefined], [false, 'NO_PHONE']]);
    expect(second.results.map((r) => r.personId)).toEqual(first.results.map((r) => r.personId));
  });

  it('T2: si confirmar cae DESPUÉS de importContacts, la carga no queda confirmada; al reintentar termina bien sin duplicar contactos, etiqueta ni auditoría', async () => {
    const S = await solo(A);
    const [p1, p2] = [phone(), phone()];
    const { importId } = await upload(S, 'owner', [['Ana', p1, '1'], ['Beto', p2, '2']]);
    const before = await persons(A);
    const identity = app.get(IdentityService);
    const real = identity.importContacts.bind(identity);
    const spy = vi.spyOn(identity, 'importContacts').mockImplementationOnce(async (...args) => {
      await real(...args); // los contactos y su etiqueta ya quedaron escritos (fuera de la transacción de la carga)...
      throw new Error('cae justo después de importar');
    });
    try {
      await confirm(S, 'owner', importId).expect(500);
    } finally {
      spy.mockRestore();
    }
    // ...pero la carga no quedó confirmada ni auditada, y sus filas no apuntan a nadie.
    expect(await persons(A)).toBe(before + 2);
    const mid = await prisma.contactImport.findFirstOrThrow({ where: { id: importId } });
    expect([mid.confirmedAt, mid.accepted]).toEqual([null, 0]);
    expect(await prisma.contactImportRow.count({ where: { importId, personId: { not: null } } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { accountId: A.accountId, entity: 'ContactImport', entityId: importId } })).toBe(0);
    const tagsMid = await prisma.tag.count({ where: { accountId: A.accountId, name: { contains: `#${importId.slice(-5)}` } } });
    // Reintento: termina bien.
    const res = (await confirm(S, 'owner', importId).expect(200)).body;
    expect(res).toMatchObject({ accepted: 2, rejectedCount: 0 });
    expect(await persons(A)).toBe(before + 2); // ningún contacto de más
    expect(tagsMid).toBeLessThanOrEqual(1);
    expect(await prisma.tag.count({ where: { accountId: A.accountId, name: { contains: `#${importId.slice(-5)}` } } })).toBe(1);
    expect(await prisma.personTag.count({ where: { accountId: A.accountId, tagId: res.tag.id } })).toBe(2);
    expect(await prisma.auditLog.count({ where: { accountId: A.accountId, entity: 'ContactImport', entityId: importId } })).toBe(1);
    expect(await prisma.contactImportRow.count({ where: { importId, personId: { not: null } } })).toBe(2);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).confirmedAt).not.toBeNull();
  });

  it('dos confirmaciones a la vez con columnas distintas: gana una sola, la otra devuelve lo guardado y no se mezclan personas', async () => {
    const S = await solo(A);
    const [a1, a2, b1, b2] = [phone(), phone(), phone(), phone()];
    const { importId } = (await read(S, 'owner', csv([['Teléfono', 'Teléfono2'], [a1, b1], [a2, b2]])).expect(200)).body;
    const before = await persons(A);
    const [x, y] = await Promise.all([confirm(S, 'owner', importId, { phoneColumn: 'Teléfono' }), confirm(S, 'owner', importId, { phoneColumn: 'Teléfono2' })]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(x.body).toEqual(y.body);
    expect(x.body.accepted).toBe(2);
    expect(await persons(A)).toBe(before + 2); // solo las de la columna ganadora
    const imp = await prisma.contactImport.findFirstOrThrow({ where: { id: importId } });
    expect(imp.phoneColumn).toBe(x.body.phoneColumn);
    const rows = await prisma.contactImportRow.findMany({ where: { importId }, orderBy: { rowNumber: 'asc' } });
    const winner = x.body.phoneColumn === 'Teléfono' ? [a1, a2] : [b1, b2];
    for (const [i, r] of rows.entries()) expect((await prisma.personIdentifier.findFirstOrThrow({ where: { accountId: A.accountId, personId: r.personId! } })).value).toBe(e164(winner[i]));
    expect(await prisma.tag.count({ where: { accountId: A.accountId, name: { contains: `#${importId.slice(-5)}` } } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { accountId: A.accountId, entity: 'ContactImport', entityId: importId } })).toBe(1);
  });

  it('si ya existe la etiqueta de la carga (un intento anterior cayó antes de guardarla), se reutiliza y la carga se confirma', async () => {
    const S = await solo(A);
    const { importId } = await upload(S, 'owner', [['Ana', phone(), '1']]);
    const imp = await prisma.contactImport.findFirstOrThrow({ where: { id: importId } });
    const orphan = await prisma.tag.create({ data: { accountId: A.accountId, name: importTagName(imp) } });
    const res = (await confirm(S, 'owner', importId).expect(200)).body;
    expect(res.tag.id).toBe(orphan.id);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).tagId).toBe(orphan.id);
  });

  it('no emite lead.tagged por la carga y avisa contact.created de cada contacto nuevo', async () => {
    const S = await solo(A);
    const known = phone();
    await existing(A, known, null);
    const { importId } = await upload(S, 'owner', [['A', phone(), '1'], ['B', phone(), '2'], ['C', known, '3']]);
    const since = new Date();
    await confirm(S, 'owner', importId).expect(200);
    expect(await prisma.domainEvent.count({ where: { accountId: A.accountId, type: 'lead.tagged', occurredAt: { gte: since } } })).toBe(0);
    expect(await prisma.domainEvent.count({ where: { accountId: A.accountId, type: 'contact.created', occurredAt: { gte: since } } })).toBe(2);
  });

  it('teléfonos de Excel: 3001234567.0 casa con el contacto existente; notación científica; texto con letras es NOT_LOADED; repetido tras limpiar es DUPLICATE', async () => {
    const S = await solo(A);
    const known = phone();
    const knownId = await existing(A, known, S.users.owner.id);
    const fresh = phone();
    const sci = `${fresh.slice(0, 1)}.${fresh.slice(1)}E9`;
    const { importId } = await upload(S, 'owner', [
      ['Decimal', `${known}.0`, '1'],
      ['Con extensión', `${phone()} ext 12`, '2'],
      ['Científica', sci, '3'],
      ['Repetida tras limpiar', `+57 ${known.slice(0, 3)} ${known.slice(3, 6)} ${known.slice(6)}`, '4'],
      ['Decimal real', `${phone()}.5`, '5'],
    ]);
    const res = (await confirm(S, 'owner', importId).expect(200)).body;
    expect(res).toMatchObject({ accepted: 2, rejected: [{ row: 2, reason: 'NOT_LOADED' }, { row: 4, reason: 'DUPLICATE' }, { row: 5, reason: 'NOT_LOADED' }] });
    const first = await prisma.contactImportRow.findFirstOrThrow({ where: { importId, rowNumber: 1 } });
    expect(first.personId).toBe(knownId);
    expect(await personByPhone(A, fresh)).not.toBeNull();
  });

  it('más de 500 rechazadas: la lista se corta en 500 con el total exacto, y reconfirmar da los mismos motivos fila por fila', async () => {
    const S = await solo(A);
    const reasons = ['', 'abc', phone()];
    const lines = [['Nombre', 'Teléfono']];
    const same = phone();
    lines.push(['Buena', same]);
    for (let i = 0; i < 600; i++) lines.push(['x', i % 3 === 0 ? '' : i % 3 === 1 ? 'abc' : same]);
    void reasons;
    const { importId } = (await read(S, 'owner', csv(lines)).expect(200)).body;
    const first = (await confirm(S, 'owner', importId).expect(200)).body;
    expect(first).toMatchObject({ accepted: 1, rejectedCount: 600, truncated: true });
    expect(first.rejected).toHaveLength(500);
    expect(first.rejected.map((r: { reason: string }) => r.reason).slice(0, 3)).toEqual(['NO_PHONE', 'NOT_LOADED', 'DUPLICATE']);
    const second = (await confirm(S, 'owner', importId).expect(200)).body;
    expect(second.rejected).toEqual(first.rejected);
    expect(second).toEqual(first);
  });

  it('el caso de ataque: 200 títulos de 1 000 caracteres y 5 000 filas casi vacías se guardan acotados (títulos de 120, valores por posición)', async () => {
    const S = await solo(A);
    const titles = Array.from({ length: 200 }, () => 'x'.repeat(1000));
    titles[0] = 'Teléfono';
    const lines = [titles.join(',')];
    for (let i = 0; i < 5000; i++) lines.push(`${i === 0 ? phone() : ''}${','.repeat(198)},${i}`);
    const res = (await read(S, 'owner', Buffer.from(lines.join('\n'))).expect(200)).body;
    expect(res.rows).toBe(5000);
    expect(res.columns).toHaveLength(200);
    expect(new Set(res.columns).size).toBe(200);
    expect(Math.max(...res.columns.map((c: string) => c.length))).toBeLessThanOrEqual(120);
    const size = await prisma.$queryRaw<{ total: bigint }[]>`SELECT COALESCE(SUM(LENGTH("data"::text)), 0) AS total FROM "ContactImportRow" WHERE "importId" = ${res.importId}`;
    expect(Number(size[0].total)).toBeLessThan(5 * 1024 * 1024); // antes: cada fila repetía los 200 títulos (cientos de MB)
    const one = await prisma.contactImportRow.findFirstOrThrow({ where: { importId: res.importId, rowNumber: 1 } });
    expect(Array.isArray(one.data)).toBe(true);
    expect((one.data as string[]).length).toBe(200);
  }, 60_000);

  it('confirmar una carga cuyas filas ya se borraron da 422 IMPORT_EXPIRED, sin crear etiqueta ni marcarla confirmada', async () => {
    const S = await solo(A);
    const { importId } = await upload(S, 'owner', [['Ana', phone(), '1']]);
    await prisma.contactImportRow.deleteMany({ where: { importId } });
    const tags = await prisma.tag.count({ where: { accountId: A.accountId } });
    const res = (await confirm(S, 'owner', importId).expect(422)).body;
    expect(res).toMatchObject({ code: 'IMPORT_EXPIRED' });
    expect(res.message).toContain('venció');
    expect(await prisma.tag.count({ where: { accountId: A.accountId } })).toBe(tags);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).confirmedAt).toBeNull();
  });

  it('si quien subió la carga ya no es miembro activo, confirmar da 422 y no crea contactos a su nombre', async () => {
    const gone = await makeUser(A.accountId, 'gone', 'ADVISOR', true);
    const fx: Fx = { accountId: A.accountId, users: { ...A.users, adv1: gone } };
    const { importId } = await upload(fx, 'adv1', [['Ana', phone(), '1']]);
    await prisma.membership.updateMany({ where: { accountId: A.accountId, userId: gone.id }, data: { isActive: false } });
    const before = await persons(A);
    const res = (await confirm(A, 'manager', importId).expect(422)).body;
    expect(res).toMatchObject({ code: 'IMPORT_UPLOADER_GONE' });
    expect(await persons(A)).toBe(before);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).confirmedAt).toBeNull();
  });

  it('el 429 por ritmo se decide antes de recibir el cuerpo, y con muchas cargas sin terminar también', async () => {
    const heavy = await makeUser(A.accountId, 'ritmo3', 'MANAGER', true);
    const fx: Fx = { accountId: A.accountId, users: { ...A.users, owner: heavy } };
    for (let i = 0; i < 10; i++) await read(fx, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(200);
    // Un cuerpo de 6 MB tras agotar el cupo: gana el 429 (no el 413 del tope de tamaño): el guarda corre antes de recibirlo.
    // El servidor contesta sin leer el cuerpo: según el momento, el cliente recibe el 429 o ve la conexión cerrada.
    const refused = await read(fx, 'owner', Buffer.alloc(6 * 1024 * 1024, 'a')).then((r) => r, (e: { code?: string }) => e);
    if ('status' in refused) expect([refused.status, refused.body.code]).toEqual([429, 'IMPORT_RATE_LIMITED']);
    else expect(refused.code).toBe('ECONNRESET');

    const pending = await makeUser(A.accountId, 'pendientes', 'MANAGER', true);
    expect(MAX_PENDING_IMPORTS).toBe(20); // contrato: 20 cargas sin confirmar por persona
    await prisma.contactImport.createMany({ data: Array.from({ length: 19 }, (_, i) => ({ accountId: A.accountId, fileName: `p${i}.csv`, uploadedById: pending.id, columns: ['Teléfono'] })) });
    const fp: Fx = { accountId: A.accountId, users: { ...A.users, owner: pending } };
    await read(fp, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(200); // la número 20 todavía entra
    const res = (await read(fp, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(429)).body;
    expect(res).toMatchObject({ code: 'IMPORT_TOO_MANY_PENDING' });
    expect(res.message).toBe('Tienes muchos archivos subidos sin terminar. Se liberan solos en un día; si necesitas subir ya, avisa a soporte.');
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

  describe('descartar una carga sin confirmar (DELETE /broadcasts/imports/:id)', () => {
    const discard = (fx: Fx, who: Who, importId: string) => request(server()).delete(`/api/broadcasts/imports/${importId}`).set(as(fx, who));

    it('borra la carga y sus filas, deja auditoría sin datos personales y una segunda llamada da 404 (idempotente)', async () => {
      const fx = await solo(A);
      const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1'], ['Beto', phone(), '2']]);
      expect(await prisma.contactImportRow.count({ where: { importId } })).toBe(2);
      const personsBefore = await persons(A);
      await discard(fx, 'owner', importId).expect(204);
      expect(await prisma.contactImport.count({ where: { id: importId } })).toBe(0);
      expect(await prisma.contactImportRow.count({ where: { importId } })).toBe(0);
      expect(await persons(A)).toBe(personsBefore);
      const logs = await prisma.auditLog.findMany({ where: { accountId: A.accountId, action: 'contact_import.discarded', entityId: importId } });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ actorId: fx.users.owner.id, entity: 'ContactImport' });
      expect(JSON.stringify(logs[0].diff)).not.toMatch(/Ana|Beto|clientes\.csv/);
      const again = await discard(fx, 'owner', importId).expect(404);
      expect(again.body.message).toBe('Carga no encontrada');
      expect(await prisma.auditLog.count({ where: { accountId: A.accountId, action: 'contact_import.discarded', entityId: importId } })).toBe(1);
    });

    it('una carga confirmada no se borra: 409 IMPORT_ALREADY_CONFIRMED, y sus filas y contactos siguen', async () => {
      const fx = await solo(A);
      const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1']]);
      await confirm(fx, 'owner', importId).expect(200);
      const res = await discard(fx, 'owner', importId).expect(409);
      expect(res.body.code).toBe('IMPORT_ALREADY_CONFIRMED');
      expect((await prisma.contactImport.findFirstOrThrow({ where: { id: importId } })).confirmedAt).not.toBeNull();
      expect(await prisma.contactImportRow.count({ where: { importId, personId: { not: null } } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: 'contact_import.discarded', entityId: importId } })).toBe(0);
    });

    it('libera lugar del tope de cargas sin terminar', async () => {
      const heavy = await makeUser(A.accountId, 'descarta-tope', 'MANAGER', true);
      const fx: Fx = { accountId: A.accountId, users: { ...A.users, owner: heavy } };
      await prisma.contactImport.createMany({ data: Array.from({ length: MAX_PENDING_IMPORTS - 1 }, (_, i) => ({ accountId: A.accountId, fileName: `p${i}.csv`, uploadedById: heavy.id, columns: ['Teléfono'] })) });
      const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1']]); // la número 20
      const full = await read(fx, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(429);
      expect(full.body.code).toBe('IMPORT_TOO_MANY_PENDING');
      await discard(fx, 'owner', importId).expect(204);
      await read(fx, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(200);
    });

    it('misma visibilidad que confirmar: otra cuenta y otro asesor reciben 404 y no borran nada; el gerente sí puede', async () => {
      const { importId } = await upload(A, 'adv1', [['Ana', phone(), '1']]);
      await discard(B, 'owner', importId).expect(404);
      await request(server()).delete(`/api/broadcasts/imports/${importId}`).set({ ...as(A, 'owner'), 'x-account-id': B.accountId }).expect(403);
      const res = await discard(A, 'adv2', importId).expect(404);
      expect(res.body.message).toBe('Carga no encontrada');
      expect(await prisma.contactImport.count({ where: { id: importId } })).toBe(1);
      expect(await prisma.contactImportRow.count({ where: { importId } })).toBe(1);
      await discard(A, 'manager', importId).expect(204);
      expect(await prisma.contactImport.count({ where: { id: importId } })).toBe(0);
    });

    it('sin permiso de difusiones (asesor sin permiso, observador) responde 403 y no borra', async () => {
      const fx = await solo(A);
      const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1']]);
      await discard(fx, 'noperm', importId).expect(403);
      await discard(fx, 'observer', importId).expect(403);
      expect(await prisma.contactImport.count({ where: { id: importId } })).toBe(1);
    });

    it('P3: el descarte pasa por el mismo guarda de ritmo que confirmar: el 11.º en un minuto da 429 IMPORT_RATE_LIMITED, y no abre transacción ni borra', async () => {
      const heavy = await makeUser(A.accountId, 'descarta-ritmo', 'MANAGER', true);
      const fx: Fx = { accountId: A.accountId, users: { ...A.users, owner: heavy } };
      const ids: string[] = [];
      for (let i = 0; i < IMPORT_RATE_PER_MINUTE + 1; i++) ids.push((await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: `d${i}.csv`, uploadedById: heavy.id, columns: ['Teléfono'] }, select: { id: true } })).id);
      expect(IMPORT_RATE_PER_MINUTE).toBe(10);
      for (let i = 0; i < 10; i++) await discard(fx, 'owner', ids[i]).expect(204);
      const res = await discard(fx, 'owner', ids[10]).expect(429);
      expect(res.body).toMatchObject({ code: 'IMPORT_RATE_LIMITED' });
      expect(res.body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
      expect(await prisma.contactImport.count({ where: { id: ids[10] } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: 'contact_import.discarded', entityId: ids[10] } })).toBe(0);
      // Otra persona tiene su propio cupo.
      const { importId } = await upload(A, 'adv2', [['Ana', phone(), '1']]);
      await discard(A, 'adv2', importId).expect(204);
    });

    it('P3: sin permiso de difusiones el descarte da 403 sin gastar el cupo de ritmo', async () => {
      const fx = await solo(A);
      const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1']]);
      for (let i = 0; i < IMPORT_RATE_PER_MINUTE + 2; i++) await discard(fx, 'noperm', importId).expect(403);
      await discard(fx, 'owner', importId).expect(204);
    });

    it('P4: si la carga se está confirmando (candado tomado) el descarte no espera: 409 IMPORT_BUSY_CONFIRMING y no borra nada; al soltar el candado sí se descarta', async () => {
      const fx = await solo(A);
      const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1']]);
      let release!: () => void;
      const hold = new Promise<void>((r) => (release = r));
      let taken!: () => void;
      const holding = new Promise<void>((r) => (taken = r));
      // La misma llave que usa la confirmación (7016, hash del id), tomada desde otra conexión.
      const tx = prisma.$transaction(
        async (t) => {
          await t.$executeRaw`SELECT pg_advisory_xact_lock(7016::int, hashtext(${importId}))`;
          taken();
          await hold;
        },
        { timeout: 30_000 },
      );
      try {
        await holding;
        const started = Date.now();
        const res = await discard(fx, 'owner', importId).expect(409);
        expect(res.body.code).toBe('IMPORT_BUSY_CONFIRMING');
        expect(Date.now() - started).toBeLessThan(3000); // no esperó al candado
        expect(await prisma.contactImport.count({ where: { id: importId } })).toBe(1);
        expect(await prisma.contactImportRow.count({ where: { importId } })).toBe(1);
        expect(await prisma.auditLog.count({ where: { action: 'contact_import.discarded', entityId: importId } })).toBe(0);
      } finally {
        release();
        await tx;
      }
      await discard(fx, 'owner', importId).expect(204);
    });

    it('descartar y confirmar a la vez no se cruzan: o se confirma (y el descarte da 409) o se descarta (y la confirmación da 404), nunca queda a medias', async () => {
      const fx = await solo(A);
      for (let i = 0; i < 3; i++) {
        const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1'], ['Beto', phone(), '2']]);
        const [c, d] = await Promise.all([confirm(fx, 'owner', importId), discard(fx, 'owner', importId)]);
        if (c.status === 200) {
          expect(d.status).toBe(409); // ya confirmada, o la confirmación tenía la carga en ese momento (IMPORT_BUSY_CONFIRMING)
          expect(['IMPORT_ALREADY_CONFIRMED', 'IMPORT_BUSY_CONFIRMING']).toContain(d.body.code);
          expect(await prisma.contactImport.count({ where: { id: importId, confirmedAt: { not: null } } })).toBe(1);
          expect(await prisma.contactImportRow.count({ where: { importId } })).toBe(2);
        } else {
          expect([c.status, d.status]).toEqual([404, 204]);
          expect(await prisma.contactImport.count({ where: { id: importId } })).toBe(0);
          expect(await prisma.contactImportRow.count({ where: { importId } })).toBe(0);
        }
      }
    });
  });

  describe('orden de los guardas: cuenta, permiso y ritmo se deciden antes del servicio (leer, confirmar y descartar)', () => {
    const ghost = 'cmnoexiste000000000000000';
    const routes: [string, (fx: Fx, who: Who, headers?: Record<string, string>) => request.Test][] = [
      ['leer', (fx, who, h) => request(server()).post('/api/broadcasts/imports/read').set({ ...as(fx, who), ...h }).attach('file', Buffer.from('Nombre,Teléfono\nAna,3001112233'), { filename: 'x.csv', contentType: 'text/csv' })],
      ['confirmar', (fx, who, h) => request(server()).post(`/api/broadcasts/imports/${ghost}/confirm`).set({ ...as(fx, who), ...h }).send({ phoneColumn: 'Teléfono' })],
      ['descartar', (fx, who, h) => request(server()).delete(`/api/broadcasts/imports/${ghost}`).set({ ...as(fx, who), ...h })],
    ];

    it.each(routes)('%s: sin permiso responde 403 siempre, nunca 429 (el permiso se mira antes que el ritmo)', async (_name, call) => {
      for (let i = 0; i < IMPORT_RATE_PER_MINUTE + 2; i++) await call(A, 'noperm').expect(403);
      for (let i = 0; i < IMPORT_RATE_PER_MINUTE + 2; i++) await call(A, 'observer').expect(403);
    });

    it.each(routes)('%s: pedir otra cuenta responde 403 siempre, nunca 429 (la cuenta se mira antes que el ritmo)', async (_name, call) => {
      const fx = await solo(A);
      for (let i = 0; i < IMPORT_RATE_PER_MINUTE + 2; i++) await call(fx, 'owner', { 'x-account-id': B.accountId }).expect(403);
    });

    it.each([routes[1], routes[2]])('%s: con el cupo gastado el 429 llega antes que el 404 del servicio', async (_name, call) => {
      const heavy = await makeUser(A.accountId, 'orden', 'MANAGER', true);
      const fx: Fx = { accountId: A.accountId, users: { ...A.users, owner: heavy } };
      for (let i = 0; i < IMPORT_RATE_PER_MINUTE; i++) await call(fx, 'owner').expect(404);
      expect((await call(fx, 'owner').expect(429)).body.code).toBe('IMPORT_RATE_LIMITED');
    });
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
    for (let i = 0; i < 10; i++) await read(fx, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(200);
    const res = await read(fx, 'owner', 'Nombre,Teléfono\nAna,3001112233').expect(429);
    expect(res.body).toMatchObject({ code: 'IMPORT_RATE_LIMITED' });
    expect(res.body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    await read(A, 'adv2', 'Nombre,Teléfono\nAna,3001112233').expect(200);
  });

  it('R25: la confirmación número N+1 en un minuto se rechaza por ritmo (aparte de las lecturas)', async () => {
    const heavy = await makeUser(A.accountId, 'ritmo2', 'MANAGER', true);
    const fx: Fx = { accountId: A.accountId, users: { ...A.users, owner: heavy } };
    const { importId } = await upload(fx, 'owner', [['Ana', phone(), '1']]);
    for (let i = 0; i < 10; i++) await confirm(fx, 'owner', importId).expect(200);
    expect((await confirm(fx, 'owner', importId).expect(429)).body).toMatchObject({ code: 'IMPORT_RATE_LIMITED' });
  });

  it('R6/R25: confirmar queda auditado con cantidades y motivos, sin teléfonos ni nombres', async () => {
    const S = await solo(A);
    const p = phone();
    const { importId } = await upload(S, 'owner', [['Nombre Secreto', p, '1'], ['Otro', '', '2'], ['Repe', p, '3']]);
    await confirm(S, 'owner', importId).expect(200);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { accountId: A.accountId, entity: 'ContactImport', entityId: importId } });
    expect(log).toMatchObject({ action: 'contact_import.confirmed', actorId: S.users.owner.id });
    expect(log.diff).toMatchObject({ accepted: 1, rejected: 2, reasons: { NO_PHONE: 1, DUPLICATE: 1, NOT_LOADED: 0 } });
    const text = JSON.stringify(log.diff);
    expect(text).not.toContain(p);
    expect(text).not.toContain('Secreto');
  });

  it('los títulos de columna peligrosos («__proto__», «constructor») no se usan como llaves: los valores se guardan por posición', async () => {
    const S = await solo(A);
    const p = phone();
    const res = (await read(S, 'owner', csv([['Teléfono', '__proto__', 'constructor', 'toString'], [p, 'Pepe', 'x', 'y']])).expect(200)).body;
    expect(res.columns).toEqual(['Teléfono', '__proto__', 'constructor', 'toString']);
    const row = await prisma.contactImportRow.findFirstOrThrow({ where: { importId: res.importId } });
    // Los valores van en un arreglo por posición: ningún título se usa como llave de nada.
    expect(row.data).toEqual([p, 'Pepe', 'x', 'y']);
    expect((await prisma.contactImport.findFirstOrThrow({ where: { id: res.importId } })).columns).toEqual(['Teléfono', '__proto__', 'constructor', 'toString']);
    expect(({} as Record<string, unknown>).constructor).toBe(Object);
    const done = (await confirm(S, 'owner', res.importId, { phoneColumn: 'Teléfono', nameColumn: '__proto__' }).expect(200)).body;
    expect(done.accepted).toBe(1);
    expect((await personByPhone(A, p))?.person.name).toBe('Pepe');
  });

  it('R24 con R41: las filas confirmadas de más de 30 días se borran; las de una carga que usa una difusión programada se conservan; las cargas NUNCA confirmadas de más de 24 horas se borran enteras (23 h no, 25 h sí)', async () => {
    const old = new Date(Date.now() - 31 * 86_400_000);
    const recent = new Date(Date.now() - 29 * 86_400_000);
    const h23 = new Date(Date.now() - 23 * 3_600_000);
    const h25 = new Date(Date.now() - 25 * 3_600_000);
    const mkImport = async (label: string, createdAt: Date, confirmed = true) => {
      const imp = await prisma.contactImport.create({ data: { accountId: A.accountId, fileName: `${label}.csv`, uploadedById: A.users.owner.id, columns: ['Teléfono'], confirmedAt: confirmed ? createdAt : null, createdAt } });
      await prisma.contactImportRow.createMany({ data: [1, 2].map((rowNumber) => ({ accountId: A.accountId, importId: imp.id, rowNumber, data: [`${rowNumber}`], createdAt })) });
      return imp.id;
    };
    const oldFree = await mkImport('vieja', old);
    const oldUsed = await mkImport('vieja-programada', old);
    const oldCanceled = await mkImport('vieja-cancelada', old);
    const oldUnconfirmed = await mkImport('vieja-sin-confirmar', old, false);
    const h25Unconfirmed = await mkImport('25h-sin-confirmar', h25, false);
    const oldUnconfirmedUsed = await mkImport('vieja-sin-confirmar-programada', old, false);
    const fresh = await mkImport('reciente', recent);
    const h25Confirmed = await mkImport('25h-confirmada', h25); // una confirmada de 25 h no se toca
    const freshUnconfirmed = await mkImport('23h-sin-confirmar', h23, false);
    const channel = await prisma.channelConnection.create({ data: { accountId: A.accountId, type: 'WHATSAPP', name: 'canal-limpieza', externalId: `limpieza-${suffix}`, settings: { simulated: true } } });
    const mkBroadcast = (status: 'SCHEDULED' | 'CANCELED', importId: string) =>
      prisma.broadcast.create({ data: { accountId: A.accountId, name: `Limpieza ${status}`, channelId: channel.id, templateName: 'saludo', templateLanguage: 'es', audience: { importId }, status, scheduledAt: new Date(Date.now() + 86_400_000), createdById: A.users.owner.id } });
    await mkBroadcast('SCHEDULED', oldUsed);
    await mkBroadcast('SCHEDULED', oldUnconfirmedUsed);
    await mkBroadcast('CANCELED', oldCanceled); // una difusión que ya no está programada no retiene las filas
    const clock = app.get(BroadcastClockService);
    await clock.purgeImports(new Date(), { accountIds: [A.accountId] });
    const rowsOf = (id: string) => prisma.contactImportRow.count({ where: { importId: id } });
    const headerOf = (id: string) => prisma.contactImport.count({ where: { id } });
    expect([await rowsOf(oldFree), await headerOf(oldFree)]).toEqual([0, 1]); // la ficha se conserva
    expect(await rowsOf(oldUsed)).toBe(2);
    expect([await rowsOf(oldCanceled), await headerOf(oldCanceled)]).toEqual([0, 1]);
    expect([await rowsOf(oldUnconfirmed), await headerOf(oldUnconfirmed)]).toEqual([0, 0]); // sin confirmar: se va entera
    expect([await rowsOf(oldUnconfirmedUsed), await headerOf(oldUnconfirmedUsed)]).toEqual([2, 1]); // la usa una programada
    expect([await rowsOf(h25Unconfirmed), await headerOf(h25Unconfirmed)]).toEqual([0, 0]); // 25 h sin confirmar: se va entera
    expect([await rowsOf(h25Confirmed), await headerOf(h25Confirmed)]).toEqual([2, 1]); // confirmada de 25 h: intacta
    expect([await rowsOf(fresh), await rowsOf(freshUnconfirmed), await headerOf(freshUnconfirmed)]).toEqual([2, 2, 1]); // 23 h sin confirmar: se queda
    // Si la difusión programada se cancela, a la siguiente limpieza ya se borran.
    await prisma.broadcast.updateMany({ where: { accountId: A.accountId, status: 'SCHEDULED', audience: { path: ['importId'], equals: oldUsed } }, data: { status: 'CANCELED' } });
    await clock.purgeImports(new Date(), { accountIds: [A.accountId] });
    expect(await rowsOf(oldUsed)).toBe(0);
  });

  it('T5: la limpieza con alcance solo toca esa cuenta; la global (sin cuentas) no toca lo reciente de NINGUNA cuenta y sí borra lo viejo de TODAS', async () => {
    // Fechas inventadas (año 2001-2002) y un «ahora» inventado: así la limpieza global no puede tocar datos reales de nadie.
    const now = new Date('2002-01-01T00:00:00Z');
    const at = (iso: string) => new Date(iso);
    const mk = async (fx: Fx, label: string, createdAt: Date, confirmed: boolean) => {
      const imp = await prisma.contactImport.create({ data: { accountId: fx.accountId, fileName: `${label}.csv`, uploadedById: fx.users.owner.id, columns: ['Teléfono'], confirmedAt: confirmed ? createdAt : null, createdAt } });
      await prisma.contactImportRow.createMany({ data: [1, 2].map((rowNumber) => ({ accountId: fx.accountId, importId: imp.id, rowNumber, data: [`${rowNumber}`], createdAt })) });
      return imp.id;
    };
    const seed = async (fx: Fx) => ({
      oldConfirmed: await mk(fx, 'conf-vieja', at('2001-10-01T00:00:00Z'), true), // 92 días: sus filas se van, la ficha se queda
      recentConfirmed: await mk(fx, 'conf-reciente', at('2001-12-20T00:00:00Z'), true), // 12 días: intacta
      oldUnconfirmed: await mk(fx, 'sin-conf-vieja', at('2001-12-30T00:00:00Z'), false), // 36 h: se va entera
      recentUnconfirmed: await mk(fx, 'sin-conf-reciente', at('2001-12-31T12:00:00Z'), false), // 12 h: se queda
    });
    const state = async (ids: Record<string, string>) =>
      Object.fromEntries(await Promise.all(Object.entries(ids).map(async ([k, id]) => [k, [await prisma.contactImportRow.count({ where: { importId: id } }), await prisma.contactImport.count({ where: { id } })]] as const)));
    const sa = await seed(A);
    const sb = await seed(B);
    const clock = app.get(BroadcastClockService);

    await clock.purgeImports(now, { accountIds: [A.accountId] });
    expect(await state(sa)).toEqual({ oldConfirmed: [0, 1], recentConfirmed: [2, 1], oldUnconfirmed: [0, 0], recentUnconfirmed: [2, 1] });
    expect(await state(sb)).toEqual({ oldConfirmed: [2, 1], recentConfirmed: [2, 1], oldUnconfirmed: [2, 1], recentUnconfirmed: [2, 1] }); // la otra cuenta, intacta

    await clock.purgeImports(now); // global
    expect(await state(sb)).toEqual({ oldConfirmed: [0, 1], recentConfirmed: [2, 1], oldUnconfirmed: [0, 0], recentUnconfirmed: [2, 1] });
    expect(await state(sa)).toEqual({ oldConfirmed: [0, 1], recentConfirmed: [2, 1], oldUnconfirmed: [0, 0], recentUnconfirmed: [2, 1] }); // lo reciente de A sigue
  });

  it('el barrido de limpieza corre en el reloj de cada hora y respeta BROADCASTS_CLOCK_ENABLED (apagado en las pruebas)', async () => {
    const clock = app.get(BroadcastClockService);
    const purge = vi.spyOn(clock, 'purgeImports').mockResolvedValue(undefined);
    expect(env().BROADCASTS_CLOCK_ENABLED).toBe(false);
    await clock.purgeImportsHourly();
    expect(purge).not.toHaveBeenCalled();
    // Se restaura siempre: con el reloj encendido, un cambio de minuto correría la vuelta global sobre la base compartida.
    const c = clock as unknown as { enabled: () => boolean };
    const antes = c.enabled;
    c.enabled = () => true;
    try {
      await clock.purgeImportsHourly();
      expect(purge).toHaveBeenCalledTimes(1);
    } finally {
      c.enabled = antes;
      purge.mockRestore();
    }
  });
});
