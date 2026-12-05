/**
 * Ajustes de difusiones por cuenta (plan difusiones T004; spec D42, D36) contra la base de demo (pnpm db:seed):
 * quién los lee, quién los cambia, validación, auditoría y aislamiento entre empresas (constitución 7).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type User = { token: string; accountId: string; userId: string };

describe('Difusiones: ajustes por cuenta (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let advisor: User;
  let observer: User;
  let other: User;
  let admin: User;
  const ADMIN_EMAIL = 'admin-ajustes-e2e@redzilla.co';

  const as = (u: User, accountId = u.accountId) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': accountId });
  const server = () => app.getHttpServer();
  async function login(email: string): Promise<User> {
    const res = await request(server()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0].id, userId: res.body.user.id };
  }
  const read = (u: User, accountId = u.accountId) => request(server()).get('/api/broadcasts/settings').set(as(u, accountId));
  const write = (u: User, body: object, accountId = u.accountId) => request(server()).put('/api/broadcasts/settings').set(as(u, accountId)).send(body);
  const setAdvisorPermission = (value: boolean) => prisma.membership.updateMany({ where: { accountId: owner.accountId, userId: advisor.userId }, data: { canSendBroadcasts: value } });
  /** Administrador temporal de la cuenta de demo: la semilla no trae ninguno. Usa la contraseña de la demo. */
  async function createAdmin(email: string): Promise<User> {
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    await prisma.user.deleteMany({ where: { email } });
    const user = await prisma.user.create({ data: { email, name: 'Admin e2e difusiones', passwordHash: template.passwordHash } });
    await prisma.membership.create({ data: { accountId: owner.accountId, userId: user.id, role: 'ADMIN' } });
    return login(email);
  }
  const reset = async () => {
    await prisma.broadcastSettings.deleteMany({ where: { accountId: { in: [owner.accountId, other.accountId] } } });
    await setAdvisorPermission(false);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    owner = await login('daniel@redzilla.co');
    // Otro asesor que el de la prueba de permiso: los dos archivos corren a la vez.
    advisor = await login('asesor2@redzilla.co');
    observer = await login('observador@redzilla.co');
    other = await login('dueno@sonrisa.co');
    admin = await createAdmin(ADMIN_EMAIL);
    await reset();
  });

  beforeEach(reset);

  afterAll(async () => {
    await reset();
    await prisma.user.deleteMany({ where: { email: ADMIN_EMAIL } });
    await app.close();
  });

  it('una cuenta que nunca los tocó tiene 7 días de descanso y excluye a los atendidos', async () => {
    expect((await read(owner).expect(200)).body).toEqual({ restDays: 7, excludeAttended: true });
    expect(await prisma.broadcastSettings.count({ where: { accountId: owner.accountId } })).toBe(0);
  });

  it('D42: el propietario cambia los días y apaga la exclusión; la lectura siguiente trae lo nuevo', async () => {
    expect((await write(owner, { restDays: 3, excludeAttended: false }).expect(200)).body).toEqual({ restDays: 3, excludeAttended: false });
    expect((await read(owner).expect(200)).body).toEqual({ restDays: 3, excludeAttended: false });
  });

  it('D42: el administrador también los cambia, y queda a su nombre', async () => {
    const since = new Date();
    expect((await write(admin, { restDays: 12 }).expect(200)).body).toEqual({ restDays: 12, excludeAttended: true });
    const log = await prisma.auditLog.findFirst({ where: { accountId: owner.accountId, action: 'broadcast_settings.updated', createdAt: { gte: since } }, orderBy: { createdAt: 'desc' } });
    expect(log).toMatchObject({ actorId: admin.userId, diff: { restDays: 12 } });
  });

  it('cambiar un solo ajuste conserva el otro', async () => {
    await write(owner, { restDays: 10, excludeAttended: false }).expect(200);
    expect((await write(owner, { restDays: 2 }).expect(200)).body).toEqual({ restDays: 2, excludeAttended: false });
    expect((await write(owner, { excludeAttended: true }).expect(200)).body).toEqual({ restDays: 2, excludeAttended: true });
  });

  it('D42: un asesor con permiso los lee y no los puede cambiar', async () => {
    await write(owner, { restDays: 5 }).expect(200);
    await setAdvisorPermission(true);
    expect((await read(advisor).expect(200)).body).toEqual({ restDays: 5, excludeAttended: true });
    await write(advisor, { restDays: 0 }).expect(403);
    expect((await read(owner).expect(200)).body.restDays).toBe(5);
  });

  it('D1: sin permiso de difusiones no se leen; el observador tampoco', async () => {
    await read(advisor).expect(403);
    await read(observer).expect(403);
    await write(observer, { restDays: 1 }).expect(403);
  });

  it('D36: el cambio queda registrado con quién y qué', async () => {
    const since = new Date();
    await write(owner, { restDays: 4 }).expect(200);
    const log = await prisma.auditLog.findFirst({ where: { accountId: owner.accountId, action: 'broadcast_settings.updated', createdAt: { gte: since } }, orderBy: { createdAt: 'desc' } });
    expect(log).toMatchObject({ actorId: owner.userId, entity: 'BroadcastSettings', entityId: owner.accountId, diff: { restDays: 4 } });
    expect(log!.createdAt.getTime()).toBeGreaterThanOrEqual(since.getTime());
  });

  it('valida: días entre 0 y 90, enteros; cuerpo vacío o con otro tipo se rechaza y no cambia nada', async () => {
    await write(owner, { restDays: 6 }).expect(200);
    for (const body of [{ restDays: -1 }, { restDays: 91 }, { restDays: 1.5 }, { restDays: '3' }, { excludeAttended: 'no' }, {}]) await write(owner, body).expect(400);
    expect((await read(owner).expect(200)).body).toEqual({ restDays: 6, excludeAttended: true });
    await write(owner, { restDays: 0 }).expect(200);
    await write(owner, { restDays: 90 }).expect(200);
  });

  it('aislamiento: cada cuenta tiene los suyos y otra empresa no entra a los de esta', async () => {
    await write(owner, { restDays: 9, excludeAttended: false }).expect(200);
    expect((await read(other).expect(200)).body).toEqual({ restDays: 7, excludeAttended: true });
    await write(other, { restDays: 1 }).expect(200);
    expect((await read(owner).expect(200)).body).toEqual({ restDays: 9, excludeAttended: false });
    await read(other, owner.accountId).expect(403);
    await write(other, { restDays: 30 }, owner.accountId).expect(403);
    expect((await read(owner).expect(200)).body.restDays).toBe(9);
  });

  it('sin sesión no hay acceso', async () => {
    await request(server()).get('/api/broadcasts/settings').set('x-account-id', owner.accountId).expect(401);
    await request(server()).put('/api/broadcasts/settings').set('x-account-id', owner.accountId).send({ restDays: 1 }).expect(401);
  });
});
