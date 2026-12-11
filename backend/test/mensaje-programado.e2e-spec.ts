/**
 * El «siguiente mensaje» programado, de punta a punta por HTTP, contra la base de demostración: la hora tope por la
 * ventana de 24 h, un solo mensaje activo (reemplazo), cancelar, que el observador no pueda y que otra empresa no lo vea
 * (regla 7 de la constitución). No llega nada al cliente: aquí solo se programa; el envío real se prueba con pruebas
 * unitarias del programador.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Siguiente mensaje programado (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let gerente = { token: '', accountId: '' };
  let observador = { token: '', accountId: '' };
  let otraEmpresa = { token: '', accountId: '' };
  let conversationId = '';
  let lastInboundAntes: Date | null = null;
  const HORA = 3_600_000;

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  };
  const como = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const url = () => `/api/conversations/${conversationId}/next-message`;
  const programar = (u: { token: string; accountId: string }, body: string, runAt: Date) =>
    request(app.getHttpServer()).put(url()).set(como(u)).send({ body, runAt: runAt.toISOString() });
  const enHoras = (h: number) => new Date(Date.now() + h * HORA);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    gerente = await login('gerente@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');

    // Una conversación de WhatsApp de la cuenta con la ventana abierta: el cliente escribió hace 1 hora.
    const conversation = await prisma.conversation.findFirstOrThrow({ where: { accountId: gerente.accountId, channel: { type: 'WHATSAPP' } }, orderBy: { createdAt: 'asc' } });
    conversationId = conversation.id;
    lastInboundAntes = conversation.lastInboundAt;
    await prisma.conversation.update({ where: { id: conversationId }, data: { lastInboundAt: enHoras(-1) } });
  });

  afterEach(async () => {
    await prisma.scheduledReminder.deleteMany({ where: { conversationId, kind: 'TEXT' } });
  });

  afterAll(async () => {
    await prisma.conversation.update({ where: { id: conversationId }, data: { lastInboundAt: lastInboundAntes } });
    await app.close();
  });

  it('programa un texto antes del cierre de la ventana y lo devuelve al consultarlo', async () => {
    const res = await programar(gerente, '  Hola, ¿pudo revisar la propuesta?  ', enHoras(2)).expect(200);
    expect(res.body).toMatchObject({ kind: 'TEXT', status: 'PENDING', body: 'Hola, ¿pudo revisar la propuesta?', conversationId });
    const visto = await request(app.getHttpServer()).get(url()).set(como(gerente)).expect(200);
    expect(visto.body).toMatchObject({ id: res.body.id, body: 'Hola, ¿pudo revisar la propuesta?' });
  });

  it('al programar se cierra solo la siguiente acción abierta de ese chat; otras tareas y otros chats quedan igual', async () => {
    const otra = await prisma.conversation.findFirstOrThrow({ where: { accountId: gerente.accountId, id: { not: conversationId } }, select: { id: true } });
    const base = { accountId: gerente.accountId, assigneeId: (await prisma.membership.findFirstOrThrow({ where: { accountId: gerente.accountId, isActive: true }, select: { userId: true } })).userId, dueAt: enHoras(5) };
    const mia = await prisma.task.create({ data: { ...base, conversationId, title: 'e2e siguiente accion', isNextAction: true } });
    const comun = await prisma.task.create({ data: { ...base, conversationId, title: 'e2e tarea comun' } });
    const ajena = await prisma.task.create({ data: { ...base, conversationId: otra.id, title: 'e2e siguiente accion de otro chat', isNextAction: true } });
    try {
      await programar(gerente, 'Hola', enHoras(2)).expect(200);
      const estados = await prisma.task.findMany({ where: { id: { in: [mia.id, comun.id, ajena.id] } }, select: { id: true, status: true } });
      const de = (id: string) => estados.find((t) => t.id === id)?.status;
      expect(de(mia.id)).not.toBe('OPEN');
      expect(de(comun.id)).toBe('OPEN');
      expect(de(ajena.id)).toBe('OPEN');
    } finally {
      await prisma.task.deleteMany({ where: { id: { in: [mia.id, comun.id, ajena.id] } } });
    }
  });

  it('sin nada programado, la consulta devuelve vacío', async () => {
    const visto = await request(app.getHttpServer()).get(url()).set(como(gerente)).expect(200);
    expect(visto.body?.id).toBeUndefined();
  });

  it('rechaza una hora después del cierre de la ventana (23 h desde ahora, con la ventana cerrando en 23 h)', async () => {
    const res = await programar(gerente, 'Hola', enHoras(23.5)).expect(422);
    expect(res.body).toMatchObject({ code: 'AFTER_WINDOW' });
    expect(await prisma.scheduledReminder.count({ where: { conversationId, kind: 'TEXT' } })).toBe(0);
  });

  it('rechaza programar con la ventana cerrada', async () => {
    await prisma.conversation.update({ where: { id: conversationId }, data: { lastInboundAt: enHoras(-30) } });
    try {
      const res = await programar(gerente, 'Hola', enHoras(1)).expect(422);
      expect(res.body).toMatchObject({ code: 'WINDOW_CLOSED' });
    } finally {
      await prisma.conversation.update({ where: { id: conversationId }, data: { lastInboundAt: enHoras(-1) } });
    }
  });

  it('programar otro reemplaza al pendiente: queda uno solo activo', async () => {
    const primero = await programar(gerente, 'Primero', enHoras(2)).expect(200);
    const segundo = await programar(gerente, 'Segundo', enHoras(3)).expect(200);
    const activos = await prisma.scheduledReminder.findMany({ where: { conversationId, kind: 'TEXT', status: { in: ['PENDING', 'SENDING'] } } });
    expect(activos.map((a) => a.id)).toEqual([segundo.body.id]);
    expect((await prisma.scheduledReminder.findUniqueOrThrow({ where: { id: primero.body.id } })).status).toBe('CANCELED');
  });

  it('dos peticiones a la vez no dejan dos activos', async () => {
    await Promise.allSettled([programar(gerente, 'A', enHoras(2)), programar(gerente, 'B', enHoras(3))]);
    const activos = await prisma.scheduledReminder.count({ where: { conversationId, kind: 'TEXT', status: { in: ['PENDING', 'SENDING'] } } });
    expect(activos).toBe(1);
  });

  it('cancelarlo lo quita, y cancelar de nuevo no falla', async () => {
    await programar(gerente, 'Hola', enHoras(2)).expect(200);
    await request(app.getHttpServer()).delete(url()).set(como(gerente)).expect(204);
    expect(await prisma.scheduledReminder.count({ where: { conversationId, kind: 'TEXT', status: 'PENDING' } })).toBe(0);
    await request(app.getHttpServer()).delete(url()).set(como(gerente)).expect(204);
  });

  it('pide un texto y una fecha válidos', async () => {
    await request(app.getHttpServer()).put(url()).set(como(gerente)).send({ body: '', runAt: enHoras(1).toISOString() }).expect(400);
    await request(app.getHttpServer()).put(url()).set(como(gerente)).send({ body: 'Hola', runAt: 'mañana' }).expect(400);
  });

  it('el observador puede mirar pero no programar ni cancelar', async () => {
    await programar(observador, 'Hola', enHoras(1)).expect(403);
    await request(app.getHttpServer()).delete(url()).set(como(observador)).expect(403);
  });

  it('otra empresa no puede ver, programar ni cancelar el mensaje de esta conversación', async () => {
    await programar(gerente, 'Hola', enHoras(2)).expect(200);
    await request(app.getHttpServer()).get(url()).set(como(otraEmpresa)).expect(404);
    await programar(otraEmpresa, 'Intruso', enHoras(1)).expect(404);
    await request(app.getHttpServer()).delete(url()).set(como(otraEmpresa)).expect(404);
    const sigue = await prisma.scheduledReminder.findFirstOrThrow({ where: { conversationId, kind: 'TEXT', status: 'PENDING' } });
    expect(sigue.body).toBe('Hola');
  });

  it('sin iniciar sesión no se puede', async () => {
    await request(app.getHttpServer()).get(url()).expect(401);
    await request(app.getHttpServer()).put(url()).send({ body: 'Hola', runAt: enHoras(1).toISOString() }).expect(401);
  });
});
