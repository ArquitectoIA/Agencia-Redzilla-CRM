/**
 * Preferencias de avisos (spec avisos-configurables, A1 a A5 y A18): qué avisos ve y puede elegir cada rol,
 * validación y aislamiento por persona y por cuenta (regla 7 de la constitución). Contra la base de demostración.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

interface Session {
  token: string;
  accountId: string;
  userId: string;
}

describe('Preferencias de avisos', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let manager: Session;
  let advisor: Session;
  let viewer: Session;
  let otherAccountOwner: Session;

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string, userId: user.id };
  }
  const call = (method: 'get' | 'put', session: Session, accountId = session.accountId) =>
    request(app.getHttpServer())[method]('/api/push/preferences').set('authorization', `Bearer ${session.token}`).set('x-account-id', accountId);
  const valuesOf = (body: { items: { key: string; value: string }[] }) => Object.fromEntries(body.items.map((i) => [i.key, i.value]));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    manager = await login('gerente@redzilla.co');
    advisor = await login('asesor1@redzilla.co');
    viewer = await login('observador@redzilla.co');
    otherAccountOwner = await login('dueno@sonrisa.co');
    await cleanup();
  });

  async function cleanup() {
    const sessions = [manager, advisor, viewer, otherAccountOwner];
    await prisma.notificationPreference.deleteMany({ where: { userId: { in: sessions.map((s) => s.userId) } } });
  }

  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  it('sin sesión se rechaza', async () => {
    await request(app.getHttpServer()).get('/api/push/preferences').expect(401);
    await request(app.getHttpServer()).put('/api/push/preferences').send({ key: 'sla', value: 'OFF' }).expect(401);
  });

  it('A1/A2: el asesor ve solo los cinco avisos que puede recibir, con los valores por defecto', async () => {
    const res = await call('get', advisor).expect(200);
    expect(valuesOf(res.body)).toEqual({ assigned: 'ON', sla: 'ON', message: 'MINE', handoff: 'ON', silencio: 'OFF' });
    const message = res.body.items.find((i: { key: string }) => i.key === 'message');
    expect(message.label).toBe('Mensajes nuevos');
    expect(message.options.map((o: { value: string }) => o.value)).toEqual(['OFF', 'MINE']);
    expect(message.default).toBe('MINE');
  });

  it('A1/A2: el gerente ve los seis, con «contacto nuevo» apagado y la opción «todos los chats»', async () => {
    const res = await call('get', manager).expect(200);
    expect(valuesOf(res.body)).toEqual({ assigned: 'ON', sla: 'ON', message: 'MINE', contact: 'OFF', handoff: 'ON', silencio: 'OFF' });
    const message = res.body.items.find((i: { key: string }) => i.key === 'message');
    expect(message.options.map((o: { value: string }) => o.value)).toEqual(['OFF', 'MINE', 'ALL']);
  });

  it('el observador no recibe avisos: lista vacía y no puede guardar nada', async () => {
    expect((await call('get', viewer).expect(200)).body.items).toEqual([]);
    await call('put', viewer).send({ key: 'assigned', value: 'OFF' }).expect(403);
    expect(await prisma.notificationPreference.count({ where: { userId: viewer.userId } })).toBe(0);
  });

  it('A3: guarda un valor válido, lo devuelve y lo muestra después', async () => {
    const res = await call('put', advisor).send({ key: 'sla', value: 'OFF' }).expect(200);
    expect(res.body).toMatchObject({ key: 'sla', value: 'OFF', default: 'ON' });
    expect(valuesOf((await call('get', advisor).expect(200)).body).sla).toBe('OFF');
    const rows = await prisma.notificationPreference.findMany({ where: { userId: advisor.userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accountId: advisor.accountId, key: 'sla', value: 'OFF' });
  });

  it('A3: repetir el cambio no duplica la fila', async () => {
    await call('put', advisor).send({ key: 'sla', value: 'ON' }).expect(200);
    await call('put', advisor).send({ key: 'sla', value: 'OFF' }).expect(200);
    expect(await prisma.notificationPreference.count({ where: { userId: advisor.userId, key: 'sla' } })).toBe(1);
  });

  it('A3: clave desconocida, valor que el catálogo no ofrece y cuerpo incompleto dan 400, sin guardar', async () => {
    const before = await prisma.notificationPreference.count();
    await call('put', manager).send({ key: 'inventado', value: 'ON' }).expect(400);
    await call('put', manager).send({ key: 'assigned', value: 'ALL' }).expect(400);
    await call('put', manager).send({ key: 'message', value: 'ON' }).expect(400);
    await call('put', manager).send({ key: 'assigned' }).expect(400);
    await call('put', manager).send({}).expect(400);
    expect(await prisma.notificationPreference.count()).toBe(before);
  });

  it('A3: el asesor no puede elegir «todos los chats» ni «contacto nuevo» (403), y no se guarda', async () => {
    await call('put', advisor).send({ key: 'message', value: 'ALL' }).expect(403);
    await call('put', advisor).send({ key: 'contact', value: 'ON' }).expect(403);
    expect(await prisma.notificationPreference.count({ where: { userId: advisor.userId, key: { in: ['message', 'contact'] } } })).toBe(0);
  });

  it('A3: el gerente sí puede elegir «todos los chats» y encender «contacto nuevo»', async () => {
    await call('put', manager).send({ key: 'message', value: 'ALL' }).expect(200);
    await call('put', manager).send({ key: 'contact', value: 'ON' }).expect(200);
    expect(valuesOf((await call('get', manager).expect(200)).body)).toMatchObject({ message: 'ALL', contact: 'ON' });
  });

  it('A4: lo que cambia una persona no lo ve otra de la misma cuenta', async () => {
    expect(valuesOf((await call('get', advisor).expect(200)).body)).toMatchObject({ sla: 'OFF', message: 'MINE' });
    expect(valuesOf((await call('get', manager).expect(200)).body).sla).toBe('ON');
  });

  it('A4: el dueño de otra cuenta no ve ni hereda lo de esta, y usar esta cuenta sin ser miembro es 403', async () => {
    expect(valuesOf((await call('get', otherAccountOwner).expect(200)).body)).toMatchObject({ assigned: 'ON', sla: 'ON', message: 'MINE', contact: 'OFF' });
    await call('get', manager, otherAccountOwner.accountId).expect(403);
    await call('put', manager, otherAccountOwner.accountId).send({ key: 'sla', value: 'OFF' }).expect(403);
    expect(await prisma.notificationPreference.count({ where: { accountId: otherAccountOwner.accountId } })).toBe(0);
  });

  it('A5: si bajan al gerente a asesor, «todos los chats» se muestra como «solo mis chats» y la fila no cambia', async () => {
    const membership = await prisma.membership.findUniqueOrThrow({
      where: { accountId_userId: { accountId: manager.accountId, userId: manager.userId } },
      select: { id: true, role: true },
    });
    try {
      await prisma.membership.update({ where: { id: membership.id }, data: { role: 'ADVISOR' } });
      const res = await call('get', manager).expect(200);
      expect(valuesOf(res.body).message).toBe('MINE');
      expect(Object.keys(valuesOf(res.body))).not.toContain('contact');
      const stored = await prisma.notificationPreference.findFirstOrThrow({ where: { userId: manager.userId, key: 'message' } });
      expect(stored.value).toBe('ALL');
    } finally {
      await prisma.membership.update({ where: { id: membership.id }, data: { role: membership.role } });
    }
  });

  it('A18: al borrar a la persona se borran sus preferencias (cascada)', async () => {
    const user = await prisma.user.create({ data: { email: `prefs-cascada-${Date.now()}@example.test`, name: 'Prueba cascada', passwordHash: 'x' } });
    await prisma.notificationPreference.create({ data: { accountId: advisor.accountId, userId: user.id, key: 'sla', value: 'OFF' } });
    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.notificationPreference.count({ where: { userId: user.id } })).toBe(0);
  });
});
