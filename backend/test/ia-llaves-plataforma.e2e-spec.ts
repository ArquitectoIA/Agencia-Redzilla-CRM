/**
 * D6 · «IA de la plataforma» de punta a punta por HTTP: solo el equipo de la plataforma entra, las llaves van cifradas,
 * nunca salen completas ni en las respuestas ni en el historial, y cada cambio deja su autor.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { AiGatewayService } from '../src/modules/ai/ai-gateway.service.js';
import { platformKeyStore } from '../src/modules/ai/providers/platform-key-store.js';

const LLAVE = 'gsk_prueba_completa_ABCD1234';

describe('IA de la plataforma (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let gateway: AiGatewayService;
  let equipo = { token: '', accountId: '' };
  let dueno = { token: '', accountId: '' };
  let otraEmpresa = { token: '', accountId: '' };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: (res.body.user.accounts[0]?.id ?? '') as string };
  };
  const como = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, ...(u.accountId ? { 'x-account-id': u.accountId } : {}) });
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    gateway = moduleRef.get(AiGatewayService);
    equipo = await login('operador@redzy.app');
    dueno = await login('daniel@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
  });

  afterEach(async () => {
    await prisma.platformAiKey.deleteMany();
    await prisma.platformAiKeyChange.deleteMany();
    platformKeyStore.replaceAll([]);
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('quién puede', () => {
    it('un cliente (dueño de su cuenta o de otra) no entra a ninguna ruta: 403, y nada cambia', async () => {
      for (const u of [dueno, otraEmpresa]) {
        await api().get('/api/admin/ai/platform/keys').set(como(u)).expect(403);
        await api().put('/api/admin/ai/platform/keys/groq/PRIMARY').set(como(u)).send({ key: LLAVE }).expect(403);
        await api().delete('/api/admin/ai/platform/keys/groq/PRIMARY').set(como(u)).expect(403);
        await api().post('/api/admin/ai/platform/keys/groq/PRIMARY/test').set(como(u)).expect(403);
        await api().get('/api/admin/ai/platform/plan-caps').set(como(u)).expect(403);
        await api().put('/api/admin/ai/platform/plan-caps/Básico').set(como(u)).send({ dailyCap: 1 }).expect(403);
        await api().get('/api/admin/ai/platform/accounts').set(como(u)).expect(403);
      }
      expect(await prisma.platformAiKey.count()).toBe(0);
    });

    it('sin sesión, 401', async () => {
      await api().get('/api/admin/ai/platform/keys').expect(401);
    });
  });

  describe('poner, probar y cambiar la llave', () => {
    it('guarda cifrada, devuelve solo el final, deja el autor y los proveedores la usan al instante', async () => {
      const res = await api().put('/api/admin/ai/platform/keys/groq/PRIMARY').set(como(equipo)).send({ key: LLAVE }).expect(200);
      expect(res.body.masked).toBe('••••1234');
      expect(JSON.stringify(res.body)).not.toContain(LLAVE);

      const fila = await prisma.platformAiKey.findUniqueOrThrow({ where: { provider_slot: { provider: 'groq', slot: 'PRIMARY' } } });
      expect(fila.keyEnc).not.toContain(LLAVE);
      expect(fila.last4).toBe('1234');
      expect(platformKeyStore.first('groq')).toBe(LLAVE);

      const vista = await api().get('/api/admin/ai/platform/keys').set(como(equipo)).expect(200);
      expect(JSON.stringify(vista.body)).not.toContain(LLAVE);
      const groq = vista.body.providers.find((p: { provider: string }) => p.provider === 'groq');
      expect(groq.source).toBe('panel');
      expect(groq.slots[0]).toMatchObject({ slot: 'PRIMARY', set: true, masked: '••••1234', updatedBy: 'Operador Redzy' });
      expect(groq.slots[1]).toMatchObject({ slot: 'BACKUP', set: false, masked: null });
      expect(vista.body.changes[0]).toMatchObject({ provider: 'groq', slot: 'PRIMARY', action: 'SET', by: 'Operador Redzy' });
    });

    it('cambiar la llave reemplaza la anterior y borra el resultado de la prueba', async () => {
      await api().put('/api/admin/ai/platform/keys/groq/PRIMARY').set(como(equipo)).send({ key: LLAVE }).expect(200);
      vi.spyOn(gateway, 'probe').mockResolvedValue({ ok: true, ms: 120 });
      await api().post('/api/admin/ai/platform/keys/groq/PRIMARY/test').set(como(equipo)).expect(200);
      await api().put('/api/admin/ai/platform/keys/groq/PRIMARY').set(como(equipo)).send({ key: 'gsk_otra_llave_nueva_ZZZZ' }).expect(200);
      const fila = await prisma.platformAiKey.findUniqueOrThrow({ where: { provider_slot: { provider: 'groq', slot: 'PRIMARY' } } });
      expect(fila.last4).toBe('ZZZZ');
      expect(fila.lastTestOk).toBeNull();
      expect(platformKeyStore.first('groq')).toBe('gsk_otra_llave_nueva_ZZZZ');
    });

    it('probar usa la llave guardada, anota el resultado y quién la probó, y no devuelve la llave aunque el error la traiga', async () => {
      await api().put('/api/admin/ai/platform/keys/groq/BACKUP').set(como(equipo)).send({ key: LLAVE }).expect(200);
      const probe = vi.spyOn(gateway, 'probe').mockResolvedValue({ ok: false, ms: 80, error: `rechazó ${LLAVE}` });
      const res = await api().post('/api/admin/ai/platform/keys/groq/BACKUP/test').set(como(equipo)).expect(200);
      expect(probe.mock.calls[0][2]).toBe(LLAVE);
      expect(res.body.ok).toBe(false);
      expect(JSON.stringify(res.body)).not.toContain(LLAVE);
      const fila = await prisma.platformAiKey.findUniqueOrThrow({ where: { provider_slot: { provider: 'groq', slot: 'BACKUP' } } });
      expect(fila.lastTestOk).toBe(false);
      const hist = await prisma.platformAiKeyChange.findMany({ where: { action: 'TEST' } });
      expect(hist).toHaveLength(1);
      expect(JSON.stringify(hist)).not.toContain(LLAVE);
    });

    it('probar una llave que no está puesta da 404', async () => {
      await api().post('/api/admin/ai/platform/keys/groq/PRIMARY/test').set(como(equipo)).expect(404);
    });

    it('quitar la llave la borra y deja el cambio anotado', async () => {
      await api().put('/api/admin/ai/platform/keys/gemini/PRIMARY').set(como(equipo)).send({ key: LLAVE }).expect(200);
      await api().delete('/api/admin/ai/platform/keys/gemini/PRIMARY').set(como(equipo)).expect(200);
      expect(await prisma.platformAiKey.count()).toBe(0);
      expect(platformKeyStore.first('gemini')).toBeUndefined();
      expect(await prisma.platformAiKeyChange.count({ where: { action: 'REMOVE' } })).toBe(1);
    });

    it('rechaza proveedor desconocido, la IA de prueba, puesto raro y llaves cortas o con espacios', async () => {
      await api().put('/api/admin/ai/platform/keys/mock/PRIMARY').set(como(equipo)).send({ key: LLAVE }).expect(404);
      await api().put('/api/admin/ai/platform/keys/groq/OTRO').set(como(equipo)).send({ key: LLAVE }).expect(400);
      await api().put('/api/admin/ai/platform/keys/groq/PRIMARY').set(como(equipo)).send({ key: 'corta' }).expect(400);
      await api().put('/api/admin/ai/platform/keys/groq/PRIMARY').set(como(equipo)).send({ key: 'tiene espacios dentro' }).expect(400);
      expect(await prisma.platformAiKey.count()).toBe(0);
    });
  });

  describe('topes y cuentas', () => {
    afterEach(async () => {
      await prisma.planAiCap.deleteMany({ where: { plan: 'PlanPruebaD6' } });
    });

    it('lista los planes con su tope y permite cambiarlo', async () => {
      await api().put('/api/admin/ai/platform/plan-caps/PlanPruebaD6').set(como(equipo)).send({ dailyCap: 25 }).expect(200);
      const res = await api().get('/api/admin/ai/platform/plan-caps').set(como(equipo)).expect(200);
      expect(res.body.plans.find((p: { plan: string }) => p.plan === 'PlanPruebaD6').dailyCap).toBe(25);
      await api().put('/api/admin/ai/platform/plan-caps/PlanPruebaD6').set(como(equipo)).send({ dailyCap: -1 }).expect(400);
    });

    it('lista las cuentas con su vía (arranque o propia) y su consumo del día', async () => {
      await prisma.aiUsage.create({ data: { accountId: dueno.accountId, task: 'REPLY', provider: 'groq', model: 'm', usesPlatformKey: true, success: true } });
      const res = await api().get('/api/admin/ai/platform/accounts').set(como(equipo)).expect(200);
      const fila = res.body.find((a: { id: string }) => a.id === dueno.accountId);
      expect(fila).toMatchObject({ via: 'ARRANQUE', callsToday: 1 });
      expect(fila.dailyCap).toBeGreaterThan(0);
      await prisma.aiUsage.deleteMany({ where: { accountId: dueno.accountId } });

      await prisma.aiProviderStep.create({ data: { accountId: otraEmpresa.accountId, provider: 'groq', model: 'm', apiKey: 'cifrada', position: 0, enabled: true, role: 'ATENCION' } });
      const otra = await api().get('/api/admin/ai/platform/accounts').set(como(equipo)).expect(200);
      expect(otra.body.find((a: { id: string }) => a.id === otraEmpresa.accountId).via).toBe('PROPIA');
      await prisma.aiProviderStep.deleteMany({ where: { accountId: otraEmpresa.accountId } });
    });
  });
});
