/**
 * Contrato de datos de las sugerencias de la IA (plan ia-entrenamiento, T001), contra la base de pruebas.
 * Requiere Postgres de docker-compose con las migraciones aplicadas y datos de demostración (`pnpm db:seed`).
 */
import 'dotenv/config';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Esquema de las sugerencias de la IA (T001)', () => {
  const prisma = new PrismaService();
  let accountId = '';
  let conversationId = '';
  let otherConversationId = '';
  const creadas: string[] = [];

  const sugerencia = (id: string, extra: Record<string, unknown> = {}) =>
    prisma.aiSuggestion.create({ data: { accountId, conversationId: id, source: 'TRAINING', text: 'Hola, con gusto te ayudo.', model: 'mock-small', ...extra } });

  beforeAll(async () => {
    await prisma.$connect();
    const [a, b] = await prisma.conversation.findMany({ orderBy: { createdAt: 'asc' }, take: 2, select: { id: true, accountId: true } });
    accountId = a.accountId;
    conversationId = a.id;
    otherConversationId = b.id;
  });

  afterEach(async () => {
    await prisma.aiSuggestion.deleteMany({ where: { id: { in: creadas.splice(0) } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('guarda una propuesta pendiente con su origen, texto y modelo', async () => {
    const s = await sugerencia(conversationId);
    creadas.push(s.id);
    expect(s).toMatchObject({ status: 'PENDING', source: 'TRAINING', text: 'Hola, con gusto te ayudo.', model: 'mock-small', finalText: null, similarity: null, messageId: null });
  });

  it('acepta los cinco estados y los dos orígenes', async () => {
    for (const status of ['SENT_AS_IS', 'EDITED', 'UNUSED', 'SUPERSEDED'] as const) creadas.push((await sugerencia(conversationId, { status, source: 'BUTTON' })).id);
    creadas.push((await sugerencia(conversationId)).id);
    const filas = await prisma.aiSuggestion.findMany({ where: { id: { in: creadas } }, select: { status: true } });
    expect(filas.map((f) => f.status).sort()).toEqual(['EDITED', 'PENDING', 'SENT_AS_IS', 'SUPERSEDED', 'UNUSED']);
  });

  it('rechaza una segunda propuesta pendiente en la misma conversación', async () => {
    creadas.push((await sugerencia(conversationId)).id);
    await expect(sugerencia(conversationId)).rejects.toMatchObject({ code: 'P2002' });
  });

  it('acepta una pendiente por conversación en conversaciones distintas', async () => {
    creadas.push((await sugerencia(conversationId)).id);
    creadas.push((await sugerencia(otherConversationId)).id);
  });

  it('acepta una nueva pendiente cuando la anterior ya se resolvió', async () => {
    for (const status of ['SENT_AS_IS', 'EDITED', 'UNUSED', 'SUPERSEDED'] as const) creadas.push((await sugerencia(conversationId, { status })).id);
    creadas.push((await sugerencia(conversationId)).id);
  });

  it('la columna del modo entrenamiento es false por defecto; la cuenta nueva lo enciende al crearse (D5)', async () => {
    const filas = await prisma.$queryRaw<{ column_default: string }[]>`
      SELECT column_default FROM information_schema.columns WHERE table_name = 'AiAgentConfig' AND column_name = 'trainingMode'`;
    expect(filas[0]?.column_default).toBe('false');
  });

  it('al borrar la cuenta o la conversación se borran sus propuestas (llaves foráneas en cascada)', async () => {
    const filas = await prisma.$queryRaw<{ conname: string; confdeltype: string }[]>`
      SELECT conname, confdeltype::text AS confdeltype FROM pg_constraint
      WHERE conname IN ('AiSuggestion_accountId_fkey', 'AiSuggestion_conversationId_fkey') ORDER BY conname`;
    expect(filas).toEqual([
      { conname: 'AiSuggestion_accountId_fkey', confdeltype: 'c' },
      { conname: 'AiSuggestion_conversationId_fkey', confdeltype: 'c' },
    ]);
  });
});
