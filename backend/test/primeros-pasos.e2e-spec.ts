/**
 * C2 · «Primeros pasos» de punta a punta contra la base de pruebas: sin sesión no entra, otra cuenta no puede leer ni marcar los pasos
 * de esta (regla 7), un asesor no ve pasos de configuración, las cuentas antiguas no ven la lista y abrir la IA cumple dos pasos.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { ChannelsService } from '../src/modules/channels/channels.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';

interface Session { token: string; accountId: string }

describe('Primeros pasos (C2)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Session;
  let other: Session;
  let asesor: Session;
  let canales: ChannelsService;
  let usuarios: UsersService;
  let bandeja: InboxService;
  const originales = new Map<string, { primerosPasosActivos: boolean; iaRevisadaAt: Date | null; primerosPasosCompletadosAt: Date | null }>();

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  }
  const as = (method: 'get' | 'post', url: string, s: Session, cuenta = s.accountId) =>
    request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`).set('x-account-id', cuenta);
  const estado = async (s: Session) => (await as('get', '/api/ayuda/primeros-pasos', s).expect(200)).body;
  const activar = (id: string, activo: boolean) => prisma.account.update({ where: { id }, data: { primerosPasosActivos: activo, iaRevisadaAt: null, primerosPasosCompletadosAt: null } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    canales = moduleRef.get(ChannelsService, { strict: false });
    usuarios = moduleRef.get(UsersService, { strict: false });
    bandeja = moduleRef.get(InboxService, { strict: false });
    owner = await login('daniel@redzilla.co');
    other = await login('dueno@sonrisa.co');
    asesor = await login('asesor1@redzilla.co');
    for (const id of [owner.accountId, other.accountId]) {
      const a = await prisma.account.findUniqueOrThrow({ where: { id }, select: { primerosPasosActivos: true, iaRevisadaAt: true, primerosPasosCompletadosAt: true } });
      originales.set(id, a);
    }
  });

  beforeEach(async () => {
    await activar(owner.accountId, true);
    await activar(other.accountId, true);
  });

  afterAll(async () => {
    for (const [id, a] of originales) await prisma.account.update({ where: { id }, data: a });
    await app.close();
  });

  it('sin sesión se rechaza', async () => {
    await request(app.getHttpServer()).get('/api/ayuda/primeros-pasos').expect(401);
    await request(app.getHttpServer()).post('/api/ayuda/primeros-pasos/ia').expect(401);
  });

  it('otra cuenta no entra: pedir los pasos de una cuenta ajena se rechaza', async () => {
    await as('get', '/api/ayuda/primeros-pasos', other, owner.accountId).expect(403);
    await as('post', '/api/ayuda/primeros-pasos/ia', other, owner.accountId).expect(403);
    expect((await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId } })).iaRevisadaAt).toBeNull();
  });

  it('el propietario de una cuenta nueva ve cinco pasos y abrir la IA cumple dos', async () => {
    const antes = await estado(owner);
    expect(antes.visible).toBe(true);
    expect(antes.total).toBe(5);
    expect(antes.pasos.find((p: { id: string }) => p.id === 'ia').hecho).toBe(false);
    await as('post', '/api/ayuda/primeros-pasos/ia', owner).expect(200, { registrada: true });
    const despues = await estado(owner);
    expect(despues.pasos.filter((p: { hecho: boolean }) => p.hecho).map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining(['ia', 'redzy']));
    // Marcar en una cuenta no toca la otra.
    expect((await prisma.account.findUniqueOrThrow({ where: { id: other.accountId } })).iaRevisadaAt).toBeNull();
  });

  it('una cuenta que ya completó la lista no la vuelve a ver, aunque le falten pasos', async () => {
    expect((await estado(owner)).visible).toBe(true);
    await prisma.account.update({ where: { id: owner.accountId }, data: { primerosPasosCompletadosAt: new Date() } });
    expect((await estado(owner)).visible).toBe(false);
    // Solo se ocultó esa cuenta.
    expect((await estado(other)).visible).toBe(true);
  });

  it('las cuentas que ya existían no ven la lista', async () => {
    await activar(owner.accountId, false);
    expect((await estado(owner)).visible).toBe(false);
  });

  it('un asesor invitado no ve pasos de configuración ni puede cumplirlos', async () => {
    expect((await estado(asesor)).visible).toBe(false);
    await as('post', '/api/ayuda/primeros-pasos/ia', asesor).expect(200, { registrada: false });
    expect((await prisma.account.findUniqueOrThrow({ where: { id: asesor.accountId } })).iaRevisadaAt).toBeNull();
  });

  it('los pasos calculados se comportan igual contra la base real: práctica no cuenta, WhatsApp real sí; equipo por invitación; sin mensajes no hay primer mensaje', async () => {
    const base = await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId }, select: { agencyId: true } });
    const cuenta = await prisma.account.create({ data: { agencyId: base.agencyId, name: 'Cuenta C2 temporal', slug: 'c2-temporal-' + Date.now(), primerosPasosActivos: true } });
    try {
      const id = cuenta.id;
      expect(await canales.tieneWhatsappReal(id)).toBe(false);
      await prisma.channelConnection.create({ data: { accountId: id, type: 'WHATSAPP', name: 'Práctica', externalId: 'c2-practica-' + id, status: 'CONNECTED', settings: { simulated: true } } });
      expect(await canales.tieneWhatsappReal(id)).toBe(false);
      await prisma.channelConnection.create({ data: { accountId: id, type: 'WHATSAPP', name: 'Real', externalId: 'c2-real-' + id, status: 'CONNECTED', settings: { simulated: false } } });
      expect(await canales.tieneWhatsappReal(id)).toBe(true);

      expect(await usuarios.hayEquipo(id)).toBe(false);
      const dueno = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
      await prisma.membership.create({ data: { accountId: id, userId: dueno.id, role: 'OWNER' } });
      expect(await usuarios.hayEquipo(id)).toBe(false); // otro miembro en otra cuenta no cuenta
      await prisma.invitation.create({ data: { accountId: id, email: 'nuevo@c2.co', role: 'ADVISOR', tokenHash: 'c2-' + id, invitedById: dueno.id, expiresAt: new Date(Date.now() + 86_400_000) } });
      expect(await usuarios.hayEquipo(id)).toBe(true);
      await prisma.invitation.updateMany({ where: { accountId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect(await usuarios.hayEquipo(id)).toBe(false); // vencida no cuenta

      expect(await bandeja.hayMensajeDePersona(id)).toBe(false);
    } finally {
      await prisma.account.delete({ where: { id: cuenta.id } });
    }
  });

  it('de punta a punta con la base real: con 4 de 5 no se anota nada; al completar se anota la fecha una sola vez y la lista no vuelve aunque se desconecte el WhatsApp', async () => {
    const base = await prisma.account.findUniqueOrThrow({ where: { id: owner.accountId }, select: { agencyId: true } });
    const dueno = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const cuenta = await prisma.account.create({ data: { agencyId: base.agencyId, name: 'Cuenta C2 completa', slug: 'c2-completa-' + Date.now(), primerosPasosActivos: true } });
    const id = cuenta.id;
    const temporal: Session = { token: owner.token, accountId: id };
    const fecha = async () => (await prisma.account.findUniqueOrThrow({ where: { id }, select: { primerosPasosCompletadosAt: true } })).primerosPasosCompletadosAt;
    try {
      await prisma.membership.create({ data: { accountId: id, userId: dueno.id, role: 'OWNER' } });
      const canal = await prisma.channelConnection.create({ data: { accountId: id, type: 'WHATSAPP', name: 'Real', externalId: 'c2-completa-' + id, status: 'CONNECTED', settings: { simulated: false } } });
      await prisma.invitation.create({ data: { accountId: id, email: 'nuevo@c2.co', role: 'ADVISOR', tokenHash: 'c2c-' + id, invitedById: dueno.id, expiresAt: new Date(Date.now() + 86_400_000) } });
      await prisma.account.update({ where: { id }, data: { iaRevisadaAt: new Date() } });

      // 4 de 5: WhatsApp, equipo, IA y Redzy; falta el primer mensaje.
      const casi = await estado(temporal);
      expect(casi.visible).toBe(true);
      expect(casi.hechos).toBe(4);
      expect(await fecha()).toBeNull();

      const persona = await prisma.person.create({ data: { accountId: id, name: 'Cliente C2' } });
      const chat = await prisma.conversation.create({ data: { accountId: id, personId: persona.id, channelId: canal.id } });
      // Una nota interna no completa el paso.
      await prisma.message.create({ data: { accountId: id, conversationId: chat.id, direction: 'OUTBOUND', senderType: 'USER', senderUserId: dueno.id, type: 'NOTE', body: 'nota' } });
      expect((await estado(temporal)).hechos).toBe(4);
      expect(await fecha()).toBeNull();

      await prisma.message.create({ data: { accountId: id, conversationId: chat.id, direction: 'OUTBOUND', senderType: 'USER', senderUserId: dueno.id, type: 'TEXT', body: 'hola' } });
      expect((await estado(temporal)).visible).toBe(false);
      const primera = await fecha();
      expect(primera).toBeInstanceOf(Date);

      // Repetirlo no mueve la fecha, y desconectar el WhatsApp no hace volver la lista.
      await estado(temporal);
      expect((await fecha())!.getTime()).toBe(primera!.getTime());
      await prisma.channelConnection.update({ where: { id: canal.id }, data: { status: 'DISCONNECTED' } });
      expect((await estado(temporal)).visible).toBe(false);
    } finally {
      await prisma.account.delete({ where: { id } });
    }
  });
});
