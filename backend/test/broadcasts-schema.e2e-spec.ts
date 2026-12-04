/**
 * Contrato de datos de las difusiones (plan difusiones, T001), contra la base de demo.
 * Requiere Postgres de docker-compose y `pnpm db:seed`.
 */
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type Column = { table_name: string; column_name: string; is_nullable: 'YES' | 'NO' };

/** Tablas de negocio nuevas: todas pertenecen a una cuenta. */
const BUSINESS_TABLES = ['Broadcast', 'BroadcastRecipient', 'BroadcastBatch', 'SavedAudience', 'ContactImport', 'BroadcastTestSend', 'BroadcastSettings'];
/** Tablas de plataforma: iguales para todas las cuentas. */
const PLATFORM_TABLES = ['WhatsappRate', 'Holiday'];

describe('Esquema de difusiones (T001)', () => {
  const prisma = new PrismaService();
  let accountA = '';
  let accountB = '';
  let personId = '';
  let channelId = '';
  let userId = '';
  const broadcasts: string[] = [];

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
    await prisma.$disconnect();
  });

  it('D3 (base): existen las nueve tablas y toda tabla de negocio exige la cuenta', async () => {
    const columns = await prisma.$queryRaw<Column[]>`
      SELECT table_name, column_name, is_nullable FROM information_schema.columns WHERE table_schema = 'public'`;
    const tables = new Set(columns.map((c) => c.table_name));
    for (const table of [...BUSINESS_TABLES, ...PLATFORM_TABLES]) expect(tables.has(table), `falta la tabla ${table}`).toBe(true);
    for (const table of BUSINESS_TABLES) {
      const account = columns.find((c) => c.table_name === table && c.column_name === 'accountId');
      expect(account, `${table} no tiene accountId`).toBeDefined();
      expect(account!.is_nullable, `${table}.accountId admite vacío`).toBe('NO');
    }
    for (const table of PLATFORM_TABLES) expect(columns.some((c) => c.table_name === table && c.column_name === 'accountId')).toBe(false);
  });

  it('D3 (base): una fila sin cuenta se rechaza', async () => {
    const { accountId: _omit, ...withoutAccount } = draft(accountA);
    await expect(prisma.$executeRaw`
      INSERT INTO "Broadcast" ("id", "name", "channelId", "templateName", "templateLanguage", "audience", "createdById", "updatedAt")
      VALUES (${`sin-cuenta-${Date.now()}`}, ${withoutAccount.name}, ${channelId}, 'aviso_horario', 'es', '{}'::jsonb, ${userId}, now())`).rejects.toThrow();
  });

  it('una difusión nace en borrador y la otra cuenta no la ve', async () => {
    const broadcast = await prisma.broadcast.create({ data: draft(accountA) });
    broadcasts.push(broadcast.id);
    expect(broadcast.status).toBe('DRAFT');
    expect(broadcast.pauseReason).toBeNull();
    expect(broadcast.variables).toEqual([]);
    expect(await prisma.broadcast.count({ where: { accountId: accountA, id: broadcast.id } })).toBe(1);
    expect(await prisma.broadcast.count({ where: { accountId: accountB, id: broadcast.id } })).toBe(0);
  });

  it('D32 (base): una persona solo aparece una vez en una difusión, y sí puede estar en otra', async () => {
    const first = await prisma.broadcast.create({ data: draft(accountA) });
    const second = await prisma.broadcast.create({ data: draft(accountA) });
    broadcasts.push(first.id, second.id);
    const recipient = await prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: first.id, personId } });
    expect(recipient.status).toBe('PENDING');
    expect(recipient.attempts).toBe(0);
    expect(recipient.claimedAt).toBeNull();
    expect(recipient.sendStartedAt).toBeNull();
    await expect(prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: first.id, personId } })).rejects.toMatchObject({ code: 'P2002' });
    await expect(prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: second.id, personId } })).resolves.toMatchObject({ personId });
  });

  it('una tanda no repite número dentro de la misma difusión', async () => {
    const broadcast = await prisma.broadcast.create({ data: draft(accountA) });
    broadcasts.push(broadcast.id);
    await prisma.broadcastBatch.create({ data: { accountId: accountA, broadcastId: broadcast.id, number: 1, size: 50 } });
    await expect(prisma.broadcastBatch.create({ data: { accountId: accountA, broadcastId: broadcast.id, number: 1, size: 200 } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('borrar una difusión se lleva sus destinatarios, tandas y pruebas', async () => {
    const broadcast = await prisma.broadcast.create({ data: draft(accountA) });
    await prisma.broadcastRecipient.create({ data: { accountId: accountA, broadcastId: broadcast.id, personId } });
    await prisma.broadcastBatch.create({ data: { accountId: accountA, broadcastId: broadcast.id, number: 1, size: 50 } });
    await prisma.broadcastTestSend.create({ data: { accountId: accountA, broadcastId: broadcast.id, sentById: userId, phone: '573000000000' } });
    await prisma.broadcast.delete({ where: { id: broadcast.id } });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: broadcast.id } })).toBe(0);
    expect(await prisma.broadcastBatch.count({ where: { broadcastId: broadcast.id } })).toBe(0);
    expect(await prisma.broadcastTestSend.count({ where: { broadcastId: broadcast.id } })).toBe(0);
  });

  it('los ajustes son uno por cuenta, con 7 días de descanso y atendidos excluidos por defecto', async () => {
    // Cuenta propia de esta prueba: otras pruebas e2e escriben los ajustes de las cuentas de demo a la vez.
    const agencyId = (await prisma.account.findUniqueOrThrow({ where: { id: accountA } })).agencyId;
    const temp = await prisma.account.create({ data: { agencyId, name: 'Esquema difusiones', slug: `esquema-difusiones-${Date.now()}` } });
    try {
      const settings = await prisma.broadcastSettings.create({ data: { accountId: temp.id } });
      expect(settings.restDays).toBe(7);
      expect(settings.excludeAttended).toBe(true);
      await expect(prisma.broadcastSettings.create({ data: { accountId: temp.id } })).rejects.toMatchObject({ code: 'P2002' });
    } finally {
      await prisma.account.delete({ where: { id: temp.id } });
    }
    expect(await prisma.broadcastSettings.count({ where: { accountId: temp.id } })).toBe(0);
  });

  it('las dos columnas nuevas: permiso apagado por defecto y código de error opcional', async () => {
    // Miembro propio en una cuenta temporal: otras pruebas e2e encienden el permiso de los asesores de la demo a la vez.
    const agencyId = (await prisma.account.findUniqueOrThrow({ where: { id: accountA } })).agencyId;
    const temp = await prisma.account.create({ data: { agencyId, name: 'Esquema difusiones permiso', slug: `esquema-difusiones-permiso-${Date.now()}` } });
    try {
      const member = await prisma.membership.create({ data: { accountId: temp.id, userId, role: 'ADVISOR' } });
      expect(member.canSendBroadcasts).toBe(false);
    } finally {
      await prisma.account.delete({ where: { id: temp.id } });
    }
    const message = await prisma.message.findFirstOrThrow({ where: { accountId: accountA } });
    expect(message.errorCode).toBeNull();
  });

  it('una tarifa y un festivo no se repiten', async () => {
    const effectiveFrom = new Date('2001-01-01T00:00:00Z');
    const rate = { countryCode: 'ZZ', category: 'MARKETING' as const, price: 0.0125, effectiveFrom };
    await prisma.whatsappRate.deleteMany({ where: { countryCode: 'ZZ' } });
    await prisma.whatsappRate.create({ data: rate });
    await expect(prisma.whatsappRate.create({ data: rate })).rejects.toMatchObject({ code: 'P2002' });
    await prisma.whatsappRate.deleteMany({ where: { countryCode: 'ZZ' } });

    const holiday = { countryCode: 'ZZ', date: new Date('2001-01-01T00:00:00Z'), name: 'Prueba' };
    await prisma.holiday.deleteMany({ where: { countryCode: 'ZZ' } });
    await prisma.holiday.create({ data: holiday });
    await expect(prisma.holiday.create({ data: holiday })).rejects.toMatchObject({ code: 'P2002' });
    await prisma.holiday.deleteMany({ where: { countryCode: 'ZZ' } });
  });
});
