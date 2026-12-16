/**
 * R43: no se cambia el cargo de un miembro mientras tenga difusiones programadas o enviándose creadas por él (409 con
 * mensaje claro); al terminar o cancelarse el cambio pasa; las de otra persona u otra cuenta no bloquean. Por HTTP contra la
 * base real. Crea cuentas propias con sufijo único y borra solo esas por id.
 *
 * A7: estas pruebas levantan `AppModule` completo y por HTTP demuestran que la guarda de difusiones SÍ quedó registrada en
 * `MemberChangeGuards` (si alguien quita el registro de `BroadcastsMemberGuard.onModuleInit`, el 409 desaparece y esto falla):
 * R43 no puede fallar abierto en silencio.
 */
import 'dotenv/config';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type Who = { token: string; userId: string; membershipId: string; accountId: string };

describe('Cambio de cargo con difusiones en curso (R43, e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Who;
  let advisor: Who; // el miembro al que se le cambia el cargo
  let colleague: Who;
  let strangerOwner: Who; // otra cuenta
  let channelId: string;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  const server = () => app.getHttpServer();
  const as = (w: Who) => ({ authorization: `Bearer ${w.token}`, 'x-account-id': w.accountId });

  async function makeAccount(label: string) {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Cargo ${label}`, slug: `cargo-${label}-${suffix}` } });
    accountIds.push(account.id);
    const mk = async (tag: string, role: 'OWNER' | 'ADVISOR'): Promise<Who> => {
      const email = `cargo-${label}-${tag}-${suffix}@redzilla.test`;
      const user = await prisma.user.create({ data: { email, name: `Usuario ${tag}`, passwordHash: template.passwordHash } });
      userIds.push(user.id);
      const m = await prisma.membership.create({ data: { accountId: account.id, userId: user.id, role, canSendBroadcasts: true } });
      const res = await request(server()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
      return { token: res.body.accessToken as string, userId: user.id, membershipId: m.id, accountId: account.id };
    };
    return { account, mk };
  }

  const broadcast = (who: Who, status: 'SCHEDULED' | 'SENDING' | 'FINISHED' | 'CANCELED') =>
    prisma.broadcast.create({ data: { accountId: who.accountId, name: 'Promo', channelId, templateName: 'saludo', templateLanguage: 'es', variables: {}, audience: {}, status, createdById: who.userId, scheduledAt: new Date(Date.now() + 30 * 86_400_000) } });
  const setRole = (by: Who, target: Who, role: string) => request(server()).patch(`/api/members/${target.membershipId}`).set(as(by)).send({ role });
  const roleOf = async (w: Who) => (await prisma.membership.findUniqueOrThrow({ where: { id: w.membershipId } })).role;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) void job.stop();
    prisma = app.get(PrismaService);
    const a = await makeAccount('a');
    owner = await a.mk('owner', 'OWNER');
    advisor = await a.mk('adv', 'ADVISOR');
    colleague = await a.mk('col', 'ADVISOR');
    channelId = (await prisma.channelConnection.create({ data: { accountId: a.account.id, type: 'WHATSAPP', name: 'uno', externalId: `cargo-${suffix}`, settings: { simulated: true } } })).id;
    const b = await makeAccount('b');
    strangerOwner = await b.mk('owner', 'OWNER');
  }, 90_000);

  afterAll(async () => {
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  }, 60_000);

  it('con una programada, el cambio de cargo responde 409 con la cantidad y el cargo no cambia', async () => {
    const b = await broadcast(advisor, 'SCHEDULED');
    const res = await setRole(owner, advisor, 'MANAGER');
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('1 difusión programada o enviándose');
    expect(await roleOf(advisor)).toBe('ADVISOR');
    await prisma.broadcast.update({ where: { id: b.id }, data: { status: 'CANCELED' } });
  });

  it('con una en curso y una programada, el mensaje dice 2; al cancelarse o terminar, el cambio pasa', async () => {
    const programada = await broadcast(advisor, 'SCHEDULED');
    const enCurso = await broadcast(advisor, 'SENDING');
    const res = await setRole(owner, advisor, 'MANAGER');
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('2 difusiones programadas o enviándose');
    expect(await roleOf(advisor)).toBe('ADVISOR');
    await prisma.broadcast.update({ where: { id: programada.id }, data: { status: 'CANCELED' } });
    expect((await setRole(owner, advisor, 'MANAGER')).status).toBe(409); // sigue una enviándose
    await prisma.broadcast.update({ where: { id: enCurso.id }, data: { status: 'FINISHED' } });
    await setRole(owner, advisor, 'MANAGER').expect(200);
    expect(await roleOf(advisor)).toBe('MANAGER');
    await setRole(owner, advisor, 'ADVISOR').expect(200);
  });

  it('las de otra persona de la cuenta, las de otra cuenta y las ya terminadas o canceladas no bloquean', async () => {
    await broadcast(colleague, 'SCHEDULED');
    await broadcast(colleague, 'SENDING');
    await broadcast(strangerOwner, 'SCHEDULED');
    await broadcast(advisor, 'FINISHED');
    await broadcast(advisor, 'CANCELED');
    await setRole(owner, advisor, 'MANAGER').expect(200);
    expect(await roleOf(advisor)).toBe('MANAGER');
    await setRole(owner, advisor, 'ADVISOR').expect(200);
  });

  it('quitar el permiso de difusiones o desactivar a la persona NO se bloquea (el reloj las cancela con PERMISSION)', async () => {
    const b = await broadcast(advisor, 'SCHEDULED');
    await request(server()).patch(`/api/members/${advisor.membershipId}`).set(as(owner)).send({ canSendBroadcasts: false }).expect(200);
    await request(server()).patch(`/api/members/${advisor.membershipId}`).set(as(owner)).send({ isActive: false }).expect(200);
    await request(server()).patch(`/api/members/${advisor.membershipId}`).set(as(owner)).send({ isActive: true, canSendBroadcasts: true }).expect(200);
    await prisma.broadcast.update({ where: { id: b.id }, data: { status: 'CANCELED' } });
  });

  /** Invita por HTTP (como el propietario) y devuelve el token del enlace de la invitación. */
  async function inviteToken(email: string, role: string) {
    const res = await request(server()).post('/api/members/invite').set(as(owner)).send({ email, role }).expect(201);
    return String(res.body.inviteUrl).split('/').pop() as string;
  }
  // Quien ya tiene usuario acepta con su contraseña de siempre (la de la plantilla).
  const accept = (token: string) => request(server()).post('/api/auth/invitations/accept').send({ token, name: 'Persona Invitada', password: 'Redzy2026!' });
  const advisorEmail = () => `cargo-a-adv-${suffix}@redzilla.test`;

  it('A4: aceptar una invitación con OTRO cargo no se salta la guarda: 409 con el mismo mensaje y el cargo no cambia', async () => {
    const b = await broadcast(advisor, 'SCHEDULED');
    const token = await inviteToken(advisorEmail(), 'MANAGER');
    const res = await accept(token);
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('No se puede cambiar el cargo de esta persona: tiene 1 difusión programada o enviándose');
    expect(await roleOf(advisor)).toBe('ADVISOR');
    // la invitación no se gastó: al terminar la difusión, la misma invitación sirve
    await prisma.broadcast.update({ where: { id: b.id }, data: { status: 'CANCELED' } });
    await accept(token).expect(200);
    expect(await roleOf(advisor)).toBe('MANAGER');
    await setRole(owner, advisor, 'ADVISOR').expect(200);
  });

  it('A4: una invitación con el MISMO cargo que ya tiene no se bloquea aunque tenga difusiones en curso (no cambia nada)', async () => {
    const b = await broadcast(advisor, 'SENDING');
    const token = await inviteToken(advisorEmail(), 'ADVISOR');
    await accept(token).expect(200);
    expect(await roleOf(advisor)).toBe('ADVISOR');
    await prisma.broadcast.update({ where: { id: b.id }, data: { status: 'FINISHED' } });
  });

  it('A4: una invitación a alguien que aún no es miembro (sin difusiones posibles) sigue funcionando', async () => {
    const email = `cargo-nuevo-${suffix}@redzilla.test`;
    const token = await inviteToken(email, 'ADVISOR');
    await accept(token).expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    userIds.push(user.id);
    expect(await prisma.membership.count({ where: { userId: user.id, accountId: owner.accountId, role: 'ADVISOR' } })).toBe(1);
  });

  it('la cuenta de otro propietario no puede cambiar el cargo de este miembro (aislamiento)', async () => {
    await setRole(strangerOwner, advisor, 'MANAGER').expect(404);
    expect(await roleOf(advisor)).toBe('ADVISOR');
  });
});
