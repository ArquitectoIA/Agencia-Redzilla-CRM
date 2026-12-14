/**
 * Iniciar con un flujo un chat en el que la persona aún no ha escrito (C3), de punta a punta por HTTP contra la base de
 * demostración: solo se ofrecen los flujos que empiezan con plantilla, la plantilla sale al momento, no se repite, y otra
 * empresa o el observador no entran (regla 7 de la constitución). El número es simulado: no llega nada a nadie.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Primer contacto con un flujo (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  type Sesion = { token: string; accountId: string };
  let asesor: Sesion;
  let gerente: Sesion;
  let observador: Sesion;
  let otraEmpresa: Sesion;
  let conversationId = '';
  let personId = '';
  let conPlantilla = '';
  let conTexto = '';
  let ajeno = '';
  const sello = Date.now();
  const nombrePlantilla = `c3_saludo_${sello}`;

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  };
  const como = (u: Sesion) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const url = (flowId = '') => `/api/conversations/${conversationId}/first-contact/flows${flowId ? `/${flowId}` : ''}`;
  const lanzar = (u: Sesion, flowId: string) => request(app.getHttpServer()).post(url(flowId)).set(como(u));
  const flujo = async (accountId: string, name: string, data: Record<string, unknown>) =>
    (
      await prisma.automation.create({
        data: {
          accountId,
          name,
          isActive: true,
          trigger: { type: 'TAG_ADDED', tagName: `c3-${sello}` },
          graph: {
            nodes: [
              { id: 't', position: { x: 0, y: 0 }, data: { kind: 'trigger' } },
              { id: 'a', position: { x: 0, y: 0 }, data: { kind: 'action', ...data } },
            ],
            edges: [{ id: 'e', source: 't', target: 'a' }],
          },
        },
      })
    ).id;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor1@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');

    const { accountId } = gerente;
    const canal = await prisma.channelConnection.findFirstOrThrow({ where: { accountId, type: 'WHATSAPP' }, orderBy: { createdAt: 'asc' } });
    const person = await prisma.person.create({
      data: { accountId, name: 'Nueva Sin Escribir', identifiers: { create: { accountId, type: 'PHONE', value: `5731${sello}` } } },
    });
    personId = person.id;
    // Sin asignar: la ven la gerencia y los asesores (reparto pendiente).
    const userId = (await prisma.user.findUniqueOrThrow({ where: { email: 'asesor1@redzilla.co' } })).id;
    conversationId = (await prisma.conversation.create({ data: { accountId, personId, channelId: canal.id, assigneeId: userId } })).id;
    await prisma.messageTemplate.create({ data: { accountId, name: nombrePlantilla, category: 'UTILITY', body: 'Hola {{1}}, te escribimos' } });
    conPlantilla = await flujo(accountId, `C3 bienvenida ${sello}`, { action: 'send_template', templateName: nombrePlantilla, templateLanguage: 'es' });
    conTexto = await flujo(accountId, `C3 texto ${sello}`, { action: 'send_message', text: 'Hola' });
    ajeno = await flujo(otraEmpresa.accountId, `C3 ajeno ${sello}`, { action: 'send_template', templateName: nombrePlantilla, templateLanguage: 'es' });
  });

  afterAll(async () => {
    await prisma.automation.deleteMany({ where: { id: { in: [conPlantilla, conTexto, ajeno] } } });
    await prisma.message.deleteMany({ where: { conversationId } });
    await prisma.conversation.deleteMany({ where: { id: conversationId } });
    await prisma.person.deleteMany({ where: { id: personId } });
    await prisma.messageTemplate.deleteMany({ where: { name: nombrePlantilla } });
    await app.close();
  });

  it('ofrece el flujo que empieza con plantilla, no el de texto libre ni el de otra empresa', async () => {
    const res = await request(app.getHttpServer()).get(url()).set(como(asesor)).expect(200);
    const ids = res.body.map((f: { id: string }) => f.id);
    expect(ids).toContain(conPlantilla);
    expect(ids).not.toContain(conTexto);
    expect(ids).not.toContain(ajeno);
  });

  it('otra empresa no ve ni lanza nada en este chat, ni con su propio flujo', async () => {
    await request(app.getHttpServer()).get(url()).set(como(otraEmpresa)).expect(404);
    await lanzar(otraEmpresa, ajeno).expect(404);
    // Con su sesión apuntando a la cuenta de otro tampoco entra.
    const res = await lanzar({ token: otraEmpresa.token, accountId: gerente.accountId }, conPlantilla);
    expect([403, 404]).toContain(res.status);
    // Y desde esta cuenta, el flujo de la otra no sirve.
    await lanzar(gerente, ajeno).expect(422);
    expect(await prisma.message.count({ where: { conversationId } })).toBe(0);
  });

  it('el observador no puede', async () => {
    await request(app.getHttpServer()).get(url()).set(como(observador)).expect(403);
    await lanzar(observador, conPlantilla).expect(403);
  });

  it('un asesor lo lanza: la plantilla sale al momento, queda la nota y no se repite', async () => {
    await lanzar(asesor, conPlantilla).expect(200);
    const mensajes = await prisma.message.findMany({ where: { conversationId }, orderBy: { createdAt: 'asc' } });
    expect(mensajes.filter((m) => m.type === 'TEMPLATE')).toMatchObject([{ body: 'Hola Nueva, te escribimos', direction: 'OUTBOUND' }]);
    expect(mensajes.some((m) => m.body?.includes('Flujo iniciado'))).toBe(true);
    await lanzar(asesor, conPlantilla).expect(409);
    // Sigue siendo alguien que aún no ha escrito.
    const chat = await request(app.getHttpServer()).get(`/api/conversations/${conversationId}`).set(como(asesor)).expect(200);
    expect(chat.body.window).toEqual({ applies: true, expiresAt: null, isOpen: false });
  });

  it('cuando la persona ya escribió, no se lanza', async () => {
    await prisma.conversation.update({ where: { id: conversationId }, data: { lastInboundAt: new Date(Date.now() - 48 * 3_600_000) } });
    await lanzar(gerente, conPlantilla).expect(422);
  });
});
