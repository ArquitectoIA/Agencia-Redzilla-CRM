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
import { InboxService } from '../src/modules/inbox/inbox.service.js';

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

  /** Lo que la IA ya contestó no cuenta como no leído; lo que no contestó, sí. Los mensajes llevan hora propia (un segundo, dos…) después de la última lectura. */
  describe('Lo que la IA ya respondió', () => {
    const ids: string[] = [];
    let aiStateOriginal: 'ATTENDING' | 'PAUSED' | 'HANDED_OFF';
    const hora = (segundos: number) => new Date(Date.now() + segundos * 1000);
    const del = async (u: typeof ana) => (await find(u)) as Item;
    const mensaje = async (quien: 'CONTACT' | 'AI' | 'USER', segundos: number, extra: { status?: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'PENDING' } = {}) => {
      const entrante = quien === 'CONTACT';
      const m = await prisma.message.create({
        data: {
          accountId: ana.accountId,
          conversationId,
          direction: entrante ? 'INBOUND' : 'OUTBOUND',
          senderType: quien,
          type: 'TEXT',
          body: `prueba IA ${quien} ${segundos}`,
          status: entrante ? 'RECEIVED' : (extra.status ?? 'SENT'),
          createdAt: hora(segundos),
        },
      });
      ids.push(m.id);
      return m;
    };
    const leerAmbos = async () => {
      await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(ana)).expect(204);
      await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(beto)).expect(204);
    };
    const enNoLeidas = async (u: typeof ana) => (await list(u, 'view=unread')).map((c) => c.id).includes(conversationId);

    beforeAll(async () => {
      aiStateOriginal = (await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { aiState: true } })).aiState;
      await prisma.conversation.update({ where: { id: conversationId }, data: { aiState: 'ATTENDING' } });
    });
    beforeEach(async () => {
      await leerAmbos();
    });
    afterEach(async () => {
      await prisma.message.deleteMany({ where: { id: { in: ids.splice(0) } } });
      await prisma.conversation.update({ where: { id: conversationId }, data: { aiState: 'ATTENDING' } });
    });
    afterAll(async () => {
      await prisma.conversation.update({ where: { id: conversationId }, data: { aiState: aiStateOriginal } });
    });

    it('si la IA contestó, el mensaje del cliente no cuenta: ni número ni «No leídas»', async () => {
      await mensaje('CONTACT', 1);
      expect((await del(beto)).unreadCount).toBe(1);
      await mensaje('AI', 2);
      for (const u of [ana, beto]) {
        expect((await del(u)).unreadCount).toBe(0);
        expect(await enNoLeidas(u)).toBe(false);
      }
    });

    it('una respuesta de la IA entregada o leída también cuenta como respondida', async () => {
      await mensaje('CONTACT', 1);
      await mensaje('AI', 2, { status: 'DELIVERED' });
      expect((await del(beto)).unreadCount).toBe(0);
      await mensaje('CONTACT', 3);
      await mensaje('AI', 4, { status: 'READ' });
      expect((await del(beto)).unreadCount).toBe(0);
    });

    it('si la respuesta de la IA falló o sigue pendiente, el mensaje sigue sin leer', async () => {
      await mensaje('CONTACT', 1);
      await mensaje('AI', 2, { status: 'FAILED' });
      expect((await del(beto)).unreadCount).toBe(1);
      expect(await enNoLeidas(beto)).toBe(true);
      await mensaje('AI', 3, { status: 'PENDING' });
      expect((await del(beto)).unreadCount).toBe(1);
    });

    it('si no hay respuesta de la IA, sigue sin leer', async () => {
      await mensaje('CONTACT', 1);
      expect((await del(beto)).unreadCount).toBe(1);
      expect(await enNoLeidas(beto)).toBe(true);
    });

    it('si el cliente vuelve a escribir y la IA aún no contesta, cuenta solo el mensaje nuevo', async () => {
      await mensaje('CONTACT', 1);
      await mensaje('AI', 2);
      await mensaje('CONTACT', 3);
      expect((await del(beto)).unreadCount).toBe(1);
      expect(await enNoLeidas(beto)).toBe(true);
      await mensaje('AI', 4);
      expect((await del(beto)).unreadCount).toBe(0);
      expect(await enNoLeidas(beto)).toBe(false);
    });

    it('una respuesta de una persona del equipo no descuenta para las demás', async () => {
      await mensaje('CONTACT', 1);
      await mensaje('USER', 2);
      expect((await del(beto)).unreadCount).toBe(1);
      expect(await enNoLeidas(beto)).toBe(true);
    });

    it('una respuesta de la IA anterior al mensaje no lo cubre', async () => {
      await mensaje('AI', 1);
      await mensaje('CONTACT', 2);
      expect((await del(beto)).unreadCount).toBe(1);
    });

    it('si el chat está entregado a una persona, sigue sin leer aunque la IA haya contestado', async () => {
      await prisma.conversation.update({ where: { id: conversationId }, data: { aiState: 'HANDED_OFF' } });
      await mensaje('CONTACT', 1);
      await mensaje('AI', 2);
      expect((await del(beto)).unreadCount).toBe(1);
      expect(await enNoLeidas(beto)).toBe(true);
    });

    it('una persona que nunca abrió el chat (sin registro de lectura) cuenta desde que entró al equipo, y también se descuenta lo que la IA contestó', async () => {
      const beto_ = await prisma.user.findFirstOrThrow({ where: { email: 'daniel@redzilla.co' }, select: { id: true } });
      await prisma.conversationUserState.deleteMany({ where: { conversationId, userId: beto_.id } });
      // Sin registro, hereda lo que ya hubiera en el chat desde que entró al equipo: se mide la diferencia que añade el mensaje nuevo.
      const antes = (await del(beto)).unreadCount;
      await mensaje('CONTACT', 1);
      expect((await del(beto)).unreadCount).toBe(antes + 1);
      expect(await enNoLeidas(beto)).toBe(true);
      expect((await app.get(InboxService).unreadForUser(beto.accountId, conversationId, beto_.id)).count).toBe(antes + 1);
      await mensaje('AI', 2);
      expect((await del(beto)).unreadCount).toBe(0);
      expect(await enNoLeidas(beto)).toBe(false);
      expect((await app.get(InboxService).unreadForUser(beto.accountId, conversationId, beto_.id)).count).toBe(0);
    });

    it('si la respuesta de la IA lleva la misma hora que el mensaje, no se da por contestado (se prefiere avisar de más)', async () => {
      const m = await mensaje('CONTACT', 1);
      await prisma.message.create({
        data: { accountId: ana.accountId, conversationId, direction: 'OUTBOUND', senderType: 'AI', type: 'TEXT', body: 'misma hora', status: 'SENT', createdAt: m.createdAt },
      }).then((r) => ids.push(r.id));
      expect((await del(beto)).unreadCount).toBe(1);
      expect(await enNoLeidas(beto)).toBe(true);
    });

    it('con la IA en pausa, lo que ya había contestado sigue contando como contestado (solo «entregado a una persona» lo deja sin leer)', async () => {
      await prisma.conversation.update({ where: { id: conversationId }, data: { aiState: 'PAUSED' } });
      await mensaje('CONTACT', 1);
      await mensaje('AI', 2);
      expect((await del(beto)).unreadCount).toBe(0);
      expect(await enNoLeidas(beto)).toBe(false);
    });

    it('marcar a mano como no leído sigue funcionando aunque la IA haya contestado', async () => {
      await mensaje('CONTACT', 1);
      await mensaje('AI', 2);
      await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/unread`).set(as(beto)).expect(204);
      expect(await del(beto)).toMatchObject({ markedUnread: true, unreadCount: 0 });
      expect(await enNoLeidas(beto)).toBe(true);
      await request(app.getHttpServer()).post(`/api/conversations/${conversationId}/read`).set(as(beto)).expect(204);
    });

    it('el número del icono y los avisos usan la misma regla que la lista', async () => {
      const antes = (await request(app.getHttpServer()).get('/api/conversations/counts').set(as(beto)).expect(200)).body.unread as number;
      await mensaje('CONTACT', 1);
      const sinRespuesta = (await request(app.getHttpServer()).get('/api/conversations/counts').set(as(beto)).expect(200)).body.unread as number;
      expect(sinRespuesta).toBe(antes + 1);
      await mensaje('AI', 2);
      const conRespuesta = (await request(app.getHttpServer()).get('/api/conversations/counts').set(as(beto)).expect(200)).body.unread as number;
      expect(conRespuesta).toBe(antes);
      const aviso = await app.get(InboxService).unreadForUser(beto.accountId, conversationId, (await prisma.user.findFirstOrThrow({ where: { email: 'daniel@redzilla.co' } })).id);
      expect(aviso.count).toBe(0);
      await mensaje('CONTACT', 3);
      const conOtro = await app.get(InboxService).unreadForUser(beto.accountId, conversationId, (await prisma.user.findFirstOrThrow({ where: { email: 'daniel@redzilla.co' } })).id);
      expect(conOtro.count).toBe(1);
      expect(conOtro.latest.map((m) => m.body)).toEqual(['prueba IA CONTACT 3']);
    });
  });
});
