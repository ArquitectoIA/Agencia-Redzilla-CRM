/**
 * Contrato de datos del «siguiente mensaje» programado (plan bandeja-mensaje-programado, T001-T002), contra la base de pruebas.
 * Requiere Postgres de docker-compose con las migraciones aplicadas y datos de demostración (`pnpm db:seed`).
 */
import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Esquema del siguiente mensaje programado (T001-T002)', () => {
  const prisma = new PrismaService();
  let accountId = '';
  let conversationId = '';
  let otherConversationId = '';
  let userId = '';
  const creados: string[] = [];

  const texto = (id: string, extra: Record<string, unknown> = {}) =>
    prisma.scheduledReminder.create({
      data: { accountId, conversationId: id, createdById: userId, runAt: new Date(Date.now() + 3_600_000), kind: 'TEXT', body: 'Hola, ¿pudo revisar la propuesta?', label: 'Hola, ¿pudo revisar…', ...extra },
    });

  beforeAll(async () => {
    await prisma.$connect();
    const [a, b] = await prisma.conversation.findMany({ orderBy: { createdAt: 'asc' }, take: 2, select: { id: true, accountId: true } });
    accountId = a.accountId;
    conversationId = a.id;
    otherConversationId = b.id;
    const user = await prisma.user.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
    userId = user.id;
  });

  afterEach(async () => {
    await prisma.scheduledReminder.deleteMany({ where: { id: { in: creados.splice(0) } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('guarda el texto del mensaje en la columna body', async () => {
    const r = await texto(conversationId);
    creados.push(r.id);
    expect(r.kind).toBe('TEXT');
    expect(r.body).toBe('Hola, ¿pudo revisar la propuesta?');
  });

  it('rechaza un segundo texto activo en la misma conversación', async () => {
    creados.push((await texto(conversationId)).id);
    await expect(texto(conversationId)).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rechaza uno nuevo mientras el otro se está enviando', async () => {
    creados.push((await texto(conversationId, { status: 'SENDING' })).id);
    await expect(texto(conversationId)).rejects.toMatchObject({ code: 'P2002' });
  });

  it('acepta uno nuevo cuando el anterior ya se envió, falló o se canceló', async () => {
    for (const status of ['SENT', 'FAILED', 'CANCELED'] as const) creados.push((await texto(conversationId, { status })).id);
    creados.push((await texto(conversationId)).id);
  });

  it('acepta un texto activo en cada conversación', async () => {
    creados.push((await texto(conversationId)).id);
    creados.push((await texto(otherConversationId)).id);
  });

  it('no estorba a los recordatorios de plantilla o de flujo de la misma conversación', async () => {
    creados.push((await texto(conversationId)).id);
    const plantilla = await prisma.scheduledReminder.create({
      data: { accountId, conversationId, createdById: userId, runAt: new Date(Date.now() + 3_600_000), kind: 'TEMPLATE', templateName: 'seguimiento', templateLanguage: 'es', label: 'seguimiento' },
    });
    creados.push(plantilla.id);
  });

  it('la migración vive en dos archivos: el valor del enum y la columna con el índice', () => {
    const dir = join(import.meta.dirname, '../prisma/migrations');
    const nombres = readdirSync(dir).filter((n) => /mensaje_programado/.test(n)).sort();
    expect(nombres).toHaveLength(2);
    const [primera, segunda] = nombres.map((n) => readFileSync(join(dir, n, 'migration.sql'), 'utf8'));
    expect(primera).toMatch(/ADD VALUE 'TEXT'/);
    expect(segunda).toMatch(/ADD COLUMN\s+"body"/);
    expect(segunda).toMatch(/CREATE UNIQUE INDEX[\s\S]*WHERE[\s\S]*'TEXT'[\s\S]*'PENDING'[\s\S]*'SENDING'/);
  });
});
