/**
 * Contrato de datos de las difusiones, versión 2 (plan difusiones, T02), contra la base de demo.
 * Requiere Postgres de docker-compose y `pnpm db:seed`.
 */
import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type Column = { table_name: string; column_name: string; is_nullable: 'YES' | 'NO' };

/** Tablas de negocio: todas pertenecen a una cuenta. */
const BUSINESS_TABLES = ['Broadcast', 'BroadcastRecipient', 'ContactImport', 'ContactImportRow'];
/** Tablas de la versión 1 que la versión 2 quitó. */
const REMOVED_TABLES = ['BroadcastBatch', 'BroadcastTestSend', 'SavedAudience', 'BroadcastSettings', 'WhatsappRate', 'Holiday'];
const MIGRATION = '20261205200000_difusiones_v2';

describe('Esquema de difusiones, versión 2 (T02)', () => {
  const prisma = new PrismaService();
  let accountA = '';
  let accountB = '';
  let personId = '';
  let channelId = '';
  let userId = '';
  const broadcasts: string[] = [];
  const imports: string[] = [];

  const draft = (accountId: string) => ({
    accountId,
    name: 'Difusión de prueba de esquema',
    channelId,
    templateName: 'aviso_horario',
    templateLanguage: 'es',
    audience: {},
    createdById: userId,
  });

  beforeAll(async () => {
    await prisma.$connect();
    const person = await prisma.person.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
    personId = person.id;
    accountA = person.accountId;
    accountB = (await prisma.account.findFirstOrThrow({ where: { id: { not: accountA } } })).id;
    channelId = (await prisma.channelConnection.findFirstOrThrow({ where: { accountId: accountA } })).id;
    userId = (await prisma.membership.findFirstOrThrow({ where: { accountId: accountA, role: 'OWNER' } })).userId;
  });

  afterAll(async () => {
    await prisma.broadcast.deleteMany({ where: { id: { in: broadcasts } } });
    await prisma.contactImport.deleteMany({ where: { id: { in: imports } } });
    await prisma.$disconnect();
  });

  it('M3 (base): existen las cuatro tablas, todas exigen la cuenta, y las de la versión 1 ya no están', async () => {
    const columns = await prisma.$queryRaw<Column[]>`
      SELECT table_name, column_name, is_nullable FROM information_schema.columns WHERE table_schema = 'public'`;
    const tables = new Set(columns.map((c) => c.table_name));
    for (const table of BUSINESS_TABLES) {
      expect(tables.has(table), `falta la tabla ${table}`).toBe(true);
      const account = columns.find((c) => c.table_name === table && c.column_name === 'accountId');
      expect(account, `${table} no tiene accountId`).toBeDefined();
      expect(account!.is_nullable, `${table}.accountId admite vacío`).toBe('NO');
    }
    for (const table of REMOVED_TABLES) expect(tables.has(table), `la tabla ${table} sigue existiendo`).toBe(false);
  });

  it('M3 (base): una fila sin cuenta se rechaza', async () => {
    await expect(prisma.$executeRaw`
      INSERT INTO "Broadcast" ("id", "name", "channelId", "templateName", "templateLanguage", "audience", "createdById", "updatedAt")
      VALUES (${`sin-cuenta-${Date.now()}`}, 'Sin cuenta', ${channelId}, 'aviso_horario', 'es', '{}'::jsonb, ${userId}, now())`).rejects.toThrow();
  });

  it('M34 (base): una difusión nace en borrador, con el resumen en cero y sin casilla marcada, y la otra cuenta no la ve', async () => {
    const broadcast = await prisma.broadcast.create({ data: draft(accountA) });
    broadcasts.push(broadcast.id);
    expect(broadcast).toMatchObject({
      status: 'DRAFT',
      cancelReason: null,
      variables: {},
      consentById: null,
      consentAt: null,
      recipientsCount: 0,
      pendingCount: 0,
      sentCount: 0,
      deliveredCount: 0,
      readCount: 0,
      failedCount: 0,
      repliedCount: 0,
    });
    expect(await prisma.broadcast.count({ where: { accountId: accountA, id: broadcast.id } })).toBe(1);
    expect(await prisma.broadcast.count({ where: { accountId: accountB, id: broadcast.id } })).toBe(0);
  });

  it('los estados son los cinco de la versión 2 y el motivo de cancelación admite los cuatro', async () => {
    const values = async (type: string) =>
      (await prisma.$queryRaw<{ v: string }[]>`SELECT e.enumlabel AS v FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = ${type} ORDER BY e.enumsortorder`).map((r) => r.v);
    expect(await values('BroadcastStatus')).toEqual(['DRAFT', 'SCHEDULED', 'SENDING', 'FINISHED', 'CANCELED']);
    expect(await values('BroadcastRecipientStatus')).toEqual(['PENDING', 'SENDING', 'SENT', 'FAILED', 'CANCELED']);
    expect(await values('BroadcastCancelReason')).toEqual(['MANUAL', 'TEMPLATE', 'CHANNEL', 'PERMISSION']);
  });

  it('M28 (base): una persona solo aparece una vez en una difusión, y sí puede estar en otra', async () => {
    const first = await prisma.broadcast.create({ data: draft(accountA) });
    const second = await prisma.broadcast.create({ data: draft(accountA) });
    broadcasts.push(first.id, second.id);
    const recipient = await prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: first.id, personId } });
    expect(recipient).toMatchObject({ status: 'PENDING', values: {}, claimToken: null, claimedAt: null, sentAt: null, failedAt: null, reason: null });
    await expect(prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: first.id, personId } })).rejects.toMatchObject({ code: 'P2002' });
    await expect(prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: second.id, personId } })).resolves.toMatchObject({ personId });
  });

  it('borrar una difusión se lleva sus destinatarios', async () => {
    const broadcast = await prisma.broadcast.create({ data: draft(accountA) });
    await prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: broadcast.id, personId } });
    await prisma.broadcast.delete({ where: { id: broadcast.id } });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: broadcast.id } })).toBe(0);
  });

  it('una carga guarda sus columnas y sus filas; una fila no se repite y se va con la carga', async () => {
    const created = await prisma.contactImport.create({ data: { accountId: accountA, fileName: 'clientes.csv', uploadedById: userId, columns: ['telefono', 'saldo'] } });
    imports.push(created.id);
    expect(created).toMatchObject({ columns: ['telefono', 'saldo'], phoneColumn: null, nameColumn: null, confirmedAt: null, accepted: 0, rejected: 0 });
    const row = { accountId: accountA, importId: created.id, rowNumber: 2, data: { telefono: '573001112233', saldo: '=1+1' } };
    const saved = await prisma.contactImportRow.create({ data: row });
    expect(saved.personId).toBeNull();
    expect(saved.data).toEqual({ telefono: '573001112233', saldo: '=1+1' });
    await expect(prisma.contactImportRow.create({ data: row })).rejects.toMatchObject({ code: 'P2002' });
    await prisma.contactImport.delete({ where: { id: created.id } });
    expect(await prisma.contactImportRow.count({ where: { importId: created.id } })).toBe(0);
  });

  it('el permiso de difusiones sigue apagado por defecto', async () => {
    // Miembro propio en una cuenta temporal: otras pruebas e2e encienden el permiso de los asesores de la demo a la vez.
    const agencyId = (await prisma.account.findUniqueOrThrow({ where: { id: accountA } })).agencyId;
    const temp = await prisma.account.create({ data: { agencyId, name: 'Esquema difusiones permiso', slug: `esquema-difusiones-permiso-${Date.now()}` } });
    try {
      const member = await prisma.membership.create({ data: { accountId: temp.id, userId, role: 'ADVISOR' } });
      expect(member.canSendBroadcasts).toBe(false);
    } finally {
      await prisma.account.delete({ where: { id: temp.id } });
    }
  });

  describe('la migración sobre una base con la versión 1 (R28)', () => {
    const url = new URL(process.env.DATABASE_URL!);
    const scratch = `difusiones_migracion_${Date.now()}`;
    const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() });
    const dir = join(import.meta.dirname, '..', 'prisma', 'migrations');
    const sql = (name: string) => readFileSync(join(dir, name, 'migration.sql'), 'utf8');
    const previous = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name < MIGRATION).map((d) => d.name).sort();
    let db: pg.Client;

    /** Una base nueva con todas las migraciones anteriores: el punto de partida real de la versión 2. */
    const fresh = async () => {
      await db?.end();
      await admin.query(`DROP DATABASE IF EXISTS "${scratch}"`);
      await admin.query(`CREATE DATABASE "${scratch}"`);
      db = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: `/${scratch}` }).toString() });
      await db.connect();
      for (const name of previous) await db.query(sql(name));
    };
    const tableExists = async (table: string) => (await db.query(`SELECT to_regclass($1) AS t`, [`public."${table}"`])).rows[0].t !== null;

    beforeAll(async () => {
      await admin.connect();
    });

    afterAll(async () => {
      await db?.end();
      await admin.query(`DROP DATABASE IF EXISTS "${scratch}"`);
      await admin.end();
    });

    it('con una difusión guardada se niega a correr y no borra nada', async () => {
      await fresh();
      await db.query(`INSERT INTO "Agency" ("id", "name", "slug", "updatedAt") VALUES ('ag', 'Agencia', 'agencia', now())`);
      await db.query(`INSERT INTO "Account" ("id", "agencyId", "name", "slug", "updatedAt") VALUES ('ac', 'ag', 'Cuenta', 'cuenta', now())`);
      await db.query(`INSERT INTO "Broadcast" ("id", "accountId", "name", "channelId", "templateName", "templateLanguage", "audience", "createdById", "updatedAt")
        VALUES ('b1', 'ac', 'Real', 'c1', 'aviso', 'es', '{}'::jsonb, 'u1', now())`);
      await expect(db.query(sql(MIGRATION))).rejects.toThrow(/hay filas en Broadcast/);
      await db.query('ROLLBACK').catch(() => undefined);
      expect(await tableExists('BroadcastBatch')).toBe(true);
      expect((await db.query(`SELECT count(*)::int AS n FROM "Broadcast"`)).rows[0].n).toBe(1);
    }, 120_000);

    it('con solo datos de siembra (tarifas, festivos, ajustes) corre limpia', async () => {
      await fresh();
      await db.query(`INSERT INTO "Agency" ("id", "name", "slug", "updatedAt") VALUES ('ag', 'Agencia', 'agencia', now())`);
      await db.query(`INSERT INTO "Account" ("id", "agencyId", "name", "slug", "updatedAt") VALUES ('ac', 'ag', 'Cuenta', 'cuenta', now())`);
      await db.query(`INSERT INTO "Holiday" ("id", "date", "name") VALUES ('h1', '2026-12-25', 'Navidad')`);
      await db.query(`INSERT INTO "BroadcastSettings" ("accountId", "updatedAt") VALUES ('ac', now())`);
      await db.query(sql(MIGRATION));
      for (const table of REMOVED_TABLES) expect(await tableExists(table), `la tabla ${table} sigue existiendo`).toBe(false);
      expect(await tableExists('ContactImportRow')).toBe(true);
    }, 120_000);
  });
});
