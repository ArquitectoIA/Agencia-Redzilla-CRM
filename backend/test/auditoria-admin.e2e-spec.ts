/**
 * G3 · Auditoría del administrador contra la base de pruebas: lo que hace el equipo queda con autor y se consulta por cuenta y por
 * persona; entrar a ver una cuenta pide motivo y el servidor lo exige; las acciones no aparecen en la auditoría de la cuenta; y
 * quien no es del equipo, o es de otra cuenta, no entra (regla 7).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

interface Session { token: string; id: string; accountId: string }

describe('Auditoría del administrador', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let operador: Session;
  let dueno: Session; // cuenta A
  let otroDueno: Session; // cuenta B
  const desde = new Date();
  let cambioDeLlave: string;

  async function login(email: string): Promise<Session> {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    const me = await request(app.getHttpServer()).get('/api/auth/me').set('authorization', `Bearer ${res.body.accessToken}`).expect(200);
    return { token: res.body.accessToken as string, id: me.body.id as string, accountId: me.body.accounts[0]?.id as string };
  }
  const as = (method: 'get' | 'post' | 'patch', url: string, s: Session, accountId?: string) => {
    const r = request(app.getHttpServer())[method](url).set('authorization', `Bearer ${s.token}`);
    return accountId ? r.set('x-account-id', accountId) : r;
  };
  const limpiar = async () => {
    await prisma.auditLog.deleteMany({ where: { createdAt: { gte: desde }, action: { in: ['account.entered', 'account.plan_changed'] }, actorId: operador.id } });
    if (cambioDeLlave) await prisma.platformAiKeyChange.deleteMany({ where: { id: cambioDeLlave } });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    operador = await login('operador@redzy.app');
    dueno = await login('daniel@redzilla.co');
    otroDueno = await login('dueno@sonrisa.co');
    // Parte sin entradas previas del operador (otras pruebas de la misma base también «entran» a cuentas, y valen 8 horas).
    await prisma.auditLog.deleteMany({ where: { action: 'account.entered', actorId: operador.id } });
  }, 90_000);

  afterAll(async () => {
    await limpiar();
    await app.close();
  });

  it('sin sesión, o sin ser del equipo, nadie consulta ni entra: ni el dueño de la cuenta ni el de otra', async () => {
    await request(app.getHttpServer()).get('/api/admin/auditoria').expect(401);
    for (const s of [dueno, otroDueno]) {
      await as('get', '/api/admin/auditoria', s).expect(403);
      await as('get', '/api/admin/auditoria/filtros', s).expect(403);
      await as('post', `/api/admin/accounts/${dueno.accountId}/entrar`, s).send({ motivo: 'Quiero ver la cuenta' }).expect(403);
    }
  });

  it('la sesión del operador marca las cuentas a las que entra por ser del equipo, para que la web pida el motivo', async () => {
    const me = await as('get', '/api/auth/me', operador).expect(200);
    const cuenta = me.body.accounts.find((a: { id: string }) => a.id === dueno.accountId);
    expect(cuenta.porOperador).toBe(true);
    const delDueno = await as('get', '/api/auth/me', dueno).expect(200);
    expect(delDueno.body.accounts.some((a: { porOperador?: boolean }) => a.porOperador)).toBe(false);
  });

  it('el operador sin motivo anotado no entra a la cuenta, aunque la web se lo saltara', async () => {
    const res = await as('get', '/api/account', operador, dueno.accountId).expect(403);
    expect(res.body.code).toBe('ENTRADA_SIN_MOTIVO');
  });

  it('entrar pide un motivo de verdad y a una cuenta que existe', async () => {
    await as('post', `/api/admin/accounts/${dueno.accountId}/entrar`, operador).send({}).expect(400);
    await as('post', `/api/admin/accounts/${dueno.accountId}/entrar`, operador).send({ motivo: 'ok' }).expect(400);
    await as('post', '/api/admin/accounts/no-existe/entrar', operador).send({ motivo: 'Revisar la conexión' }).expect(404);
  });

  it('con el motivo anotado el operador entra, y queda quién, qué cuenta y por qué', async () => {
    await as('post', `/api/admin/accounts/${dueno.accountId}/entrar`, operador).send({ motivo: 'Revisar la conexión de WhatsApp' }).expect(200);
    await as('get', '/api/account', operador, dueno.accountId).expect(200);
    // El permiso es de cada cuenta: la entrada a A no abre B.
    await as('get', '/api/account', operador, otroDueno.accountId).expect(403);

    const res = await as('get', `/api/admin/auditoria?cuentaId=${dueno.accountId}&personaId=${operador.id}&accion=account.entered`, operador).expect(200);
    expect(res.body.items[0]).toMatchObject({
      accion: 'account.entered',
      etiqueta: 'Entró a ver la empresa',
      motivo: 'Revisar la conexión de WhatsApp',
      persona: { id: operador.id },
      cuenta: { id: dueno.accountId },
    });
  });

  it('las acciones del equipo quedan con autor y sin accountId: la auditoría de la cuenta no las ve', async () => {
    const cuenta = await prisma.account.findUniqueOrThrow({ where: { id: dueno.accountId }, select: { plan: true } });
    await as('patch', `/api/admin/accounts/${dueno.accountId}/plan`, operador).send({ plan: cuenta.plan }).expect(200);
    const fila = await prisma.auditLog.findFirstOrThrow({ where: { action: 'account.plan_changed', entityId: dueno.accountId, createdAt: { gte: desde } } });
    expect(fila).toMatchObject({ actorId: operador.id, accountId: null });
    expect(await prisma.auditLog.count({ where: { accountId: dueno.accountId, action: { in: ['account.plan_changed', 'account.entered'] }, createdAt: { gte: desde } } })).toBe(0);
  });

  it('se consulta por cuenta y por persona; otra cuenta no aparece', async () => {
    const porCuenta = await as('get', `/api/admin/auditoria?cuentaId=${dueno.accountId}`, operador).expect(200);
    expect(porCuenta.body.items.length).toBeGreaterThan(1);
    expect(porCuenta.body.items.every((i: { cuenta: { id: string } | null }) => i.cuenta?.id === dueno.accountId)).toBe(true);
    const deOtra = await as('get', `/api/admin/auditoria?cuentaId=${otroDueno.accountId}&accion=account.entered`, operador).expect(200);
    expect(deOtra.body.items).toEqual([]);
    const porPersona = await as('get', `/api/admin/auditoria?personaId=${dueno.id}`, operador).expect(200);
    expect(porPersona.body.items).toEqual([]);
  });

  it('suma las llaves de IA de la plataforma sin anotarlas dos veces', async () => {
    const fila = await prisma.platformAiKeyChange.create({ data: { provider: 'groq', slot: 'PRIMARY', action: 'TEST', ok: true, userId: operador.id } });
    cambioDeLlave = fila.id;
    const res = await as('get', '/api/admin/auditoria?accion=ia.llave_probada', operador).expect(200);
    const item = res.body.items.find((i: { id: string }) => i.id === `k:${fila.id}`);
    expect(item).toMatchObject({ accion: 'ia.llave_probada', persona: { id: operador.id }, cuenta: null });
    expect(await prisma.auditLog.count({ where: { action: { startsWith: 'ia.' } } })).toBe(0);
    // Con una cuenta elegida no aplican.
    const conCuenta = await as('get', `/api/admin/auditoria?cuentaId=${dueno.accountId}&accion=ia.llave_probada`, operador).expect(200);
    expect(conCuenta.body.items).toEqual([]);
  });

  it('pagina con cursor sin repetir ni saltar', async () => {
    const primera = await as('get', '/api/admin/auditoria?limite=1', operador).expect(200);
    expect(primera.body.items).toHaveLength(1);
    expect(primera.body.siguiente).toEqual(expect.any(String));
    const segunda = await as('get', `/api/admin/auditoria?limite=1&cursor=${encodeURIComponent(primera.body.siguiente)}`, operador).expect(200);
    expect(segunda.body.items[0].id).not.toBe(primera.body.items[0].id);
    await as('get', '/api/admin/auditoria?cursor=basura', operador).expect(400);
  });
});
