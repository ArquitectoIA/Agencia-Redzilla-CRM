/**
 * U2: la migración que limpia el texto interno («[Contexto del CRM]…») ya guardado. Ensucia una ficha, un chat y una nota
 * como lo hacía la IA de prueba, corre el SQL de la migración y comprueba que solo se quita lo interno.
 */
import { readFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const SQL = readFileSync(new URL('../prisma/migrations/20261225090000_limpiar_contexto_interno/migration.sql', import.meta.url), 'utf8');
const SUCIO = '[Contexto del CRM]\nNombre conocido: Ana\nPrecalificación ya obtenida: []';
const RESUMEN = `Cliente pregunta por precios. Último mensaje: «${SUCIO}».`;

describe('Limpieza del texto interno ya guardado', () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  let accountId = '';
  let personId = '';
  let conversationId = '';

  beforeAll(async () => {
    accountId = (await prisma.account.findFirstOrThrow({ where: { conversations: { some: {} } }, orderBy: { createdAt: 'asc' } })).id;
    const { channelId } = await prisma.conversation.findFirstOrThrow({ where: { accountId } });
    const qualification = [
      { key: 'necesidad', answer: 'Consulta de precios', quote: SUCIO, source: 'ai' },
      { key: 'ciudad', answer: 'Cali', quote: 'soy de Cali', source: 'ai' },
    ];
    personId = (await prisma.person.create({ data: { accountId, name: 'Limpieza U2', summary: RESUMEN, qualification } })).id;
    conversationId = (await prisma.conversation.create({ data: { accountId, personId, channelId, summary: RESUMEN } })).id;
    await prisma.message.create({ data: { accountId, conversationId, direction: 'OUTBOUND', senderType: 'AI', type: 'NOTE', body: `🤝 Paso a asesor · Motivo: Pide un asesor\n\n${RESUMEN}` } });
    await prisma.message.create({ data: { accountId, conversationId, direction: 'INBOUND', senderType: 'CONTACT', body: SUCIO } });

    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    await client.query(SQL);
    await client.end();
  });

  afterAll(async () => {
    await prisma.message.deleteMany({ where: { conversationId } });
    await prisma.conversation.deleteMany({ where: { id: conversationId } });
    await prisma.person.deleteMany({ where: { id: personId } });
    await prisma.$disconnect();
  });

  it('vacía la cita sucia, conserva la respuesta, el orden y la cita buena', async () => {
    const person = await prisma.person.findUniqueOrThrow({ where: { id: personId } });
    expect(person.qualification).toEqual([
      { key: 'necesidad', answer: 'Consulta de precios', quote: '', source: 'ai' },
      { key: 'ciudad', answer: 'Cali', quote: 'soy de Cali', source: 'ai' },
    ]);
    expect(person.summary).toBe('Cliente pregunta por precios.');
  });

  it('limpia el resumen del chat y la nota de paso a asesor, y no toca lo que escribió el cliente', async () => {
    const conversation = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    expect(conversation.summary).toBe('Cliente pregunta por precios.');
    const messages = await prisma.message.findMany({ where: { conversationId }, orderBy: { type: 'asc' } });
    expect(messages.find((m) => m.type === 'NOTE')?.body).toBe('🤝 Paso a asesor · Motivo: Pide un asesor\n\nCliente pregunta por precios.');
    expect(messages.find((m) => m.type === 'TEXT')?.body).toBe(SUCIO);
  });

  it('quita un bloque entero y uno recortado; una mención suelta no se lleva el resto, ni toca notas de personas', async () => {
    const clean = async (summary: string) => {
      await prisma.person.update({ where: { id: personId }, data: { summary } });
      const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      await client.query(SQL);
      await client.end();
      return (await prisma.person.findUniqueOrThrow({ where: { id: personId } })).summary;
    };
    expect(await clean(`${SUCIO}\n[Fin del contexto]\n\nQuiere 3 unidades.`)).toBe('Quiere 3 unidades.');
    expect(await clean(`Interesada. ${SUCIO}`)).toBe('Interesada.');
    expect(await clean('Vive en Cali (dato del [Contexto del CRM]). Quiere 3 unidades.')).toBe('Vive en Cali (dato del ). Quiere 3 unidades.');

    const quotes = ['Nombre conocido: Ana', 'Precalificación ya obtenida: []', 'Origen [Fin del contexto]'].map((quote, i) => ({ key: `k${i}`, answer: 'x', quote, source: 'ai' }));
    await prisma.person.update({ where: { id: personId }, data: { qualification: quotes } });
    await clean(RESUMEN);
    const cleaned = (await prisma.person.findUniqueOrThrow({ where: { id: personId } })).qualification as { quote: string }[];
    expect(cleaned.map((q) => q.quote)).toEqual(['', '', '']);

    const human = await prisma.message.create({ data: { accountId, conversationId, direction: 'OUTBOUND', senderType: 'USER', type: 'NOTE', body: SUCIO } });
    await clean(RESUMEN);
    expect((await prisma.message.findUniqueOrThrow({ where: { id: human.id } })).body).toBe(SUCIO);
    await prisma.message.delete({ where: { id: human.id } });
  });
});
