/**
 * A7 · Soporte dedicado contra la base de pruebas: el primer pago crea el pendiente, el equipo pega el enlace, la cuenta ve solo
 * el suyo, el número y los videos se editan desde el panel y otra cuenta o una persona sin permiso no entra (regla 7).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { PAGO_CONFIRMADO } from '../src/modules/billing/billing.constants.js';

interface Session { token: string; accountId: string; accounts: { id: string; grupoSoporteUrl: string | null }[] }

const GRUPO = 'https://chat.whatsapp.com/GrupoDeDaniel01';
/** Todo video que crea esta prueba lleva este tema: así solo borra lo suyo. */
const TEMA_PRUEBA = 'prueba-a7';

describe('Soporte dedicado', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventEmitter2;
  let operador: Session;
  let dueno: Session; // cuenta A
  let otroDueno: Session; // cuenta B

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    const me = await request(app.getHttpServer()).get('/api/auth/me').set('authorization', `Bearer ${res.body.accessToken}`).expect(200);
    return { token: res.body.accessToken as string, accountId: me.body.accounts[0]?.id as string, accounts: me.body.accounts };
  }
  const as = (method: 'get' | 'put' | 'patch' | 'post' | 'delete', url: string, s: Session, accountId?: string) => {
    const r = request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`);
    return accountId ? r.set('x-account-id', accountId) : r;
  };
  const limpiar = async () => {
    await prisma.supportGroup.deleteMany({ where: { accountId: { in: [dueno.accountId, otroDueno.accountId] } } });
    await prisma.platformSetting.deleteMany({ where: { key: 'soporte.whatsapp' } });
    await prisma.trainingVideo.deleteMany({ where: { tema: { startsWith: TEMA_PRUEBA } } });
  };
  const pago = (accountId: string, primerPago = true) => events.emitAsync(PAGO_CONFIRMADO, { accountId, paymentId: 'p-test', amountCop: 80_000, months: 1, periodEnd: new Date(), primerPago });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    events = moduleRef.get(EventEmitter2);
    operador = await login('operador@redzy.app');
    dueno = await login('daniel@redzilla.co');
    otroDueno = await login('dueno@sonrisa.co');
    await limpiar();
  }, 90_000);

  afterAll(async () => {
    await limpiar();
    await app.close();
  });

  it('sin sesión se rechaza todo lo del panel y de los videos, pero el número se lee abierto', async () => {
    await request(app.getHttpServer()).get('/api/admin/soporte/grupos').expect(401);
    await request(app.getHttpServer()).put('/api/admin/soporte/asistencia').send({ numero: '573001112233' }).expect(401);
    await request(app.getHttpServer()).get('/api/ayuda/videos').expect(401);
    await request(app.getHttpServer()).get('/api/soporte/asistencia').expect(200);
  });

  it('una cuenta, aunque sea propietaria, no entra a nada del panel de soporte (otra cuenta, regla 7)', async () => {
    for (const s of [dueno, otroDueno]) {
      await as('get', '/api/admin/soporte/grupos', s, s.accountId).expect(403);
      await as('put', `/api/admin/soporte/grupos/${dueno.accountId}`, s, s.accountId).send({ url: GRUPO }).expect(403);
      await as('put', '/api/admin/soporte/asistencia', s, s.accountId).send({ numero: '573001112233' }).expect(403);
      await as('get', '/api/admin/soporte/videos', s, s.accountId).expect(403);
      await as('post', '/api/admin/soporte/videos', s, s.accountId).send({ titulo: 'x', tema: TEMA_PRUEBA, url: 'https://youtu.be/x' }).expect(403);
      await as('delete', '/api/admin/soporte/videos/lo-que-sea', s, s.accountId).expect(403);
    }
    expect(await prisma.supportGroup.count({ where: { accountId: dueno.accountId } })).toBe(0);
  });

  it('el primer pago crea un solo pendiente; el segundo pago y el aviso repetido no crean otro', async () => {
    await pago(dueno.accountId, false);
    expect(await prisma.supportGroup.count({ where: { accountId: dueno.accountId } })).toBe(0);
    await pago(dueno.accountId);
    await pago(dueno.accountId);
    expect(await prisma.supportGroup.count({ where: { accountId: dueno.accountId } })).toBe(1);
    const r = await as('get', '/api/admin/soporte/grupos', operador).expect(200);
    const fila = r.body.find((g: { accountId: string }) => g.accountId === dueno.accountId);
    expect(fila).toMatchObject({ estado: 'PENDING', url: null });
    expect(r.body.some((g: { accountId: string }) => g.accountId === otroDueno.accountId)).toBe(false);
  });

  it('rechaza un enlace que no es de grupo de WhatsApp y una cuenta que no existe', async () => {
    for (const url of ['https://evil.com/x', 'http://chat.whatsapp.com/x', 'https://chat.whatsapp.com/', 'javascript:alert(1)']) {
      await as('put', `/api/admin/soporte/grupos/${dueno.accountId}`, operador).send({ url }).expect(400);
    }
    await as('put', '/api/admin/soporte/grupos/no-existe', operador).send({ url: GRUPO }).expect(404);
    expect((await prisma.supportGroup.findUniqueOrThrow({ where: { accountId: dueno.accountId } })).status).toBe('PENDING');
  });

  it('pegar el enlace marca el grupo como creado, lo anota en auditoría y sale de los pendientes', async () => {
    await as('put', `/api/admin/soporte/grupos/${dueno.accountId}`, operador).send({ url: ` ${GRUPO} ` }).expect(200);
    const g = await prisma.supportGroup.findUniqueOrThrow({ where: { accountId: dueno.accountId } });
    expect(g).toMatchObject({ status: 'CREATED', url: GRUPO });
    expect(g.createdById).toBeTruthy();
    expect(await prisma.auditLog.count({ where: { action: 'support.group_created', entityId: dueno.accountId } })).toBeGreaterThan(0);
    expect((await as('get', '/api/admin/soporte/grupos', operador).expect(200)).body.some((x: { accountId: string }) => x.accountId === dueno.accountId)).toBe(false);
    expect((await as('get', '/api/admin/soporte/grupos?estado=todos', operador).expect(200)).body.some((x: { accountId: string }) => x.accountId === dueno.accountId)).toBe(true);
  });

  it('el cliente ve su enlace en sus datos y la otra cuenta no lo ve', async () => {
    const mio = await as('get', '/api/auth/me', dueno).expect(200);
    expect(mio.body.accounts.find((a: { id: string }) => a.id === dueno.accountId).grupoSoporteUrl).toBe(GRUPO);
    const ajeno = await as('get', '/api/auth/me', otroDueno).expect(200);
    expect(JSON.stringify(ajeno.body)).not.toContain(GRUPO);
    for (const a of ajeno.body.accounts) expect(a.grupoSoporteUrl).toBeNull();
  });

  it('el número de asistencia se cambia en el panel y se lee sin sesión; vacío vuelve al del servidor', async () => {
    expect((await request(app.getHttpServer()).get('/api/soporte/asistencia').expect(200)).body).toEqual({ numero: null });
    await as('put', '/api/admin/soporte/asistencia', operador).send({ numero: 'abc' }).expect(400);
    await as('put', '/api/admin/soporte/asistencia', operador).send({ numero: '+57 300 111 2233' }).expect(200);
    expect((await request(app.getHttpServer()).get('/api/soporte/asistencia').expect(200)).body).toEqual({ numero: '573001112233' });
    expect((await as('get', '/api/admin/soporte/asistencia', operador).expect(200)).body).toEqual({ numero: '573001112233' });
    await as('put', '/api/admin/soporte/asistencia', operador).send({ numero: '' }).expect(200);
    expect((await request(app.getHttpServer()).get('/api/soporte/asistencia').expect(200)).body).toEqual({ numero: null });
  });

  it('videos: crear, validar, ordenar, editar y borrar; las cuentas los ven en orden con id, título, tema y enlace', async () => {
    await as('post', '/api/admin/soporte/videos', operador).send({ titulo: 'Malo', tema: TEMA_PRUEBA, url: 'http://inseguro.co' }).expect(400);
    await as('post', '/api/admin/soporte/videos', operador).send({ titulo: '', tema: TEMA_PRUEBA, url: 'https://youtu.be/x' }).expect(400);
    const a = (await as('post', '/api/admin/soporte/videos', operador).send({ titulo: 'Conectar WhatsApp', tema: `${TEMA_PRUEBA} 1`, url: 'https://youtu.be/aaa' }).expect(201)).body;
    const b = (await as('post', '/api/admin/soporte/videos', operador).send({ titulo: 'El embudo', tema: `${TEMA_PRUEBA} 2`, url: 'https://youtu.be/bbb' }).expect(201)).body;
    let lista = (await as('get', '/api/ayuda/videos', dueno, dueno.accountId).expect(200)).body.items;
    expect(lista).toEqual([
      { id: a.id, titulo: 'Conectar WhatsApp', tema: `${TEMA_PRUEBA} 1`, url: 'https://youtu.be/aaa' },
      { id: b.id, titulo: 'El embudo', tema: `${TEMA_PRUEBA} 2`, url: 'https://youtu.be/bbb' },
    ]);
    await as('put', '/api/admin/soporte/videos/orden', operador).send({ ids: [b.id, a.id] }).expect(200);
    await as('patch', `/api/admin/soporte/videos/${a.id}`, operador).send({ titulo: 'Conectar tu WhatsApp' }).expect(200);
    await as('patch', `/api/admin/soporte/videos/${a.id}`, operador).send({}).expect(400);
    await as('patch', '/api/admin/soporte/videos/no-existe', operador).send({ titulo: 'x' }).expect(404);
    lista = (await as('get', '/api/ayuda/videos', otroDueno, otroDueno.accountId).expect(200)).body.items;
    expect(lista.map((v: { id: string }) => v.id)).toEqual([b.id, a.id]);
    expect(lista[1].titulo).toBe('Conectar tu WhatsApp');
    await as('delete', `/api/admin/soporte/videos/${b.id}`, operador).expect(200);
    await as('delete', `/api/admin/soporte/videos/${b.id}`, operador).expect(404);
    expect((await as('get', '/api/ayuda/videos', dueno, dueno.accountId).expect(200)).body.items).toHaveLength(1);
  });

  it('usar la cuenta de otra para pedir los videos se rechaza', async () => {
    await as('get', '/api/ayuda/videos', otroDueno, dueno.accountId).expect(403);
  });

  it('con la cuenta bloqueada por falta de pago los videos, el número y el enlace siguen abiertos', async () => {
    const antes = await prisma.account.findUniqueOrThrow({ where: { id: dueno.accountId }, select: { planVenceEl: true } });
    await prisma.account.update({ where: { id: dueno.accountId }, data: { planVenceEl: new Date(Date.now() - 3 * 86_400_000) } });
    try {
      expect((await as('get', '/api/tags', dueno, dueno.accountId).expect(403)).body.code).toBe('CUENTA_BLOQUEADA');
      await as('get', '/api/ayuda/videos', dueno, dueno.accountId).expect(200);
      await request(app.getHttpServer()).get('/api/soporte/asistencia').expect(200);
      const me = await as('get', '/api/auth/me', dueno).expect(200);
      expect(me.body.accounts.find((a: { id: string }) => a.id === dueno.accountId).grupoSoporteUrl).toBe(GRUPO);
    } finally {
      await prisma.account.update({ where: { id: dueno.accountId }, data: { planVenceEl: antes.planVenceEl } });
    }
  });
});
