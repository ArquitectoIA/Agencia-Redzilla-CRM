/**
 * Secuencias de seguimiento (E1) contra la base de demo: permisos, aislamiento entre empresas (regla 7), inscripción a mano,
 * por etiqueta (también en lote) y desde un flujo, y la parada sola cuando el contacto responde. Ninguna prueba envía por Meta:
 * los casos que llegan a enviar se detienen antes (respondió, no quiere mensajes) o se prueban con su unidad.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { SequencesRunner } from '../src/modules/sequences/sequences.runner.js';
import { AutomationsEngine } from '../src/modules/automations/automations.engine.js';

type User = { token: string; accountId: string };
const STEP = { waitDays: 0, text: 'Hola, ¿pudiste ver la propuesta?', templateName: 'seguimiento', templateLanguage: 'es' };

describe('Secuencias (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let runner: SequencesRunner;
  let owner: User;
  let advisor: User;
  let other: User;
  let persons: string[] = [];
  const created: string[] = [];

  const as = (u: User) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const server = () => app.getHttpServer();
  async function login(email: string): Promise<User> {
    const res = await request(server()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0].id };
  }
  async function newSequence(extra: Record<string, unknown> = {}, on = true) {
    const res = await request(server()).post('/api/sequences').set(as(owner)).send({ name: 'Seguimiento e2e', steps: [STEP, { ...STEP, waitDays: 3 }], ...extra }).expect(201);
    created.push(res.body.id);
    if (on) await request(server()).patch(`/api/sequences/${res.body.id}`).set(as(owner)).send({ isActive: true }).expect(200);
    return res.body.id as string;
  }
  const enroll = (u: User, id: string, personIds: string[]) => request(server()).post(`/api/sequences/${id}/enroll`).set(as(u)).send({ personIds });
  const enrollmentOf = (sequenceId: string, personId: string) => prisma.sequenceEnrollment.findFirstOrThrow({ where: { sequenceId, personId }, orderBy: { startedAt: 'desc' } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    runner = app.get(SequencesRunner);
    owner = await login('daniel@redzilla.co');
    advisor = await login('asesor1@redzilla.co');
    other = await login('dueno@sonrisa.co');
    persons = (await prisma.person.findMany({ where: { accountId: owner.accountId, mergedIntoId: null, optedOutAt: null, blockedAt: null }, take: 4, orderBy: { createdAt: 'asc' }, select: { id: true } })).map((p) => p.id);
  });

  afterAll(async () => {
    await prisma.sequence.deleteMany({ where: { id: { in: created } } });
    await prisma.person.updateMany({ where: { id: { in: persons } }, data: { optedOutAt: null } });
    await app.close();
  });

  it('un asesor no puede ver ni crear secuencias', async () => {
    await request(server()).get('/api/sequences').set(as(advisor)).expect(403);
    await request(server()).post('/api/sequences').set(as(advisor)).send({ name: 'Nope', steps: [STEP] }).expect(403);
  });

  it('valida los pasos: al menos uno, espera de 0 a 30 días, texto y plantilla obligatorios', async () => {
    const post = (b: object) => request(server()).post('/api/sequences').set(as(owner)).send(b);
    await post({ name: 'Sin pasos', steps: [] }).expect(400);
    await post({ name: 'Mucha espera', steps: [{ ...STEP, waitDays: 31 }] }).expect(400);
    await post({ name: 'Sin plantilla', steps: [{ ...STEP, templateName: '' }] }).expect(400);
    await post({ name: 'Sin texto', steps: [{ ...STEP, text: ' ' }] }).expect(400);
  });

  it('otra cuenta no ve, edita, borra, inscribe ni detiene la secuencia (aislamiento)', async () => {
    const id = await newSequence();
    const { body: list } = await request(server()).get('/api/sequences').set(as(other)).expect(200);
    expect(list.map((s: { id: string }) => s.id)).not.toContain(id);
    await request(server()).get(`/api/sequences/${id}`).set(as(other)).expect(404);
    await request(server()).patch(`/api/sequences/${id}`).set(as(other)).send({ name: 'Mía ahora' }).expect(404);
    await request(server()).get(`/api/sequences/${id}/enrollments`).set(as(other)).expect(404);
    await enroll(other, id, persons).expect(404);
    await request(server()).post(`/api/sequences/${id}/enrollments/cualquiera/stop`).set(as(other)).expect(404);
    await request(server()).delete(`/api/sequences/${id}`).set(as(other)).expect(404);
    await request(server()).get(`/api/sequences/${id}`).set(as(owner)).expect(200);
  });

  it('no deja usar la etiqueta o el canal de otra cuenta', async () => {
    const foreignTag = await prisma.tag.findFirstOrThrow({ where: { accountId: other.accountId } });
    const foreignChannel = await prisma.channelConnection.findFirst({ where: { accountId: other.accountId } });
    await request(server()).post('/api/sequences').set(as(owner)).send({ name: 'Etiqueta ajena', steps: [STEP], tagId: foreignTag.id }).expect(422);
    if (foreignChannel) await request(server()).post('/api/sequences').set(as(owner)).send({ name: 'Canal ajeno', steps: [STEP], channelId: foreignChannel.id }).expect(422);
  });

  it('nace apagada, no inscribe mientras está apagada y al encenderla sí; una persona no entra dos veces', async () => {
    const id = await newSequence({}, false);
    expect((await request(server()).get(`/api/sequences/${id}`).set(as(owner))).body.isActive).toBe(false);
    await enroll(owner, id, [persons[0]!]).expect(409);
    await request(server()).patch(`/api/sequences/${id}`).set(as(owner)).send({ isActive: true }).expect(200);
    const first = await enroll(owner, id, [persons[0]!, 'no-existe']).expect(200);
    expect(first.body).toMatchObject({ enrolled: 1, skipped: { notFound: 1, alreadyIn: 0 } });
    const again = await enroll(owner, id, [persons[0]!]).expect(200);
    expect(again.body).toMatchObject({ enrolled: 0, skipped: { alreadyIn: 1 } });
  });

  it('no inscribe a quien pidió no recibir más', async () => {
    const id = await newSequence();
    await prisma.person.update({ where: { id: persons[1]! }, data: { optedOutAt: new Date() } });
    const res = await enroll(owner, id, [persons[1]!]).expect(200);
    expect(res.body).toMatchObject({ enrolled: 0, skipped: { optedOut: 1 } });
    await prisma.person.update({ where: { id: persons[1]! }, data: { optedOutAt: null } });
  });

  it('se detiene sola si el contacto responde, y no sale ningún mensaje', async () => {
    const id = await newSequence();
    const personId = persons[2]!;
    await enroll(owner, id, [personId]).expect(200);
    const e = await enrollmentOf(id, personId);
    let conv = await prisma.conversation.findFirst({ where: { accountId: owner.accountId, personId } });
    const channel = await prisma.channelConnection.findFirstOrThrow({ where: { accountId: owner.accountId } });
    conv ??= await prisma.conversation.create({ data: { accountId: owner.accountId, personId, channelId: channel.id, status: 'RESOLVED' } });
    const before = await prisma.message.count({ where: { conversationId: conv.id } });
    // El contacto responde después de entrar (sin que llegue el aviso en vivo: lo detecta la revisión de antes de enviar).
    await prisma.conversation.update({ where: { id: conv.id }, data: { lastInboundAt: new Date(e.startedAt.getTime() + 60_000) } });
    const { sent } = await runner.tick(new Date(Date.now() + 60_000), [owner.accountId], [id]);
    expect(sent).toBe(0);
    expect(await enrollmentOf(id, personId)).toMatchObject({ status: 'STOPPED', stopReason: 'REPLIED' });
    expect(await prisma.message.count({ where: { conversationId: conv.id } })).toBe(before);
    await prisma.conversation.update({ where: { id: conv.id }, data: { lastInboundAt: null } });
  });

  it('el aviso en vivo de un mensaje recibido también la detiene al momento', async () => {
    const id = await newSequence();
    const personId = persons[3]!;
    await enroll(owner, id, [personId]).expect(200);
    await runner.onMessage({ accountId: owner.accountId, payload: { personId } } as never);
    expect(await enrollmentOf(id, personId)).toMatchObject({ status: 'STOPPED', stopReason: 'REPLIED' });
  });

  it('por etiqueta entra quien la recibe después de encender, también en lote, y no se repite', async () => {
    const tag = await prisma.tag.create({ data: { accountId: owner.accountId, name: `seq-e2e-${Date.now()}` } });
    try {
      const id = await newSequence({ tagId: tag.id }, false);
      // Etiquetada ANTES de encender: no entra.
      await prisma.personTag.create({ data: { accountId: owner.accountId, personId: persons[0]!, tagId: tag.id } });
      await request(server()).patch(`/api/sequences/${id}`).set(as(owner)).send({ isActive: true }).expect(200);
      await new Promise((r) => setTimeout(r, 20));
      // En lote, sin aviso «lead.tagged»: entra por la revisión del reloj.
      await prisma.personTag.createMany({ data: [persons[1]!, persons[2]!].map((personId) => ({ accountId: owner.accountId, personId, tagId: tag.id })) });
      await runner.tick(new Date(Date.now() + 1000), [owner.accountId], [id]);
      await runner.tick(new Date(Date.now() + 1000), [owner.accountId], [id]);
      const rows = await prisma.sequenceEnrollment.findMany({ where: { sequenceId: id } });
      const ids = rows.map((r) => r.personId);
      expect(ids).toContain(persons[1]);
      expect(ids).toContain(persons[2]);
      expect(ids).not.toContain(persons[0]);
      expect(rows.every((r) => r.source === 'TAG')).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
    } finally {
      await prisma.personTag.deleteMany({ where: { tagId: tag.id } });
      await prisma.tag.delete({ where: { id: tag.id } });
    }
  });

  it('un flujo puede inscribir al contacto con el paso «Iniciar secuencia»', async () => {
    const id = await newSequence();
    const personId = persons[0]!;
    const channel = await prisma.channelConnection.findFirstOrThrow({ where: { accountId: owner.accountId } });
    const conv = (await prisma.conversation.findFirst({ where: { accountId: owner.accountId, personId } })) ?? (await prisma.conversation.create({ data: { accountId: owner.accountId, personId, channelId: channel.id, status: 'RESOLVED' } }));
    const graph = {
      nodes: [
        { id: 't', position: { x: 0, y: 0 }, data: { kind: 'trigger' } },
        { id: 'a', position: { x: 0, y: 80 }, data: { kind: 'action', action: 'start_sequence', sequenceId: id } },
      ],
      edges: [{ id: 'e', source: 't', target: 'a' }],
    };
    const flow = await request(server()).post('/api/automations').set(as(owner)).send({ name: 'Flujo e2e secuencia', trigger: { type: 'TAG_ADDED' }, graph, isActive: true }).expect(201);
    try {
      await app.get(AutomationsEngine).runManually(owner.accountId, flow.body.id, conv.id);
      expect((await enrollmentOf(id, personId)).source).toBe('FLOW');
    } finally {
      await prisma.automation.delete({ where: { id: flow.body.id } });
    }
  });

  it('editar los pasos no reinicia a quien ya está dentro; apagar la secuencia pausa los envíos', async () => {
    const id = await newSequence();
    const personId = persons[1]!;
    await enroll(owner, id, [personId]).expect(200);
    await request(server()).patch(`/api/sequences/${id}`).set(as(owner)).send({ steps: [STEP, STEP, STEP] }).expect(200);
    expect(await enrollmentOf(id, personId)).toMatchObject({ status: 'ACTIVE', stepIndex: 0 });
    await request(server()).patch(`/api/sequences/${id}`).set(as(owner)).send({ isActive: false }).expect(200);
    const { sent } = await runner.tick(new Date(Date.now() + 86_400_000), [owner.accountId], [id]);
    expect(sent).toBe(0);
    expect(await enrollmentOf(id, personId)).toMatchObject({ status: 'ACTIVE', stepIndex: 0 });
  });

  it('se puede sacar a mano a un contacto de la secuencia', async () => {
    const id = await newSequence();
    await enroll(owner, id, [persons[2]!]).expect(200);
    const { body } = await request(server()).get(`/api/sequences/${id}/enrollments`).set(as(owner)).expect(200);
    await request(server()).post(`/api/sequences/${id}/enrollments/${body[0].id}/stop`).set(as(owner)).expect(204);
    expect(await enrollmentOf(id, persons[2]!)).toMatchObject({ status: 'STOPPED', stopReason: 'MANUAL' });
  });
});
