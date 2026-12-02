/**
 * P0-5 contra la base de demo (pnpm db:seed): la búsqueda de la bandeja encuentra frases dentro de cualquier mensaje,
 * muestra el fragmento, no lee las notas internas y respeta la cuenta y el alcance del asesor.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const PASSWORD = 'Redzy2026!';
type Item = { id: string; assigneeId: string | null; matchSnippet: string | null };
type Session = { token: string; accountId: string; userId: string };

describe('Bandeja: búsqueda en los mensajes (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let manager: Session;
  let advisor: Session;
  let stranger: Session;
  let conversationId: string;
  const token = `zxqv${Date.now().toString(36)}`;
  const noteToken = `nota${Date.now().toString(36)}`;
  const created: string[] = [];

  const as = (u: Session) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const search = async (u: Session, q: string) =>
    (await request(app.getHttpServer()).get(`/api/conversations?view=all&search=${encodeURIComponent(q)}`).set(as(u)).expect(200)).body.items as Item[];
  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0]?.id, userId: res.body.user.id };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    manager = await login('gerente@redzilla.co');
    advisor = await login('asesor2@redzilla.co');
    stranger = await login('dueno@sonrisa.co');

    // Una conversación que NO sea del asesor, con una frase en un mensaje viejo y otros mensajes después.
    const all = (await request(app.getHttpServer()).get('/api/conversations?view=all').set(as(manager)).expect(200)).body.items as Item[];
    conversationId = all.find((c) => c.assigneeId !== advisor.userId)!.id;
    const base = { accountId: manager.accountId, conversationId };
    const old = await prisma.message.create({
      data: { ...base, direction: 'INBOUND', senderType: 'CONTACT', type: 'TEXT', body: `Me interesa el plan ${token} para mi empresa, ¿cuánto cuesta?`, status: 'RECEIVED', createdAt: new Date(Date.now() - 3_600_000) },
    });
    const later = await prisma.message.create({
      data: { ...base, direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', body: 'Claro, te cuento los precios.', status: 'SENT' },
    });
    const note = await prisma.message.create({ data: { ...base, direction: 'OUTBOUND', senderType: 'USER', type: 'NOTE', body: `Nota interna ${noteToken}`, status: 'SENT' } });
    created.push(old.id, later.id, note.id);
  });

  afterAll(async () => {
    await prisma.message.deleteMany({ where: { id: { in: created } } });
    await app.close();
  });

  it('encuentra una conversación por una frase de un mensaje que no es el último, y muestra el fragmento', async () => {
    const found = (await search(manager, token)).find((c) => c.id === conversationId);
    expect(found).toBeDefined();
    expect(found!.matchSnippet).toContain(token);
  });

  it('no distingue mayúsculas de minúsculas', async () => {
    expect((await search(manager, token.toUpperCase())).map((c) => c.id)).toContain(conversationId);
  });

  it('no busca en las notas internas', async () => {
    expect(await search(manager, noteToken)).toEqual([]);
  });

  it('una persona de otra cuenta no encuentra nada', async () => {
    expect(await search(stranger, token)).toEqual([]);
  });

  it('un asesor solo encuentra lo que tiene asignado', async () => {
    expect((await search(advisor, token)).map((c) => c.id)).not.toContain(conversationId);
  });

  it('sigue encontrando por nombre y sin buscar no añade fragmentos', async () => {
    const byName = await search(manager, 'Laura');
    expect(byName.length).toBeGreaterThan(0);
    const plain = (await request(app.getHttpServer()).get('/api/conversations?view=all').set(as(manager)).expect(200)).body.items as Item[];
    expect(plain.every((c) => c.matchSnippet === null)).toBe(true);
  });

  it('un texto con un número («5 sedes») no trae a todas las personas con un 5 en el teléfono', async () => {
    const hits = await search(manager, 'zzz 5 sedes');
    expect(hits).toEqual([]);
  });
});
