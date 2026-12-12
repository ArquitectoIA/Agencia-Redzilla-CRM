/**
 * Contrato de datos de las llamadas de WhatsApp (plan llamadas-fase-1-entrantes, T001), contra la base de pruebas.
 * Requiere Postgres de docker-compose con las migraciones aplicadas y datos de demostración (`pnpm db:seed`).
 */
import 'dotenv/config';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Esquema de las llamadas de WhatsApp (T001)', () => {
  const prisma = new PrismaService();
  let base: { accountId: string; channelId: string; conversationId: string; personId: string };
  const creadas: string[] = [];
  const mensajes: string[] = [];

  const llamada = (externalId: string, extra: Record<string, unknown> = {}) =>
    prisma.call.create({ data: { ...base, externalId, startedAt: new Date('2026-12-12T10:00:00Z'), ...extra } });

  beforeAll(async () => {
    await prisma.$connect();
    const c = await prisma.conversation.findFirstOrThrow({ orderBy: { createdAt: 'asc' }, select: { id: true, accountId: true, channelId: true, personId: true } });
    base = { accountId: c.accountId, channelId: c.channelId, conversationId: c.id, personId: c.personId };
  });

  afterEach(async () => {
    await prisma.message.deleteMany({ where: { id: { in: mensajes.splice(0) } } });
    await prisma.call.deleteMany({ where: { id: { in: creadas.splice(0) } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('guarda una llamada que suena, sin contestar y sin duración', async () => {
    const c = await llamada('wacid.T001-A', { sdpOffer: 'v=0' });
    creadas.push(c.id);
    expect(c).toMatchObject({ status: 'RINGING', sdpOffer: 'v=0', answeredAt: null, endedAt: null, durationSec: null, answeredById: null, messageId: null });
  });

  it('acepta los seis estados', async () => {
    for (const status of ['RINGING', 'ANSWERING', 'ACCEPTED', 'ENDED', 'REJECTED', 'MISSED'] as const) {
      const c = await llamada(`wacid.T001-${status}`, { status });
      creadas.push(c.id);
      expect(c.status).toBe(status);
    }
  });

  it('el id de Meta es único dentro de la cuenta: un aviso repetido no crea otra llamada', async () => {
    const c = await llamada('wacid.T001-DUP');
    creadas.push(c.id);
    await expect(llamada('wacid.T001-DUP')).rejects.toMatchObject({ code: 'P2002' });
  });

  it('la fila del chat puede ser un mensaje de tipo CALL con su payload', async () => {
    const m = await prisma.message.create({
      data: { accountId: base.accountId, conversationId: base.conversationId, direction: 'INBOUND', senderType: 'CONTACT', type: 'CALL', externalId: 'call:wacid.T001-MSG', status: 'RECEIVED', payload: { kind: 'call', callId: 'wacid.T001-MSG', estado: 'RINGING' } },
    });
    mensajes.push(m.id);
    expect(m.type).toBe('CALL');
    expect(m.payload).toMatchObject({ kind: 'call', estado: 'RINGING' });
  });

  it('la lista de la ficha usa el orden por persona y fecha (más nueva primero)', async () => {
    const vieja = await llamada('wacid.T001-V', { startedAt: new Date('2026-12-01T10:00:00Z') });
    const nueva = await llamada('wacid.T001-N', { startedAt: new Date('2026-12-02T10:00:00Z') });
    creadas.push(vieja.id, nueva.id);
    const lista = await prisma.call.findMany({ where: { accountId: base.accountId, personId: base.personId, externalId: { startsWith: 'wacid.T001-' } }, orderBy: { startedAt: 'desc' } });
    expect(lista.map((c) => c.externalId).slice(0, 2)).toEqual(['wacid.T001-N', 'wacid.T001-V']);
  });
});
