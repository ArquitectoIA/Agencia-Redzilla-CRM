/**
 * Cadena de proveedores de IA de la cuenta, de punta a punta por HTTP contra la base de demostración (plan
 * ia-proveedores-en-cadena, T003): solo dueño y administrador, las llaves nunca salen completas, y una cuenta no toca a otra.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { CryptoService } from '../src/infrastructure/crypto/crypto.service.js';

describe('Cadena de proveedores de IA (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let crypto: CryptoService;
  let propietario = { token: '', accountId: '' };
  let gerente = { token: '', accountId: '' };
  let asesor = { token: '', accountId: '' };
  let observador = { token: '', accountId: '' };
  let otraEmpresa = { token: '', accountId: '' };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  };
  const como = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const ver = (u: { token: string; accountId: string }) => request(app.getHttpServer()).get('/api/ai/providers').set(como(u));
  const guardar = (u: { token: string; accountId: string }, chain: unknown) => request(app.getHttpServer()).put('/api/ai/providers').set(como(u)).send({ chain });
  const pasos = (accountId: string) => prisma.aiProviderStep.findMany({ where: { accountId }, orderBy: { position: 'asc' } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    crypto = moduleRef.get(CryptoService);
    propietario = await login('daniel@redzilla.co');
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor2@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
  });

  afterEach(async () => {
    await prisma.aiProviderStep.deleteMany({ where: { accountId: { in: [propietario.accountId, otraEmpresa.accountId] } } });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('quién puede', () => {
    it('gerente, asesor y observador no ven ni cambian la cadena (403)', async () => {
      for (const u of [gerente, asesor, observador]) {
        await ver(u).expect(403);
        await guardar(u, [{ provider: 'groq', model: 'llama-3.3-70b-versatile' }]).expect(403);
        await request(app.getHttpServer()).post('/api/ai/providers/test').set(como(u)).send({ provider: 'groq', model: 'm' }).expect(403);
      }
      expect(await pasos(propietario.accountId)).toHaveLength(0);
    });

    it('la configuración general no devuelve las llaves ni los proveedores viejos (la ven también los gerentes)', async () => {
      await prisma.aiAgentConfig.update({ where: { accountId: propietario.accountId }, data: { primaryApiKey: 'cifrada-vieja' } });
      const res = await request(app.getHttpServer()).get('/api/ai/config').set(como(gerente)).expect(200);
      for (const campo of ['primaryApiKey', 'fallbackApiKey', 'primaryProvider', 'fallbackProvider', 'primaryModel', 'fallbackModel']) expect(res.body).not.toHaveProperty(campo);
      expect(JSON.stringify(res.body)).not.toContain('cifrada-vieja');
      await prisma.aiAgentConfig.update({ where: { accountId: propietario.accountId }, data: { primaryApiKey: null } });
    });

    it('el dueño ve la cadena por defecto, el catálogo y si la IA es de prueba', async () => {
      const res = await ver(propietario).expect(200);
      expect(res.body).toMatchObject({ isDefault: true, usingTestAi: true });
      expect(Array.isArray(res.body.chain)).toBe(true);
      const grupos = res.body.catalog.map((c: { provider: string }) => c.provider);
      expect(grupos).toEqual(expect.arrayContaining(['groq', 'gemini', 'openrouter', 'openai', 'anthropic']));
      expect(grupos).not.toContain('mock');
      const gemini = res.body.catalog.find((c: { provider: string }) => c.provider === 'gemini');
      expect(gemini).toMatchObject({ free: true, mayUseData: true });
    });
  });

  describe('guardar la cadena', () => {
    it('guarda los pasos en orden, cifra la llave y nunca devuelve la llave completa', async () => {
      const res = await guardar(propietario, [
        { provider: 'groq', model: 'llama-3.3-70b-versatile' },
        { provider: 'gemini', model: 'gemini-2.0-flash', apiKey: 'AIza-secreta-1234567890' },
        { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
      ]).expect(200);
      expect(JSON.stringify(res.body)).not.toContain('secreta');
      expect(res.body.isDefault).toBe(false);
      expect(res.body.chain.map((c: { provider: string; position: number }) => [c.position, c.provider])).toEqual([[0, 'groq'], [1, 'gemini'], [2, 'openrouter']]);
      expect(res.body.chain[1]).toMatchObject({ hasOwnKey: true });
      expect(res.body.chain[1].keyMask).toMatch(/\*|•|…/);
      expect(res.body.chain[0]).toMatchObject({ hasOwnKey: false, keyMask: null });
      const filas = await pasos(propietario.accountId);
      expect(filas[1].apiKey).not.toBe('AIza-secreta-1234567890');
      expect(crypto.decrypt(filas[1].apiKey as string)).toBe('AIza-secreta-1234567890');
      const otra = await ver(propietario).expect(200);
      expect(JSON.stringify(otra.body)).not.toContain('secreta');
    });

    it('al reordenar o editar, un paso con su id conserva la llave si no se envía una nueva; null la borra', async () => {
      const a = await guardar(propietario, [
        { provider: 'groq', model: 'm1', apiKey: 'llave-uno-aaaaaaaa' },
        { provider: 'gemini', model: 'm2', apiKey: 'llave-dos-bbbbbbbb' },
      ]).expect(200);
      const [uno, dos] = a.body.chain as { id: string }[];
      const b = await guardar(propietario, [{ id: dos.id, provider: 'gemini', model: 'm2' }, { id: uno.id, provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: null }]).expect(200);
      expect(b.body.chain.map((c: { provider: string; hasOwnKey: boolean }) => [c.provider, c.hasOwnKey])).toEqual([['gemini', true], ['groq', false]]);
      const filas = await pasos(propietario.accountId);
      expect(crypto.decrypt(filas[0].apiKey as string)).toBe('llave-dos-bbbbbbbb');
      expect(filas[1].apiKey).toBeNull();
    });

    it('un id de otra cuenta no sirve para llevarse su llave', async () => {
      const ajeno = await prisma.aiProviderStep.create({ data: { accountId: otraEmpresa.accountId, position: 0, provider: 'groq', model: 'm', apiKey: crypto.encrypt('llave-ajena-zzzzzzzz') } });
      const res = await guardar(propietario, [{ id: ajeno.id, provider: 'groq', model: 'llama-3.3-70b-versatile' }]).expect(200);
      expect(res.body.chain[0].hasOwnKey).toBe(false);
      const mia = await pasos(propietario.accountId);
      expect(mia[0].apiKey).toBeNull();
      expect(crypto.decrypt((await pasos(otraEmpresa.accountId))[0].apiKey as string)).toBe('llave-ajena-zzzzzzzz');
    });

    it('pide entre 1 y 3 pasos y solo proveedores del catálogo (400)', async () => {
      await guardar(propietario, []).expect(400);
      const cuatro = Array.from({ length: 4 }, () => ({ provider: 'groq', model: 'm' }));
      await guardar(propietario, cuatro).expect(400);
      await guardar(propietario, [{ provider: 'mock', model: 'mock-small' }]).expect(400);
      await guardar(propietario, [{ provider: 'inventado', model: 'm' }]).expect(400);
      await guardar(propietario, [{ provider: 'groq', model: '' }]).expect(400);
      expect(await pasos(propietario.accountId)).toHaveLength(0);
    });

    it('sin llave propia solo se aceptan modelos gratuitos de proveedores gratuitos (400)', async () => {
      await guardar(propietario, [{ provider: 'anthropic', model: 'claude-opus-5-5' }]).expect(400);
      await guardar(propietario, [{ provider: 'openai', model: 'gpt-x' }]).expect(400);
      await guardar(propietario, [{ provider: 'groq', model: 'un-modelo-que-no-esta' }]).expect(400);
      await guardar(propietario, [{ provider: 'openrouter', model: 'anthropic/claude-opus' }]).expect(400);
      // Con llave propia sí: ya es su gasto.
      await guardar(propietario, [{ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'llave-propia-bbbbbbbb' }]).expect(200);
    });

    it('una llave guardada no viaja a otro proveedor si se cambia el proveedor del paso', async () => {
      const a = await guardar(propietario, [{ provider: 'openai', model: 'gpt-x', apiKey: 'llave-openai-cccccccc' }]).expect(200);
      const id = a.body.chain[0].id as string;
      await guardar(propietario, [{ id, provider: 'groq', model: 'llama-3.3-70b-versatile' }]).expect(200);
      expect((await pasos(propietario.accountId))[0].apiKey).toBeNull();
    });

    it('guardar de nuevo reemplaza la cadena entera (no se acumulan pasos)', async () => {
      await guardar(propietario, [{ provider: 'groq', model: 'llama-3.3-70b-versatile' }, { provider: 'gemini', model: 'gemini-2.0-flash' }, { provider: 'openrouter', model: 'x/y:free' }]).expect(200);
      await guardar(propietario, [{ provider: 'anthropic', model: 'claude-sonnet-5-5', apiKey: 'llave-anthropic-aaaa' }]).expect(200);
      expect((await pasos(propietario.accountId)).map((p) => p.provider)).toEqual(['anthropic']);
    });
  });

  describe('cuentas separadas', () => {
    it('lo que guarda una cuenta no cambia la cadena de otra', async () => {
      await guardar(propietario, [{ provider: 'groq', model: 'm', apiKey: 'llave-propia-aaaaaaaa' }]).expect(200);
      const suya = await ver(otraEmpresa).expect(200);
      expect(suya.body.isDefault).toBe(true);
      expect(JSON.stringify(suya.body)).not.toContain('propia');
      expect(await pasos(otraEmpresa.accountId)).toHaveLength(0);
    });
  });

  describe('probar un proveedor', () => {
    it('rechaza un proveedor que no está en el catálogo (400)', async () => {
      await request(app.getHttpServer()).post('/api/ai/providers/test').set(como(propietario)).send({ provider: 'inventado', model: 'm' }).expect(400);
    });

    // Va al final: gasta el cupo por minuto de esta IP en la ruta de probar.
    it('probar tiene tope bajo por minuto (en 8 llamadas seguidas aparece un 429)', async () => {
      const codigos: number[] = [];
      for (let i = 0; i < 8; i++) {
        const r = await request(app.getHttpServer()).post('/api/ai/providers/test').set(como(propietario)).send({ provider: 'inventado', model: 'x' });
        codigos.push(r.status);
      }
      expect(codigos).toContain(429);
    });
  });
});
