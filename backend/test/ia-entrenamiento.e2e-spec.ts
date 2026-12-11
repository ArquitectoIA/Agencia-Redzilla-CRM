/**
 * Propuestas de la IA y acierto del modo entrenamiento, de punta a punta por HTTP contra la base de demostración:
 * ver y descartar la propuesta pendiente, el acierto, y los permisos (observador, asesor sin ese chat, otra empresa;
 * regla 7 de la constitución). No llega nada a ningún cliente.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Propuestas de la IA y modo entrenamiento (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let gerente = { token: '', accountId: '' };
  let asesor = { token: '', accountId: '', userId: '' };
  let observador = { token: '', accountId: '' };
  let otraEmpresa = { token: '', accountId: '' };
  let conversationId = '';
  let trainingAntes = false;

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string, userId: res.body.user.id as string };
  };
  const como = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const url = () => `/api/ai/conversations/${conversationId}/suggestion`;
  const propuesta = (text = 'Hola, con gusto te ayudo.') =>
    prisma.aiSuggestion.create({ data: { accountId: gerente.accountId, conversationId, source: 'TRAINING', text, model: 'mock' } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor2@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
    // Un chat que NO es del asesor 2 (los asesores solo ven lo suyo).
    const conversation = await prisma.conversation.findFirstOrThrow({ where: { accountId: gerente.accountId, OR: [{ assigneeId: null }, { assigneeId: { not: asesor.userId } }] }, orderBy: { createdAt: 'asc' } });
    conversationId = conversation.id;
    trainingAntes = (await prisma.aiAgentConfig.findUnique({ where: { accountId: gerente.accountId } }))?.trainingMode ?? false;
  });

  afterEach(async () => {
    await prisma.aiSuggestion.deleteMany({ where: { accountId: gerente.accountId } });
  });

  afterAll(async () => {
    await prisma.aiAgentConfig.updateMany({ where: { accountId: gerente.accountId }, data: { trainingMode: trainingAntes } });
    await app.close();
  });

  it('devuelve la propuesta pendiente del chat, sin datos internos', async () => {
    const p = await propuesta();
    const res = await request(app.getHttpServer()).get(url()).set(como(gerente)).expect(200);
    expect(res.body).toMatchObject({ id: p.id, text: 'Hola, con gusto te ayudo.', source: 'TRAINING' });
    expect(res.body.accountId).toBeUndefined();
  });

  it('sin propuesta pendiente devuelve vacío', async () => {
    const res = await request(app.getHttpServer()).get(url()).set(como(gerente)).expect(200);
    expect(res.body.id).toBeUndefined();
  });

  it('descartar la deja «no usada» y ya no aparece', async () => {
    const p = await propuesta();
    await request(app.getHttpServer()).delete(url()).set(como(gerente)).expect(204);
    const fila = await prisma.aiSuggestion.findUniqueOrThrow({ where: { id: p.id } });
    expect(fila.status).toBe('UNUSED');
    expect(fila.resolvedAt).not.toBeNull();
    const res = await request(app.getHttpServer()).get(url()).set(como(gerente)).expect(200);
    expect(res.body.id).toBeUndefined();
  });

  it('otra empresa recibe 404 al ver y al descartar, y la propuesta no se toca', async () => {
    const p = await propuesta();
    await request(app.getHttpServer()).get(url()).set(como(otraEmpresa)).expect(404);
    await request(app.getHttpServer()).delete(url()).set(como(otraEmpresa)).expect(404);
    expect((await prisma.aiSuggestion.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
  });

  it('un asesor sin ese chat recibe 404 al ver y al descartar', async () => {
    const p = await propuesta();
    await request(app.getHttpServer()).get(url()).set(como(asesor)).expect(404);
    await request(app.getHttpServer()).delete(url()).set(como(asesor)).expect(404);
    expect((await prisma.aiSuggestion.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
  });

  it('un asesor sin ese chat recibe 404 al pedir «Sugerir» y la propuesta pendiente no se toca', async () => {
    const p = await propuesta();
    await request(app.getHttpServer()).post(`/api/ai/conversations/${conversationId}/suggest`).set(como(asesor)).expect(404);
    expect((await prisma.aiSuggestion.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
    expect(await prisma.aiSuggestion.count({ where: { conversationId } })).toBe(1);
  });

  it('el observador no puede ver ni descartar (403)', async () => {
    await propuesta();
    await request(app.getHttpServer()).get(url()).set(como(observador)).expect(403);
    await request(app.getHttpServer()).delete(url()).set(como(observador)).expect(403);
  });

  it('el acierto cuenta las resueltas de esa cuenta y solo lo ven dueño, administrador y gerente', async () => {
    const base = { accountId: gerente.accountId, conversationId, source: 'TRAINING' as const, text: 'x', model: 'mock' };
    await prisma.aiSuggestion.createMany({
      data: [
        { ...base, status: 'SENT_AS_IS', similarity: 1, resolvedAt: new Date() },
        { ...base, status: 'EDITED', similarity: 0.9, resolvedAt: new Date() },
        { ...base, status: 'UNUSED', similarity: 0, resolvedAt: new Date() },
      ],
    });
    const res = await request(app.getHttpServer()).get('/api/ai/training').set(como(gerente)).expect(200);
    expect(res.body).toMatchObject({ resolved: 3, hits: 2, ready: false, windowSize: 50 });
    expect(res.body.accuracy).toBeCloseTo(2 / 3, 5);
    const otra = await request(app.getHttpServer()).get('/api/ai/training').set(como(otraEmpresa)).expect(200);
    expect(otra.body.resolved).toBe(0);
    await request(app.getHttpServer()).get('/api/ai/training').set(como(asesor)).expect(403);
    await request(app.getHttpServer()).get('/api/ai/training').set(como(observador)).expect(403);
  });

  it('el modo entrenamiento se guarda con la configuración y lo cambia solo quien administra', async () => {
    const actual = await request(app.getHttpServer()).get('/api/ai/config').set(como(gerente)).expect(200);
    expect(typeof actual.body.trainingMode).toBe('boolean');
    await request(app.getHttpServer()).put('/api/ai/config').set(como(gerente)).send({ trainingMode: true }).expect(403);
  });
});
