/**
 * E2 · Preguntas con botones, de punta a punta contra la base de demostración (canal simulado: no llega nada a nadie).
 * Un flujo pregunta con botones, espera, y la respuesta llega por la misma cola que un mensaje real: se guarda en la ficha, el
 * flujo sigue por el camino del botón y la IA no contesta encima. Con el tiempo límite sigue por «no respondió». Otra empresa
 * no mueve la ejecución (regla 7).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { AutomationsEngine } from '../src/modules/automations/automations.engine.js';
import { buttonReplyId } from '../src/modules/automations/automation.types.js';

const sello = Date.now();
const pos = { x: 0, y: 0 };
const nota = (id: string, text: string) => ({ id, position: pos, data: { kind: 'action', action: 'internal_note', text } });
const grafo = {
  nodes: [
    { id: 't', position: pos, data: { kind: 'trigger' } },
    { id: 'q', position: pos, data: { kind: 'question', text: '¿Qué te interesa?', buttons: [{ id: 'b1', title: 'Casas' }, { id: 'b2', title: 'Apartamentos' }], field: 'interes', timeoutMinutes: 30 } },
    nota('n1', 'E2 casas'),
    nota('n2', 'E2 apartamentos'),
    nota('n3', 'E2 sin respuesta'),
  ],
  edges: [
    { id: 'e0', source: 't', target: 'q' },
    { id: 'e1', source: 'q', target: 'n1', sourceHandle: 'btn:b1' },
    { id: 'e2', source: 'q', target: 'n2', sourceHandle: 'btn:b2' },
    { id: 'e3', source: 'q', target: 'n3', sourceHandle: 'timeout' },
  ],
};

describe('Preguntas con botones en un flujo (E2)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let engine: AutomationsEngine;
  let token = '';
  let otroToken = '';
  let accountId = '';
  let otraCuenta = '';
  let canalId = '';
  let flujoId = '';
  const personas: string[] = [];
  const telefono = (n: number) => `5732${String(sello).slice(-6)}${n}`;

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  };
  const como = (t: string, a: string) => ({ authorization: `Bearer ${t}`, 'x-account-id': a });

  /** Una persona que escribió hace un rato (ventana abierta) con su chat, y el flujo lanzado sobre él. */
  async function conversacionConPregunta(n: number, ventanaAbierta = true) {
    const person = await prisma.person.create({ data: { accountId, name: `Prueba E2 ${n}`, customFields: { empresa: 'ACME' }, identifiers: { create: { accountId, type: 'PHONE', value: telefono(n) } } } });
    personas.push(person.id);
    const conv = await prisma.conversation.create({ data: { accountId, personId: person.id, channelId: canalId, lastInboundAt: ventanaAbierta ? new Date() : new Date(Date.now() - 30 * 3_600_000) } });
    expect(await engine.runManually(accountId, flujoId, conv.id)).toEqual({ ok: true });
    const run = await prisma.automationRun.findFirstOrThrow({ where: { automationId: flujoId, conversationId: conv.id } });
    return { person, conv, run };
  }
  const esperar = async <T>(f: () => Promise<T | null | undefined | false>, ms = 8000): Promise<T> => {
    const fin = Date.now() + ms;
    for (;;) {
      const v = await f();
      if (v) return v;
      if (Date.now() > fin) throw new Error('No ocurrió a tiempo');
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const notas = async (conversationId: string) => (await prisma.message.findMany({ where: { conversationId, type: 'NOTE' } })).map((m) => m.body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    engine = moduleRef.get(AutomationsEngine);
    const g = await login('gerente@redzilla.co');
    const o = await login('dueno@sonrisa.co');
    ({ token, accountId } = g);
    ({ token: otroToken, accountId: otraCuenta } = o);
    canalId = (await prisma.channelConnection.findFirstOrThrow({ where: { accountId, type: 'WHATSAPP' }, orderBy: { createdAt: 'asc' } })).id;
    flujoId = (await prisma.automation.create({ data: { accountId, name: `E2 pregunta ${sello}`, isActive: true, trigger: { type: 'TAG_ADDED', tagName: `e2-${sello}` }, graph: grafo } })).id;
  });

  afterAll(async () => {
    const convs = (await prisma.conversation.findMany({ where: { personId: { in: personas } }, select: { id: true } })).map((c) => c.id);
    await prisma.automationRun.deleteMany({ where: { automationId: flujoId } });
    await prisma.automation.deleteMany({ where: { id: flujoId } });
    await prisma.message.deleteMany({ where: { conversationId: { in: convs } } });
    await prisma.conversation.deleteMany({ where: { id: { in: convs } } });
    await prisma.person.deleteMany({ where: { id: { in: personas } } });
    await app.close();
  });

  it('pregunta con botones, espera y deja la ejecución anotada', async () => {
    const { conv, run } = await conversacionConPregunta(1);
    const pregunta = await prisma.message.findFirstOrThrow({ where: { conversationId: conv.id, type: 'INTERACTIVE' } });
    expect(pregunta).toMatchObject({ direction: 'OUTBOUND', body: '¿Qué te interesa?', status: 'SENT', payload: { kind: 'question', buttons: ['Casas', 'Apartamentos'] } });
    expect(run).toMatchObject({ status: 'WAITING', awaitingNodeId: 'q' });
  });

  it('el toque de un botón (por la cola, como un mensaje real) guarda la respuesta en la ficha y sigue por ese botón', async () => {
    const { person, conv, run } = await conversacionConPregunta(2);
    await request(app.getHttpServer())
      .post('/api/dev/simulate/inbound')
      .set(como(token, accountId))
      .send({ channelId: canalId, phone: telefono(2), buttonReply: { id: buttonReplyId(run.id, 'q', 'b2'), title: 'Apartamentos' } })
      .expect(202);
    await esperar(async () => (await prisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).status === 'COMPLETED');
    expect((await prisma.person.findUniqueOrThrow({ where: { id: person.id } })).customFields).toEqual({ empresa: 'ACME', interes: 'Apartamentos' });
    expect(await notas(conv.id)).toEqual(['⚙️ E2 apartamentos']);
  });

  it('escribir otra cosa en vez de tocar un botón sigue como «no respondió» y no guarda nada', async () => {
    const { person, conv, run } = await conversacionConPregunta(3);
    await request(app.getHttpServer()).post('/api/dev/simulate/inbound').set(como(token, accountId)).send({ channelId: canalId, phone: telefono(3), text: 'mejor llámame mañana' }).expect(202);
    await esperar(async () => (await prisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).status === 'COMPLETED');
    expect(await notas(conv.id)).toEqual(['⚙️ E2 sin respuesta']);
    expect((await prisma.person.findUniqueOrThrow({ where: { id: person.id } })).customFields).toEqual({ empresa: 'ACME' });
  });

  it('el tiempo límite sigue por «no respondió» y un toque tardío ya no cambia nada', async () => {
    const { person, conv, run } = await conversacionConPregunta(4);
    expect(await engine.questionTimeout(accountId, run.id, 'q')).toBe(true);
    expect(await notas(conv.id)).toEqual(['⚙️ E2 sin respuesta']);
    await request(app.getHttpServer())
      .post('/api/dev/simulate/inbound')
      .set(como(token, accountId))
      .send({ channelId: canalId, phone: telefono(4), buttonReply: { id: buttonReplyId(run.id, 'q', 'b1'), title: 'Casas' } })
      .expect(202);
    await esperar(async () => (await prisma.message.count({ where: { conversationId: conv.id, direction: 'INBOUND' } })) > 0);
    await new Promise((r) => setTimeout(r, 500));
    expect(await notas(conv.id)).toEqual(['⚙️ E2 sin respuesta']);
    expect((await prisma.person.findUniqueOrThrow({ where: { id: person.id } })).customFields).toEqual({ empresa: 'ACME' });
  });

  it('el toque y el tiempo límite a la vez: un solo camino', async () => {
    const { conv, run } = await conversacionConPregunta(5);
    await Promise.all([
      engine.questionTimeout(accountId, run.id, 'q'),
      engine.onMessage({ accountId, payload: { conversationId: conv.id, personId: run.id, body: 'Casas', messageId: 'x', chosenId: buttonReplyId(run.id, 'q', 'b1') } } as never),
    ]);
    expect((await notas(conv.id)).length).toBe(1);
  });

  it('con la ventana de 24 h cerrada no se envía nada y el flujo sigue por «no respondió»', async () => {
    const { conv, run } = await conversacionConPregunta(6, false);
    expect(await prisma.message.count({ where: { conversationId: conv.id, type: 'INTERACTIVE' } })).toBe(0);
    expect(await notas(conv.id)).toEqual(['⚙️ E2 sin respuesta']);
    expect(JSON.stringify((await prisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).log)).toContain('pregunta no enviada');
  });

  it('otra empresa no puede contestar ni cerrar la pregunta', async () => {
    const { person, conv, run } = await conversacionConPregunta(7);
    expect(await engine.questionTimeout(otraCuenta, run.id, 'q')).toBe(false);
    await engine.onMessage({ accountId: otraCuenta, payload: { conversationId: conv.id, personId: person.id, body: 'Casas', chosenId: buttonReplyId(run.id, 'q', 'b1') } } as never);
    expect(await prisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ status: 'WAITING', awaitingNodeId: 'q' });
    // Y por HTTP: el simulador de otra empresa no encuentra el canal de esta.
    await request(app.getHttpServer()).post('/api/dev/simulate/inbound').set(como(otroToken, otraCuenta)).send({ channelId: canalId, phone: telefono(7), text: 'hola' }).expect(403);
    expect(await prisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ awaitingNodeId: 'q' });
  });
});
