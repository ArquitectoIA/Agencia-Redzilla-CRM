/**
 * P0-4 (D6) contra la base de demo (pnpm db:seed): lo leído, lo no leído y lo fijado son personales de cada persona del equipo.
 * Ejercita la consulta real de «No leídas» y el conteo por persona, que las pruebas unitarias solo simulan.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const PASSWORD = 'Redzy2026!';
type Item = { id: string; unreadCount: number; markedUnread: boolean; pinned: boolean };

describe('Bandeja: lo personal de cada asesor (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ana: { token: string; accountId: string };
  let beto: { token: string; accountId: string };
  let conversationId: string;
  const created: string[] = [];

  const as = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const list = async (u: typeof ana, query = 'view=all') =>
    (await request(app.getHttpServer()).get(`/api/conversations?${query}`).set(as(u)).expect(200)).body.items as Item[];
  const find = async (u: typeof ana, query?: string) => (await list(u, query)).find((c) => c.id === conversationId);
  async function login(email: string) {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0]?.id as string };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    ana = await login('gerente@redzilla.co');
    beto = await login('daniel@redzilla.co');
    // Una conversación abierta cualquiera de la cuenta, y los dos arrancan sin nada pendiente en ella.
    const first = (await list(ana)).find((c) => c.id);
    conversationId = first!.id;
    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(ana)).expect(204);
    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(beto)).expect(204);
    await request(app.getHttpServer()).delete(`/api/conversations/${conversationId}/pin`).set(as(ana)).expect(204);
    await request(app.getHttpServer()).delete(`/api/conversations/${conversationId}/pin`).set(as(beto)).expect(204);
  });

  afterAll(async () => {
    await prisma.message.deleteMany({ where: { id: { in: created } } });
    await request(app.getHttpServer()).delete(`/api/conversations/${conversationId}/pin`).set(as(ana));
    await app.close();
  });

  it('un mensaje nuevo de la persona queda sin leer para todos, y leerlo solo lo limpia para quien lo leyó', async () => {
    const message = await prisma.message.create({
      data: { accountId: ana.accountId, conversationId, direction: 'INBOUND', senderType: 'CONTACT', type: 'TEXT', body: 'prueba de lectura', status: 'RECEIVED' },
    });
    created.push(message.id);
    expect((await find(ana))?.unreadCount).toBe(1);
    expect((await find(beto))?.unreadCount).toBe(1);

    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(ana)).expect(204);
    expect((await find(ana))?.unreadCount).toBe(0);
    expect((await find(beto))?.unreadCount).toBe(1);
  });

  it('la vista «No leídas» es personal: aparece para quien no la leyó y no para quien sí', async () => {
    expect((await list(beto, 'view=unread')).map((c) => c.id)).toContain(conversationId);
    expect((await list(ana, 'view=unread')).map((c) => c.id)).not.toContain(conversationId);
    const counts = await request(app.getHttpServer()).get('/api/conversations/counts').set(as(beto)).expect(200);
    expect(counts.body.unread).toBeGreaterThanOrEqual(1);
  });

  it('marcar como no leído deja un punto solo para quien lo marcó, y abrirla lo quita', async () => {
    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(beto)).expect(204);
    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/unread`).set(as(ana)).expect(204);
    expect(await find(ana)).toMatchObject({ markedUnread: true, unreadCount: 0 });
    expect(await find(beto)).toMatchObject({ markedUnread: false });
    expect((await list(ana, 'view=unread')).map((c) => c.id)).toContain(conversationId);

    await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(ana)).expect(204);
    expect(await find(ana)).toMatchObject({ markedUnread: false });
  });

  it('fijar sube la conversación al principio solo para quien la fijó, y fijar no borra lo que tenía sin leer', async () => {
    const message = await prisma.message.create({
      data: { accountId: ana.accountId, conversationId, direction: 'INBOUND', senderType: 'CONTACT', type: 'TEXT', body: 'otro mensaje', status: 'RECEIVED' },
    });
    created.push(message.id);
    await request(app.getHttpServer()).put(`/api/conversations/${conversationId}/pin`).set(as(ana)).expect(204);

    const delAna = await list(ana);
    expect(delAna[0]).toMatchObject({ id: conversationId, pinned: true, unreadCount: 1 });
    expect(delAna.filter((c) => c.id === conversationId)).toHaveLength(1);
    expect(await find(beto)).toMatchObject({ pinned: false });

    await request(app.getHttpServer()).delete(`/api/conversations/${conversationId}/pin`).set(as(ana)).expect(204);
    expect((await find(ana))?.pinned).toBe(false);
  });

  it('no se puede marcar ni fijar una conversación que no existe en la cuenta', async () => {
    await request(app.getHttpServer()).post('/api/conversations/no-existe/unread').set(as(ana)).expect(404);
    await request(app.getHttpServer()).put('/api/conversations/no-existe/pin').set(as(ana)).expect(404);
  });
});
