/**
 * Cadena de proveedores por rol (atención al cliente / trabajo interno), de punta a punta por HTTP y con la base
 * (plan agente-ia-roles-y-orden, T001 y T003): cada rol tiene su cadena, el interno sin cadena usa la de atención,
 * solo dueño y administrador, y una cuenta no toca a otra.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Cadena de proveedores por rol (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let propietario = { token: '', accountId: '' };
  let gerente = { token: '', accountId: '' };
  let otraEmpresa = { token: '', accountId: '' };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0].id as string };
  };
  const como = (u: { token: string; accountId: string }) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const ver = (u: { token: string; accountId: string }, role?: string) => request(app.getHttpServer()).get(`/api/ai/providers${role ? `?role=${role}` : ''}`).set(como(u));
  const guardar = (u: { token: string; accountId: string }, role: string | undefined, chain: unknown) =>
    request(app.getHttpServer()).put(`/api/ai/providers${role ? `?role=${role}` : ''}`).set(como(u)).send({ chain });
  const pasos = (accountId: string, role: 'ATENCION' | 'INTERNO') => prisma.aiProviderStep.findMany({ where: { accountId, role }, orderBy: { position: 'asc' } });

  const groq = { provider: 'groq', model: 'llama-3.3-70b-versatile' };
  const gemini = { provider: 'gemini', model: 'gemini-2.0-flash' };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    propietario = await login('daniel@redzilla.co');
    gerente = await login('gerente@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
  });

  afterEach(async () => {
    await prisma.aiProviderStep.deleteMany({ where: { accountId: { in: [propietario.accountId, otraEmpresa.accountId] } } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('sin rol en la ruta se entiende atención al cliente (compatibilidad)', async () => {
    await guardar(propietario, undefined, [groq]).expect(200);
    expect((await pasos(propietario.accountId, 'ATENCION')).map((p) => p.provider)).toEqual(['groq']);
    expect(await pasos(propietario.accountId, 'INTERNO')).toHaveLength(0);
  });

  it('un rol inexistente da 400 en ver y en guardar', async () => {
    await ver(propietario, 'ROBOT').expect(400);
    await guardar(propietario, 'ROBOT', [groq]).expect(400);
  });

  it('gerente no ve ni cambia la cadena de ningún rol (403)', async () => {
    for (const role of ['ATENCION', 'INTERNO']) {
      await ver(gerente, role).expect(403);
      await guardar(gerente, role, [groq]).expect(403);
    }
  });

  it('guardar un rol no toca la cadena del otro', async () => {
    await guardar(propietario, 'ATENCION', [groq, gemini]).expect(200);
    await guardar(propietario, 'INTERNO', [gemini]).expect(200);
    expect((await pasos(propietario.accountId, 'ATENCION')).map((p) => p.provider)).toEqual(['groq', 'gemini']);
    expect((await pasos(propietario.accountId, 'INTERNO')).map((p) => p.provider)).toEqual(['gemini']);
    await guardar(propietario, 'ATENCION', [groq]).expect(200);
    expect((await pasos(propietario.accountId, 'INTERNO')).map((p) => p.provider)).toEqual(['gemini']);
  });

  it('el mismo lugar puede existir en los dos roles (la unicidad incluye el rol)', async () => {
    await prisma.aiProviderStep.create({ data: { accountId: propietario.accountId, role: 'ATENCION', position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile' } });
    await expect(prisma.aiProviderStep.create({ data: { accountId: propietario.accountId, role: 'INTERNO', position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile' } })).resolves.toBeDefined();
    await expect(prisma.aiProviderStep.create({ data: { accountId: propietario.accountId, role: 'INTERNO', position: 0, provider: 'gemini', model: 'gemini-2.0-flash' } })).rejects.toThrow();
  });

  it('la migración deja los pasos que ya existían como atención al cliente (el SQL fija el valor por defecto y no toca posiciones ni llaves)', () => {
    const sql = readFileSync(join(__dirname, '../prisma/migrations/20261219090000_ia_roles_en_proveedores/migration.sql'), 'utf8');
    expect(sql).toContain(`ADD COLUMN "role" "AiProviderRole" NOT NULL DEFAULT 'ATENCION'`);
    expect(sql).not.toMatch(/UPDATE|DELETE|TRUNCATE/i);
  });

  it('un paso sin rol indicado queda como atención al cliente (lo que hacen las filas anteriores a la migración)', async () => {
    const fila = await prisma.aiProviderStep.create({ data: { accountId: propietario.accountId, position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile' } });
    expect(fila.role).toBe('ATENCION');
  });

  it('el trabajo interno sin pasos propios dice que usa la cadena de atención al cliente; con pasos propios, no', async () => {
    await guardar(propietario, 'ATENCION', [groq]).expect(200);
    const sinPropia = await ver(propietario, 'INTERNO').expect(200);
    expect(sinPropia.body).toMatchObject({ role: 'INTERNO', usesAttentionChain: true, chain: [] });
    await guardar(propietario, 'INTERNO', [gemini]).expect(200);
    const conPropia = await ver(propietario, 'INTERNO').expect(200);
    expect(conPropia.body).toMatchObject({ role: 'INTERNO', usesAttentionChain: false });
    expect(conPropia.body.chain.map((c: { provider: string }) => c.provider)).toEqual(['gemini']);
  });

  it('guardar el trabajo interno vacío vuelve a usar la de atención; la atención vacía da 400', async () => {
    await guardar(propietario, 'INTERNO', [gemini]).expect(200);
    await guardar(propietario, 'INTERNO', []).expect(200);
    expect(await pasos(propietario.accountId, 'INTERNO')).toHaveLength(0);
    await guardar(propietario, 'ATENCION', []).expect(400);
  });

  it('una cuenta no ve ni toca la cadena de otra, en ningún rol', async () => {
    await guardar(otraEmpresa, 'INTERNO', [gemini]).expect(200);
    const mia = await ver(propietario, 'INTERNO').expect(200);
    expect(mia.body.usesAttentionChain).toBe(true);
    await guardar(propietario, 'INTERNO', [groq]).expect(200);
    expect((await pasos(otraEmpresa.accountId, 'INTERNO')).map((p) => p.provider)).toEqual(['gemini']);
  });
});
