/**
 * Lecciones de la cuenta y «Corregir», de punta a punta por HTTP y con la base (plan ia-aprende-de-verdad, T005):
 * permisos por cargo, una cuenta no toca a otra, «Corregir» no envía nada al cliente y solo las lecciones activas
 * influyen.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { AiLessonsService } from '../src/modules/ai/ai-lessons.service.js';

describe('Lecciones y «Corregir» (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let lessons: AiLessonsService;
  let propietario = { token: '', accountId: '', userId: '' };
  let gerente = { token: '', accountId: '', userId: '' };
  let asesor = { token: '', accountId: '', userId: '' };
  let observador = { token: '', accountId: '', userId: '' };
  let otraEmpresa = { token: '', accountId: '', userId: '' };
  let conversationId = '';

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string, userId: res.body.user.id as string };
  };
  const como = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const http = () => request(app.getHttpServer());
  const leccion = (accountId: string, text: string, status: 'PENDING' | 'ACTIVE' | 'DISABLED' = 'PENDING') =>
    prisma.aiLesson.create({ data: { accountId, text, textKey: text.toLowerCase().replace(/[^a-z0-9 ]/g, ''), origin: 'AUTO', sourceSuggestionIds: [], status, activatedAt: status === 'ACTIVE' ? new Date() : null } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    lessons = moduleRef.get(AiLessonsService);
    propietario = await login('daniel@redzilla.co');
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor2@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
    // Un chat que NO es del asesor 2 (los asesores solo ven lo suyo).
    conversationId = (await prisma.conversation.findFirstOrThrow({ where: { accountId: gerente.accountId, OR: [{ assigneeId: null }, { assigneeId: { not: asesor.userId } }] }, orderBy: { createdAt: 'asc' } })).id;
  });

  afterEach(async () => {
    const cuentas = { in: [propietario.accountId, otraEmpresa.accountId] };
    await prisma.aiLesson.deleteMany({ where: { accountId: cuentas } });
    await prisma.aiSuggestion.deleteMany({ where: { accountId: cuentas } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('dueño aprueba con el texto editado, desactiva y descarta; queda quién y cuándo (AC5)', async () => {
    const a = await leccion(propietario.accountId, 'tutea al cliente');
    const aprobada = await http().patch(`/api/ai/lessons/${a.id}`).set(como(propietario)).send({ action: 'approve', text: 'Tutea siempre al cliente' }).expect(200);
    expect(aprobada.body).toMatchObject({ status: 'ACTIVE', text: 'Tutea siempre al cliente', decidedById: propietario.userId });
    expect(aprobada.body.activatedAt).toBeTruthy();
    const apagada = await http().patch(`/api/ai/lessons/${a.id}`).set(como(propietario)).send({ action: 'disable' }).expect(200);
    expect(apagada.body.status).toBe('DISABLED');
    const b = await leccion(propietario.accountId, 'otra regla');
    await http().patch(`/api/ai/lessons/${b.id}`).set(como(propietario)).send({ action: 'discard' }).expect(200);
    await http().patch(`/api/ai/lessons/${b.id}`).set(como(propietario)).send({ action: 'approve' }).expect(409);
  });

  it('solo las activas entran al contexto de la IA, y solo las de esa cuenta (AC2, AC3, AC9)', async () => {
    await leccion(propietario.accountId, 'activa de mi cuenta', 'ACTIVE');
    await leccion(propietario.accountId, 'por aprobar de mi cuenta');
    await leccion(propietario.accountId, 'apagada de mi cuenta', 'DISABLED');
    await leccion(otraEmpresa.accountId, 'activa de la otra cuenta', 'ACTIVE');
    expect(await lessons.activeForPrompt(propietario.accountId)).toEqual(['activa de mi cuenta']);
    expect(await lessons.activeForPrompt(otraEmpresa.accountId)).toEqual(['activa de la otra cuenta']);
  });

  it('permisos: gerente ve pero no cambia; asesor y observador no ven ni cambian (AC5)', async () => {
    const l = await leccion(propietario.accountId, 'una regla');
    const lista = await http().get('/api/ai/lessons').set(como(gerente)).expect(200);
    expect(lista.body.pending.map((x: { text: string }) => x.text)).toEqual(['una regla']);
    await http().patch(`/api/ai/lessons/${l.id}`).set(como(gerente)).send({ action: 'approve' }).expect(403);
    await http().post('/api/ai/lessons/propose').set(como(gerente)).expect(403);
    for (const u of [asesor, observador]) {
      await http().get('/api/ai/lessons').set(como(u)).expect(403);
      await http().patch(`/api/ai/lessons/${l.id}`).set(como(u)).send({ action: 'approve' }).expect(403);
    }
    expect((await prisma.aiLesson.findUniqueOrThrow({ where: { id: l.id } })).status).toBe('PENDING');
  });

  it('una cuenta no ve ni toca las lecciones de otra (AC9)', async () => {
    const ajenaL = await leccion(otraEmpresa.accountId, 'regla de la otra');
    const lista = await http().get('/api/ai/lessons').set(como(propietario)).expect(200);
    expect(lista.body.pending).toHaveLength(0);
    await http().patch(`/api/ai/lessons/${ajenaL.id}`).set(como(propietario)).send({ action: 'approve' }).expect(404);
  });

  it('el tope de lecciones activas se respeta al aprobar (AC4)', async () => {
    for (let i = 0; i < 20; i++) await leccion(propietario.accountId, `regla activa ${i}`, 'ACTIVE');
    const una = await leccion(propietario.accountId, 'una más');
    await http().patch(`/api/ai/lessons/${una.id}`).set(como(propietario)).send({ action: 'approve' }).expect(409);
  });

  it('proponer sin correcciones nuevas no crea nada ni llama a la IA (AC1)', async () => {
    const r = await http().post('/api/ai/lessons/propose').set(como(propietario)).expect(200);
    expect(r.body).toEqual({ created: 0 });
  });

  it('«Corregir» rehace la propuesta, no envía nada al cliente y solo crea lección si se marca (AC6, AC7)', async () => {
    const mensajesAntes = await prisma.message.count({ where: { conversationId } });
    const vieja = await prisma.aiSuggestion.create({ data: { accountId: gerente.accountId, conversationId, source: 'BUTTON', text: 'Hola, ¡cuánto gusto!', model: 'mock' } });
    const r = await http().post(`/api/ai/conversations/${conversationId}/correct`).set(como(gerente)).send({ feedback: 'Más corto, sin exclamaciones', asLesson: true }).expect(200);
    expect(r.body.text).toBeTruthy();
    // La corrección queda en la propuesta mala (la reemplazada): es de ella de donde se aprende.
    const reemplazada = await prisma.aiSuggestion.findUniqueOrThrow({ where: { id: vieja.id } });
    expect(reemplazada.status).toBe('SUPERSEDED');
    expect(reemplazada.correction).toBe('Más corto, sin exclamaciones');
    const nueva = await prisma.aiSuggestion.findFirstOrThrow({ where: { conversationId, status: 'PENDING' } });
    expect(nueva.correction).toBeNull();
    expect(r.body.lessonCreated).toBe(true);
    expect(await prisma.message.count({ where: { conversationId } })).toBe(mensajesAntes);
    const hechas = await prisma.aiLesson.findMany({ where: { accountId: gerente.accountId } });
    expect(hechas).toHaveLength(1);
    expect(hechas[0]).toMatchObject({ status: 'PENDING', origin: 'CORRECTION', text: 'Más corto, sin exclamaciones', sourceSuggestionIds: [vieja.id] });
    // Sin marcar «lección», no se crea ninguna.
    await http().post(`/api/ai/conversations/${conversationId}/correct`).set(como(gerente)).send({ feedback: 'Otro tono' }).expect(200);
    expect(await prisma.aiLesson.count({ where: { accountId: gerente.accountId } })).toBe(1);
  });

  it('«Corregir» pide una frase, no deja corregir sin propuesta, ni chats que no ve esa persona, ni al observador (AC6)', async () => {
    await http().post(`/api/ai/conversations/${conversationId}/correct`).set(como(gerente)).send({ feedback: '   ' }).expect(400);
    await http().post(`/api/ai/conversations/${conversationId}/correct`).set(como(gerente)).send({ feedback: 'Más corto' }).expect(404); // sin propuesta pendiente
    await prisma.aiSuggestion.create({ data: { accountId: gerente.accountId, conversationId, source: 'BUTTON', text: 'x', model: 'mock' } });
    await http().post(`/api/ai/conversations/${conversationId}/correct`).set(como(asesor)).send({ feedback: 'Más corto' }).expect(404); // chat que el asesor no ve
    await http().post(`/api/ai/conversations/${conversationId}/correct`).set(como(observador)).send({ feedback: 'Más corto' }).expect(403);
    await http().post(`/api/ai/conversations/${conversationId}/correct`).set(como(otraEmpresa)).send({ feedback: 'Más corto' }).expect(404); // chat de otra cuenta
  });

  it('el entrenamiento trae la mejora y avisa que faltan datos cuando no hay (AC8)', async () => {
    const r = await http().get('/api/ai/training').set(como(gerente)).expect(200);
    expect(r.body.improvement).toMatchObject({ before: null, after: null, needed: 20, activatedAt: null });
  });
});
