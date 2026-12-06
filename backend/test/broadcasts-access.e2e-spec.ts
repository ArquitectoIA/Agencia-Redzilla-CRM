/**
 * Permiso de difusiones (plan difusiones T003; spec D1, D2) contra la base de demo (pnpm db:seed):
 * quién puede usar difusiones, quién da el permiso y el aislamiento entre empresas (constitución 7).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type User = { token: string; accountId: string; userId: string };
type Member = { id: string; userId: string; role: string; canSendBroadcasts: boolean };

describe('Difusiones: permiso por persona (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let manager: User;
  let advisor: User;
  let observer: User;
  let other: User;
  let admin: User;
  let members: Member[];
  const ADMIN_EMAIL = 'admin-acceso-e2e@redzilla.co';
  const memberOf = (u: User) => members.find((m) => m.userId === u.userId)!;

  const as = (u: User, accountId = u.accountId) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': accountId });
  const server = () => app.getHttpServer();
  async function login(email: string): Promise<User> {
    const res = await request(server()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0].id, userId: res.body.user.id };
  }
  const access = (u: User) => request(server()).get('/api/broadcasts/access').set(as(u));
  const list = (u: User, accountId = u.accountId) => request(server()).get('/api/broadcasts').set(as(u, accountId));
  const grant = (by: User, memberId: string, canSendBroadcasts: boolean) => request(server()).patch(`/api/members/${memberId}`).set(as(by)).send({ canSendBroadcasts });
  // Solo los miembros que usa este archivo: otras pruebas e2e corren a la vez sobre la misma cuenta.
  const reset = () => prisma.membership.updateMany({ where: { accountId: owner.accountId, userId: { in: [manager.userId, advisor.userId, observer.userId] } }, data: { canSendBroadcasts: false } });

  /** Administrador temporal de la cuenta de demo: la semilla no trae ninguno. Usa la contraseña de la demo. */
  async function createAdmin(email: string): Promise<User> {
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    await prisma.user.deleteMany({ where: { email } });
    const user = await prisma.user.create({ data: { email, name: 'Admin e2e difusiones', passwordHash: template.passwordHash } });
    await prisma.membership.create({ data: { accountId: owner.accountId, userId: user.id, role: 'ADMIN' } });
    return login(email);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    owner = await login('daniel@redzilla.co');
    manager = await login('gerente@redzilla.co');
    advisor = await login('asesor1@redzilla.co');
    observer = await login('observador@redzilla.co');
    other = await login('dueno@sonrisa.co');
    admin = await createAdmin(ADMIN_EMAIL);
    members = (await request(server()).get('/api/members').set(as(owner)).expect(200)).body.members;
    await reset();
  });

  afterAll(async () => {
    await reset();
    await prisma.user.deleteMany({ where: { email: ADMIN_EMAIL } });
    await app.close();
  });

  beforeEach(() => reset());

  it('D1: un asesor y un gerente sin permiso no pueden usar difusiones', async () => {
    expect((await access(advisor).expect(200)).body).toEqual({ canSend: false, canConfigure: false });
    expect((await access(manager).expect(200)).body).toEqual({ canSend: false, canConfigure: false });
    await list(advisor).expect(403);
    await list(manager).expect(403);
  });

  it('el propietario siempre puede enviar y configurar', async () => {
    expect((await access(owner).expect(200)).body).toEqual({ canSend: true, canConfigure: true });
    expect(Array.isArray((await list(owner).expect(200)).body.broadcasts)).toBe(true);
  });

  it('el administrador también: envía, configura y da el permiso', async () => {
    expect((await access(admin).expect(200)).body).toEqual({ canSend: true, canConfigure: true });
    await list(admin).expect(200);
    await grant(admin, memberOf(advisor).id, true).expect(200);
    await list(advisor).expect(200);
  });

  it('D2: un gerente con permiso puede usar difusiones y no configura', async () => {
    await grant(owner, memberOf(manager).id, true).expect(200);
    expect((await access(manager).expect(200)).body).toEqual({ canSend: true, canConfigure: false });
    await list(manager).expect(200);
  });

  it('D2: el propietario da el permiso en Equipo, la persona puede usar difusiones y queda auditado', async () => {
    const since = new Date();
    await grant(owner, memberOf(advisor).id, true).expect(200);
    expect((await access(advisor).expect(200)).body).toEqual({ canSend: true, canConfigure: false });
    await list(advisor).expect(200);
    const listed = (await request(server()).get('/api/members').set(as(owner)).expect(200)).body.members as Member[];
    expect(listed.find((m) => m.userId === advisor.userId)!.canSendBroadcasts).toBe(true);
    expect(listed.find((m) => m.userId === manager.userId)!.canSendBroadcasts).toBe(false);
    const log = await prisma.auditLog.findFirst({ where: { accountId: owner.accountId, entity: 'Membership', entityId: memberOf(advisor).id, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' } });
    expect(log).toMatchObject({ action: 'member.updated', actorId: owner.userId, diff: { canSendBroadcasts: true } });
  });

  it('quitar el permiso tiene efecto inmediato', async () => {
    await grant(owner, memberOf(advisor).id, true).expect(200);
    await list(advisor).expect(200);
    await grant(owner, memberOf(advisor).id, false).expect(200);
    await list(advisor).expect(403);
    expect((await access(advisor).expect(200)).body.canSend).toBe(false);
  });

  it('solo el propietario y el administrador dan el permiso', async () => {
    await grant(manager, memberOf(advisor).id, true).expect(403);
    await grant(advisor, memberOf(advisor).id, true).expect(403);
    expect((await access(advisor).expect(200)).body.canSend).toBe(false);
  });

  it('el observador nunca: no se le puede dar y, si ya lo tenía, no le sirve', async () => {
    await grant(owner, memberOf(observer).id, true).expect(400);
    await prisma.membership.update({ where: { id: memberOf(observer).id }, data: { canSendBroadcasts: true } });
    expect((await access(observer).expect(200)).body).toEqual({ canSend: false, canConfigure: false });
    await list(observer).expect(403);
  });

  it('un miembro desactivado con permiso no entra', async () => {
    await grant(owner, memberOf(manager).id, true).expect(200);
    await prisma.membership.update({ where: { id: memberOf(manager).id }, data: { isActive: false } });
    try {
      await list(manager).expect(403);
    } finally {
      await prisma.membership.update({ where: { id: memberOf(manager).id }, data: { isActive: true } });
    }
  });

  it('aislamiento: otra empresa no cambia el permiso de un miembro ajeno ni entra a las difusiones de esta cuenta', async () => {
    await grant(other, memberOf(advisor).id, true).expect(404);
    expect((await prisma.membership.findUniqueOrThrow({ where: { id: memberOf(advisor).id } })).canSendBroadcasts).toBe(false);
    await list(other, owner.accountId).expect(403);
    await request(server()).get('/api/broadcasts/access').set(as(other, owner.accountId)).expect(403);
  });

  it('aislamiento: la lista solo trae difusiones de la cuenta activa', async () => {
    const channel = await prisma.channelConnection.findFirstOrThrow({ where: { accountId: owner.accountId } });
    const mine = await prisma.broadcast.create({
      data: { accountId: owner.accountId, name: `Acceso e2e ${Date.now()}`, channelId: channel.id, templateName: 'aviso_horario', templateLanguage: 'es', audience: {}, createdById: owner.userId, status: 'SCHEDULED' },
    });
    try {
      const own = (await list(owner).expect(200)).body.broadcasts as { id: string; name: string; status: string }[];
      expect(own.map((b) => b.id)).toContain(mine.id);
      expect(own.find((b) => b.id === mine.id)).toMatchObject({ name: mine.name, status: 'SCHEDULED' });
      const foreign = (await list(other).expect(200)).body.broadcasts as { id: string }[];
      expect(foreign.map((b) => b.id)).not.toContain(mine.id);
    } finally {
      await prisma.broadcast.delete({ where: { id: mine.id } });
    }
  });

  it('sin sesión no hay acceso', async () => {
    await request(server()).get('/api/broadcasts/access').set('x-account-id', owner.accountId).expect(401);
    await request(server()).get('/api/broadcasts').set('x-account-id', owner.accountId).expect(401);
  });
});
