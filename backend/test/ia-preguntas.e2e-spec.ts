/**
 * Preguntas sin respuesta (D4), de punta a punta por HTTP y con la base: permisos por cargo, una cuenta no ve ni
 * responde las preguntas de otra, y al responder nace una lección por aprobar.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { AiQuestionsService } from '../src/modules/ai/ai-questions.service.js';

describe('Preguntas sin respuesta (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let questions: AiQuestionsService;
  let propietario = { token: '', accountId: '', userId: '' };
  let gerente = { token: '', accountId: '', userId: '' };
  let asesor = { token: '', accountId: '', userId: '' };
  let observador = { token: '', accountId: '', userId: '' };
  let otraEmpresa = { token: '', accountId: '', userId: '' };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string, userId: res.body.user.id as string };
  };
  const como = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const http = () => request(app.getHttpServer());
  const pregunta = (accountId: string, question: string) => prisma.aiUnansweredQuestion.create({ data: { accountId, conversationId: `chat-${question}`, question } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    questions = moduleRef.get(AiQuestionsService);
    propietario = await login('daniel@redzilla.co');
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor2@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
  });

  afterEach(async () => {
    const cuentas = { in: [propietario.accountId, otraEmpresa.accountId] };
    await prisma.aiUnansweredQuestion.deleteMany({ where: { accountId: cuentas } });
    await prisma.aiLesson.deleteMany({ where: { accountId: cuentas } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('lo que la IA no supo responder aparece en la lista y, al responder, como lección por aprobar', async () => {
    expect(await questions.record(propietario.accountId, 'c-1', '¿Tienen garantía de 2 años?')).toBe(true);
    const lista = await http().get('/api/ai/questions').set(como(propietario)).expect(200);
    expect(lista.body.pending.map((q: { question: string }) => q.question)).toEqual(['¿Tienen garantía de 2 años?']);
    const id = lista.body.pending[0].id as string;

    const r = await http().post(`/api/ai/questions/${id}/answer`).set(como(propietario)).send({ answer: 'Sí, 12 meses desde la compra.' }).expect(200);
    expect(r.body.lessonCreated).toBe(true);

    const lecciones = await http().get('/api/ai/lessons').set(como(propietario)).expect(200);
    expect(lecciones.body.pending).toHaveLength(1);
    expect(lecciones.body.pending[0]).toMatchObject({ origin: 'QUESTION', status: 'PENDING', text: 'Si preguntan «¿Tienen garantía de 2 años?»: Sí, 12 meses desde la compra.' });
    const despues = await http().get('/api/ai/questions').set(como(propietario)).expect(200);
    expect(despues.body.pending).toHaveLength(0);
    expect(despues.body.resolved[0]).toMatchObject({ status: 'ANSWERED', answer: 'Sí, 12 meses desde la compra.' });
    // Por aprobar no es activa: la IA todavía no la usa.
    const activas = await prisma.aiLesson.count({ where: { accountId: propietario.accountId, status: 'ACTIVE' } });
    expect(activas).toBe(0);
  });

  it('una cuenta no ve, responde ni descarta las preguntas de otra', async () => {
    const ajena = await pregunta(otraEmpresa.accountId, '¿Atienden domingos?');
    const lista = await http().get('/api/ai/questions').set(como(propietario)).expect(200);
    expect(lista.body.pending).toHaveLength(0);
    await http().post(`/api/ai/questions/${ajena.id}/answer`).set(como(propietario)).send({ answer: 'Sí' }).expect(404);
    await http().post(`/api/ai/questions/${ajena.id}/discard`).set(como(propietario)).expect(404);
    const intacta = await prisma.aiUnansweredQuestion.findUniqueOrThrow({ where: { id: ajena.id } });
    expect(intacta.status).toBe('PENDING');
    expect(await prisma.aiLesson.count({ where: { accountId: { in: [propietario.accountId, otraEmpresa.accountId] } } })).toBe(0);
  });

  it('permisos: dueño y gerente responden; asesor y observador no ven ni responden', async () => {
    const q = await pregunta(propietario.accountId, '¿Hacen factura electrónica?');
    for (const u of [asesor, observador]) {
      await http().get('/api/ai/questions').set(como(u)).expect(403);
      await http().post(`/api/ai/questions/${q.id}/answer`).set(como(u)).send({ answer: 'Sí' }).expect(403);
      await http().post(`/api/ai/questions/${q.id}/discard`).set(como(u)).expect(403);
    }
    await http().get('/api/ai/questions').set(como(gerente)).expect(200);
    await http().post(`/api/ai/questions/${q.id}/answer`).set(como(gerente)).send({ answer: 'Sí, la enviamos al correo.' }).expect(200);
  });

  it('la respuesta tiene tope: vacía o de más de 180 caracteres se rechaza y no crea lección', async () => {
    const q = await pregunta(propietario.accountId, '¿Hacen envíos?');
    await http().post(`/api/ai/questions/${q.id}/answer`).set(como(propietario)).send({ answer: '   ' }).expect(400);
    await http().post(`/api/ai/questions/${q.id}/answer`).set(como(propietario)).send({ answer: 'x'.repeat(181) }).expect(400);
    expect(await prisma.aiLesson.count({ where: { accountId: propietario.accountId } })).toBe(0);
    await http().post(`/api/ai/questions/${q.id}/answer`).set(como(propietario)).send({ answer: 'x'.repeat(180) }).expect(200);
  });

  it('una pregunta ya resuelta no se responde dos veces; descartar no crea lección', async () => {
    const a = await pregunta(propietario.accountId, 'pregunta a');
    await http().post(`/api/ai/questions/${a.id}/answer`).set(como(propietario)).send({ answer: 'Respuesta' }).expect(200);
    await http().post(`/api/ai/questions/${a.id}/answer`).set(como(propietario)).send({ answer: 'Otra' }).expect(409);
    const b = await pregunta(propietario.accountId, 'pregunta b');
    await http().post(`/api/ai/questions/${b.id}/discard`).set(como(propietario)).expect(200);
    expect(await prisma.aiLesson.count({ where: { accountId: propietario.accountId } })).toBe(1);
  });
});
