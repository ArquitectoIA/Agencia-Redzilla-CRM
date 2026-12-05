/**
 * Contrato de datos de las difusiones, versión 2 (plan difusiones, T02), contra la base de demo.
 * Requiere Postgres de docker-compose y `pnpm db:seed`.
 */
import 'dotenv/config';
import { execSync } from 'node:child_process';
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
    // R37: el estado ya no tiene valor por defecto; una difusión nace programada o enviando.
    status: 'SCHEDULED' as const,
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

  it('M34 (base): una difusión nace con el resumen en cero, sin casilla ni llave, sin excluidos y la otra cuenta no la ve', async () => {
    const broadcast = await prisma.broadcast.create({ data: draft(accountA) });
    broadcasts.push(broadcast.id);
    expect(broadcast).toMatchObject({
      status: 'SCHEDULED',
      cancelReason: null,
      requestKey: null,
      excluded: {},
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

  it('R37 (base): el estado no tiene valor por defecto: sin él la base rechaza la fila', async () => {
    await expect(prisma.$executeRaw`
      INSERT INTO "Broadcast" ("id", "accountId", "name", "channelId", "templateName", "templateLanguage", "audience", "createdById", "updatedAt")
      VALUES (${`sin-estado-${Date.now()}`}, ${accountA}, 'Sin estado', ${channelId}, 'aviso_horario', 'es', '{}'::jsonb, ${userId}, now())`).rejects.toThrow();
  });

  it('R40 (base): la llave de envío es única por cuenta, se puede repetir en otra cuenta y las filas sin llave no chocan', async () => {
    const key = `llave-${Date.now()}`;
    const first = await prisma.broadcast.create({ data: { ...draft(accountA), requestKey: key } });
    broadcasts.push(first.id);
    await expect(prisma.broadcast.create({ data: { ...draft(accountA), requestKey: key } })).rejects.toMatchObject({ code: 'P2002' });
    const other = await prisma.broadcast.create({ data: { ...draft(accountB), requestKey: key } });
    broadcasts.push(other.id);
    const noKeys = [await prisma.broadcast.create({ data: draft(accountA) }), await prisma.broadcast.create({ data: draft(accountA) })];
    broadcasts.push(...noKeys.map((b) => b.id));
    expect(noKeys.every((b) => b.requestKey === null)).toBe(true);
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
    expect(saved.createdAt).toBeInstanceOf(Date);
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
    const scratchUrl = Object.assign(new URL(url), { pathname: `/${scratch}` }).toString();
    const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() });
    const backend = join(import.meta.dirname, '..');
    const dir = join(backend, 'prisma', 'migrations');
    const sql = (name: string) => readFileSync(join(dir, name, 'migration.sql'), 'utf8');
    const all = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    const previous = all.filter((name) => name < MIGRATION);
    const later = all.filter((name) => name > MIGRATION);
    /** Tablas con datos de uso real: con una sola fila en cualquiera, la migración no corre. */
    const GUARDED = ['Broadcast', 'BroadcastRecipient', 'BroadcastBatch', 'BroadcastTestSend', 'SavedAudience', 'ContactImport'];
    let created = false;
    let db: pg.Client | undefined;

    /** Una fila mínima en una tabla de la versión 1: rellena lo obligatorio según el tipo de cada columna. */
    const insertRow = async (table: string) => {
      const { rows } = await db!.query<{ column_name: string; data_type: string; udt_name: string }>(
        `SELECT column_name, data_type, udt_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1 AND is_nullable = 'NO' AND column_default IS NULL`,
        [table],
      );
      const value = (c: { data_type: string; udt_name: string }) => {
        if (c.data_type === 'USER-DEFINED') return `(enum_range(NULL::"${c.udt_name}"))[1]`;
        if (c.data_type === 'ARRAY') return `'{}'`;
        if (c.data_type === 'jsonb') return `'{}'::jsonb`;
        if (c.data_type === 'boolean') return 'false';
        if (c.data_type.startsWith('timestamp') || c.data_type === 'date') return 'now()';
        if (['integer', 'bigint', 'numeric', 'double precision'].includes(c.data_type)) return '0';
        return `'x'`;
      };
      await db!.query(`INSERT INTO "${table}" (${rows.map((c) => `"${c.column_name}"`).join(', ')}) VALUES (${rows.map(value).join(', ')})`);
    };
    const tableExists = async (table: string) => (await db!.query(`SELECT to_regclass($1) AS t`, [`public."${table}"`])).rows[0].t !== null;
    const count = async (table: string) => (await db!.query(`SELECT count(*)::int AS n FROM "${table}"`)).rows[0].n as number;

    beforeAll(async () => {
      // Esta prueba crea y borra una base temporal propia: solo corre contra el Postgres de la misma máquina.
      if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
        throw new Error(`La prueba de la migración solo corre contra una base local, y DATABASE_URL apunta a ${url.hostname}.`);
      }
      await admin.connect();
      // Una base nueva con todas las migraciones anteriores: el punto de partida real de la versión 2.
      await admin.query(`CREATE DATABASE "${scratch}"`);
      created = true;
      db = new pg.Client({ connectionString: scratchUrl });
      await db.connect();
      for (const name of previous) await db.query(sql(name));
      // Sin comprobar claves foráneas: así cada tabla se prueba sola, sin filas en las demás.
      await db.query(`SET session_replication_role = replica`);
    }, 120_000);

    afterAll(async () => {
      await db?.end();
      // Solo se quita la base temporal que esta misma prueba creó (nombre con la fecha del momento).
      if (created) await admin.query(`DROP DATABASE IF EXISTS "${scratch}"`);
      await admin.end().catch(() => undefined);
    });

    it.each(GUARDED)('con una fila en %s se niega a correr, nombra esa tabla y no borra nada', async (table) => {
      await insertRow(table);
      await expect(db!.query(sql(MIGRATION))).rejects.toThrow(new RegExp(`hay filas en ${table} y esta migración`));
      await db!.query('ROLLBACK').catch(() => undefined);
      for (const kept of GUARDED) expect(await tableExists(kept), `se borró ${kept}`).toBe(true);
      expect(await count(table)).toBe(1);
      // Nada quedó a medias: lo nuevo de la versión 2 todavía no existe.
      expect(await tableExists('ContactImportRow')).toBe(false);
      await db!.query(`DELETE FROM "${table}"`);
    }, 120_000);

    it('con solo datos de siembra (tarifas, festivos, ajustes) corre limpia y deja la base igual al esquema', async () => {
      for (const table of GUARDED) expect(await count(table)).toBe(0);
      await db!.query(`INSERT INTO "Holiday" ("id", "date", "name") VALUES ('h1', '2026-12-25', 'Navidad')`);
      await db!.query(`INSERT INTO "BroadcastSettings" ("accountId", "updatedAt") VALUES ('ac', now())`);
      await db!.query(sql(MIGRATION));
      for (const table of REMOVED_TABLES) expect(await tableExists(table), `la tabla ${table} sigue existiendo`).toBe(false);
      const types = (await db!.query<{ typname: string }>(`SELECT typname FROM pg_type WHERE typname LIKE 'Broadcast%'`)).rows.map((r) => r.typname);
      expect(types).not.toContain('BroadcastBatchVerdict');
      expect(types).not.toContain('BroadcastPauseReason');
      // Los contadores nacen en cero por la base, no por el cliente de Prisma.
      await db!.query(`INSERT INTO "Broadcast" ("id", "accountId", "name", "channelId", "templateName", "templateLanguage", "audience", "createdById", "updatedAt")
        VALUES ('b1', 'ac', 'Cruda', 'c1', 'aviso', 'es', '{}'::jsonb, 'u1', now())`);
      const raw = (await db!.query(`SELECT "status", "variables", "recipientsCount", "pendingCount", "sentCount", "deliveredCount", "readCount", "failedCount", "repliedCount" FROM "Broadcast"`)).rows[0];
      expect(raw).toEqual({ status: 'DRAFT', variables: {}, recipientsCount: 0, pendingCount: 0, sentCount: 0, deliveredCount: 0, readCount: 0, failedCount: 0, repliedCount: 0 });
      // Con todas las migraciones aplicadas, la base no se diferencia del esquema (columnas, índices, enums, valores por defecto).
      for (const name of later) await db!.query(sql(name));
      const diff = execSync('pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code', {
        cwd: backend,
        env: { ...process.env, DATABASE_URL: scratchUrl },
        stdio: 'pipe',
      }).toString();
      expect(diff).toContain('No difference detected');
    }, 180_000);
  });
});
