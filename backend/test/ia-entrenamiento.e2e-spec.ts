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
import { EventsService } from '../src/modules/events/events.service.js';
import { AiSuggestionsService } from '../src/modules/ai/ai-suggestions.service.js';

describe('Propuestas de la IA y modo entrenamiento (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let suggestions: AiSuggestionsService;
  let propietario = { token: '', accountId: '' };
  let gerente = { token: '', accountId: '' };
  let asesor = { token: '', accountId: '', userId: '' };
  let observador = { token: '', accountId: '' };
  let otraEmpresa = { token: '', accountId: '' };
  let conversationId = '';
  let trainingAntes = false;
  let activoAntes = false;
  let respondeSoloAntes = true;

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
    events = moduleRef.get(EventsService);
    suggestions = moduleRef.get(AiSuggestionsService);
    propietario = await login('daniel@redzilla.co');
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor2@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
    // Un chat que NO es del asesor 2 (los asesores solo ven lo suyo).
    const conversation = await prisma.conversation.findFirstOrThrow({ where: { accountId: gerente.accountId, OR: [{ assigneeId: null }, { assigneeId: { not: asesor.userId } }] }, orderBy: { createdAt: 'asc' } });
    conversationId = conversation.id;
    const antes = await prisma.aiAgentConfig.findUnique({ where: { accountId: gerente.accountId } });
    trainingAntes = antes?.trainingMode ?? false;
    activoAntes = antes?.enabled ?? false;
    respondeSoloAntes = antes?.autoReply ?? true;
  });

  afterEach(async () => {
    await prisma.message.deleteMany({ where: { conversationId, OR: [{ clientId: { startsWith: 'e2e-ia-' } }, { clientId: { startsWith: 'sm:e2e-ia-' } }] } });
    await prisma.aiSuggestion.deleteMany({ where: { accountId: gerente.accountId } });
  });

  afterAll(async () => {
    await prisma.aiAgentConfig.updateMany({ where: { accountId: gerente.accountId }, data: { trainingMode: trainingAntes, enabled: activoAntes, autoReply: respondeSoloAntes } });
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

  it('el acierto cuenta las resueltas de esa cuenta y lo ven todos los cargos de la cuenta, no otra empresa', async () => {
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
    // Mientras se definen los roles, el acierto y el estado del entrenamiento los ve cualquier cargo de la cuenta.
    const delAsesor = await request(app.getHttpServer()).get('/api/ai/training').set(como(asesor)).expect(200);
    expect(delAsesor.body).toMatchObject({ resolved: 3, hits: 2 });
    expect(typeof delAsesor.body.trainingMode).toBe('boolean');
    expect(typeof delAsesor.body.enabled).toBe('boolean');
    expect(typeof delAsesor.body.autoReply).toBe('boolean');
    await request(app.getHttpServer()).get('/api/ai/training').set(como(observador)).expect(200);
  });

  describe('interruptor del entrenamiento abierto a todos', () => {
    const interruptor = (u: { token: string; accountId: string }, enabled: unknown) =>
      request(app.getHttpServer()).put('/api/ai/training-mode').set(como(u)).send({ enabled });

    const config = (data: Record<string, unknown>) => prisma.aiAgentConfig.updateMany({ where: { accountId: gerente.accountId }, data });
    const guardado = () => prisma.aiAgentConfig.findUniqueOrThrow({ where: { accountId: gerente.accountId } });

    it('un asesor lo enciende: queda guardado y NO toca el agente (eso lo decide el dueño)', async () => {
      await config({ trainingMode: false, enabled: false });
      const res = await interruptor(asesor, true).expect(200);
      expect(res.body).toMatchObject({ trainingMode: true, enabled: false });
      expect(await guardado()).toMatchObject({ trainingMode: true, enabled: false });
      const estado = await request(app.getHttpServer()).get('/api/ai/training').set(como(gerente)).expect(200);
      expect(estado.body).toMatchObject({ trainingMode: true, enabled: false });
    });

    it('el dueño lo enciende y además enciende el agente, para que haga algo', async () => {
      await config({ trainingMode: false, enabled: false });
      const res = await interruptor(propietario, true).expect(200);
      expect(res.body).toMatchObject({ trainingMode: true, enabled: true });
      expect(await guardado()).toMatchObject({ trainingMode: true, enabled: true });
    });

    it('un asesor o la gerencia NO pueden apagarlo si eso hace que la IA escriba sola a los clientes (403, no cambia nada)', async () => {
      await config({ trainingMode: true, enabled: true, autoReply: true });
      await interruptor(asesor, false).expect(403);
      await interruptor(gerente, false).expect(403);
      expect((await guardado()).trainingMode).toBe(true);
    });

    it('el dueño sí puede apagarlo aunque la IA vaya a responder sola; el agente sigue como estaba', async () => {
      await config({ trainingMode: true, enabled: true, autoReply: true });
      const res = await interruptor(propietario, false).expect(200);
      expect(res.body).toMatchObject({ trainingMode: false, enabled: true });
    });

    it('un asesor sí puede apagarlo cuando es inofensivo: «Responde solo» apagado o el agente apagado', async () => {
      await config({ trainingMode: true, enabled: true, autoReply: false });
      await interruptor(asesor, false).expect(200);
      expect((await guardado()).trainingMode).toBe(false);
      await config({ trainingMode: true, enabled: false, autoReply: true });
      await interruptor(asesor, false).expect(200);
      expect((await guardado()).trainingMode).toBe(false);
    });

    it('dueño, administrador y gerente también pueden; el observador no (403) y no cambia nada', async () => {
      await prisma.aiAgentConfig.updateMany({ where: { accountId: gerente.accountId }, data: { trainingMode: false } });
      await interruptor(propietario, true).expect(200);
      await interruptor(observador, false).expect(403);
      expect((await prisma.aiAgentConfig.findUniqueOrThrow({ where: { accountId: gerente.accountId } })).trainingMode).toBe(true);
    });

    it('solo cambia la cuenta de quien lo pide: otra empresa no toca la nuestra', async () => {
      await prisma.aiAgentConfig.updateMany({ where: { accountId: gerente.accountId }, data: { trainingMode: false } });
      const ajena = await prisma.aiAgentConfig.findUnique({ where: { accountId: otraEmpresa.accountId } });
      await interruptor(otraEmpresa, true).expect(200);
      expect((await prisma.aiAgentConfig.findUniqueOrThrow({ where: { accountId: gerente.accountId } })).trainingMode).toBe(false);
      // Se deja la otra empresa como estaba.
      await prisma.aiAgentConfig.updateMany({ where: { accountId: otraEmpresa.accountId }, data: { trainingMode: ajena?.trainingMode ?? false, enabled: ajena?.enabled ?? false } });
    });

    it('rechaza un cuerpo que no es sí/no (400)', async () => {
      await interruptor(asesor, 'si').expect(400);
      await request(app.getHttpServer()).put('/api/ai/training-mode').set(como(asesor)).send({}).expect(400);
    });

    it('abrir el interruptor NO abre la configuración: el asesor sigue sin poder leer ni cambiar llaves e instrucciones', async () => {
      await request(app.getHttpServer()).get('/api/ai/config').set(como(asesor)).expect(403);
      await request(app.getHttpServer()).put('/api/ai/config').set(como(asesor)).send({ instructions: 'x' }).expect(403);
    });
  });

  it('el modo entrenamiento lo cambia el dueño (queda guardado) y la gerencia no puede', async () => {
    await request(app.getHttpServer()).put('/api/ai/config').set(como(gerente)).send({ trainingMode: true }).expect(403);
    const guardado = await request(app.getHttpServer()).put('/api/ai/config').set(como(propietario)).send({ trainingMode: true }).expect(200);
    expect(guardado.body.trainingMode).toBe(true);
    const leido = await request(app.getHttpServer()).get('/api/ai/config').set(como(gerente)).expect(200);
    expect(leido.body.trainingMode).toBe(true);
    await request(app.getHttpServer()).put('/api/ai/config').set(como(propietario)).send({ trainingMode: false }).expect(200);
    expect((await request(app.getHttpServer()).get('/api/ai/config').set(como(gerente)).expect(200)).body.trainingMode).toBe(false);
  });

  describe('chats con una propuesta esperando (marca en la lista)', () => {
    let propia = '';
    let asignadaAntes: string | null = null;

    beforeAll(async () => {
      // Un chat que SÍ es del asesor 2 (se asigna uno distinto del de las otras pruebas y luego se devuelve como estaba).
      const otra = await prisma.conversation.findFirstOrThrow({ where: { accountId: gerente.accountId, id: { not: conversationId } }, orderBy: { createdAt: 'desc' } });
      propia = otra.id;
      asignadaAntes = otra.assigneeId;
      await prisma.conversation.update({ where: { id: propia }, data: { assigneeId: asesor.userId } });
    });

    afterAll(async () => {
      await prisma.conversation.update({ where: { id: propia }, data: { assigneeId: asignadaAntes } });
    });

    const lista = (u: { token: string; accountId: string }) => request(app.getHttpServer()).get('/api/ai/suggestions/pending').set(como(u));

    it('la gerencia ve marcados todos los chats con propuesta; un asesor solo los suyos', async () => {
      await prisma.aiSuggestion.createMany({
        data: [
          { accountId: gerente.accountId, conversationId, source: 'TRAINING', text: 'a', model: 'mock' },
          { accountId: gerente.accountId, conversationId: propia, source: 'BUTTON', text: 'b', model: 'mock' },
        ],
      });
      const todos = await lista(gerente).expect(200);
      expect([...todos.body.conversationIds].sort()).toEqual([conversationId, propia].sort());
      const suyos = await lista(asesor).expect(200);
      expect(suyos.body.conversationIds).toEqual([propia]);
    });

    it('lo ya resuelto o reemplazado no se marca, y otra empresa no ve nada de esta', async () => {
      await prisma.aiSuggestion.createMany({
        data: [
          { accountId: gerente.accountId, conversationId, source: 'TRAINING', text: 'a', model: 'mock', status: 'SENT_AS_IS', resolvedAt: new Date() },
          { accountId: gerente.accountId, conversationId: propia, source: 'TRAINING', text: 'b', model: 'mock', status: 'SUPERSEDED', resolvedAt: new Date() },
        ],
      });
      expect((await lista(gerente).expect(200)).body.conversationIds).toEqual([]);
      await prisma.aiSuggestion.create({ data: { accountId: gerente.accountId, conversationId, source: 'TRAINING', text: 'c', model: 'mock' } });
      expect((await lista(otraEmpresa).expect(200)).body.conversationIds).toEqual([]);
    });

    it('el observador no la consulta (403)', async () => {
      await lista(observador).expect(403);
    });
  });

  describe('con la base real y los eventos reales', () => {
    const mensajeDe = (body: string, extra: Record<string, unknown> = {}) =>
      prisma.message.create({ data: { accountId: gerente.accountId, conversationId, direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', body, clientId: `e2e-ia-${Math.random().toString(36).slice(2)}`, ...extra } });
    const enviado = (messageId: string, senderType = 'USER') => events.publish(gerente.accountId, 'message.sent', { conversationId, messageId, senderType, userId: asesor.userId });
    const estadoDe = async (id: string, esperado: string) => {
      for (let i = 0; i < 40; i++) {
        const fila = await prisma.aiSuggestion.findUniqueOrThrow({ where: { id } });
        if (fila.status === esperado) return fila;
        await new Promise((r) => setTimeout(r, 50));
      }
      return prisma.aiSuggestion.findUniqueOrThrow({ where: { id } });
    };

    it('crear otra propuesta en el mismo chat reemplaza la pendiente y deja una sola', async () => {
      const primera = await suggestions.create(gerente.accountId, conversationId, { text: 'Primera', model: 'mock', source: 'TRAINING' });
      const segunda = await suggestions.create(gerente.accountId, conversationId, { text: 'Segunda', model: 'mock', source: 'BUTTON', createdById: asesor.userId });
      expect((await prisma.aiSuggestion.findUniqueOrThrow({ where: { id: primera.id } })).status).toBe('SUPERSEDED');
      expect(await prisma.aiSuggestion.count({ where: { conversationId, status: 'PENDING' } })).toBe(1);
      expect((await suggestions.pending(gerente.accountId, conversationId))?.id).toBe(segunda.id);
    });

    it('dos propuestas a la vez en el mismo chat terminan con una sola pendiente y sin error', async () => {
      await Promise.all([1, 2, 3].map((n) => suggestions.create(gerente.accountId, conversationId, { text: `Propuesta ${n}`, model: 'mock', source: 'TRAINING' })));
      expect(await prisma.aiSuggestion.count({ where: { conversationId, status: 'PENDING' } })).toBe(1);
    });

    it('cuando una persona envía el mismo texto, el evento real la resuelve como «enviada igual»', async () => {
      const p = await propuesta('Hola, con gusto te ayudo.');
      const m = await mensajeDe('Hola, con gusto te ayudo.');
      await enviado(m.id);
      const fila = await estadoDe(p.id, 'SENT_AS_IS');
      expect(fila).toMatchObject({ status: 'SENT_AS_IS', messageId: m.id, resolvedById: asesor.userId, finalText: 'Hola, con gusto te ayudo.' });
      expect(fila.similarity).toBe(1);
    });

    it('si la persona corrige el texto queda «editada», y si manda otra cosa queda «no usada»', async () => {
      const a = await propuesta('Hola, con gusto te ayudo con tu pedido.');
      await enviado((await mensajeDe('Hola, con gusto te ayudo con tu pedido hoy.')).id);
      const editada = await estadoDe(a.id, 'EDITED');
      expect(editada.status).toBe('EDITED');
      expect(editada.similarity).toBeGreaterThan(0.8);
      const b = await propuesta('Hola, con gusto te ayudo con tu pedido.');
      await enviado((await mensajeDe('Nos vemos mañana en la reunión del equipo.')).id);
      expect((await estadoDe(b.id, 'UNUSED')).status).toBe('UNUSED');
    });

    it('lo que envía la IA o un mensaje programado no resuelve la propuesta', async () => {
      const p = await propuesta('Hola, con gusto te ayudo.');
      await enviado((await mensajeDe('Hola, con gusto te ayudo.', { senderType: 'AI' })).id, 'AI');
      await enviado((await mensajeDe('Hola, con gusto te ayudo.', { clientId: `sm:e2e-ia-${Math.random().toString(36).slice(2)}` })).id);
      await new Promise((r) => setTimeout(r, 400));
      expect((await prisma.aiSuggestion.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
    });

    it('cuando el cliente vuelve a escribir, el evento real deja reemplazada la pendiente', async () => {
      const p = await propuesta();
      await events.publish(gerente.accountId, 'message.received', { conversationId, messageId: 'm-e2e', humanHandling: true });
      expect((await estadoDe(p.id, 'SUPERSEDED')).status).toBe('SUPERSEDED');
    });
  });
});
