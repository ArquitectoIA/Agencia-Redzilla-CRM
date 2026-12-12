/**
 * Contrato de datos de la cadena de proveedores de IA (plan ia-proveedores-en-cadena, T001), contra la base de pruebas.
 * Requiere Postgres de docker-compose con las migraciones aplicadas y datos de demostración (`pnpm db:seed`).
 */
import 'dotenv/config';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

/** Las sentencias que copian principal y respaldo a pasos: viven en la migración entre dos marcas. */
function sentenciasDeCopia(): string[] {
  const dir = join(import.meta.dirname, '..', 'prisma', 'migrations');
  const carpeta = readdirSync(dir).find((d) => d.endsWith('_ia_proveedores_cadena'));
  if (!carpeta) throw new Error('No existe la migración ia_proveedores_cadena');
  const sql = readFileSync(join(dir, carpeta, 'migration.sql'), 'utf8');
  const trozo = sql.split('-- COPIA_INICIO')[1]?.split('-- COPIA_FIN')[0];
  if (!trozo) throw new Error('Faltan las marcas COPIA_INICIO / COPIA_FIN en la migración');
  return trozo
    .split(';')
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);
}

describe('Esquema de la cadena de proveedores de IA (T001)', () => {
  const prisma = new PrismaService();
  let accountId = '';
  let cfgAntes: Record<string, unknown> | null = null;

  beforeAll(async () => {
    await prisma.$connect();
    accountId = (await prisma.account.findFirstOrThrow({ orderBy: { createdAt: 'asc' }, select: { id: true } })).id;
    cfgAntes = await prisma.aiAgentConfig.findUnique({ where: { accountId } });
  });

  afterEach(async () => {
    await prisma.aiProviderStep.deleteMany({});
    if (cfgAntes) {
      const { accountId: _id, ...resto } = cfgAntes as { accountId: string };
      await prisma.aiAgentConfig.update({ where: { accountId }, data: resto as never });
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const paso = (position: number, extra: Record<string, unknown> = {}) =>
    prisma.aiProviderStep.create({ data: { accountId, position, provider: 'groq', model: 'llama-3.3-70b-versatile', ...extra } });

  it('guarda un paso de la cadena con su posición, proveedor y modelo, activo y sin llave propia', async () => {
    const s = await paso(0);
    expect(s).toMatchObject({ position: 0, provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: null, enabled: true });
  });

  it('no permite dos pasos en la misma posición de la misma cuenta', async () => {
    await paso(0);
    await expect(paso(0)).rejects.toMatchObject({ code: 'P2002' });
  });

  it('el registro de consumo anota si se usó la llave de la plataforma (por defecto, no)', async () => {
    const u = await prisma.aiUsage.create({ data: { accountId, task: 'SUGGEST', provider: 'groq', model: 'm' } });
    expect(u.usesPlatformKey).toBe(false);
    await prisma.aiUsage.delete({ where: { id: u.id } });
  });

  it('la migración convierte principal y respaldo en los dos primeros pasos, con las mismas llaves cifradas', async () => {
    await prisma.aiAgentConfig.update({
      where: { accountId },
      data: { primaryProvider: 'gemini', primaryModel: 'gemini-2.0-flash', primaryApiKey: 'cifrada-principal', fallbackProvider: 'openrouter', fallbackModel: 'x/y:free', fallbackApiKey: 'cifrada-respaldo' },
    });
    for (const sql of sentenciasDeCopia()) await prisma.$executeRawUnsafe(sql);
    const pasos = await prisma.aiProviderStep.findMany({ where: { accountId }, orderBy: { position: 'asc' } });
    expect(pasos.map((p) => [p.position, p.provider, p.model, p.apiKey])).toEqual([
      [0, 'gemini', 'gemini-2.0-flash', 'cifrada-principal'],
      [1, 'openrouter', 'x/y:free', 'cifrada-respaldo'],
    ]);
  });

  it('una cuenta con principal y respaldo de prueba (mock) no recibe pasos: usará la cadena por defecto', async () => {
    await prisma.aiAgentConfig.update({
      where: { accountId },
      data: { primaryProvider: 'mock', primaryModel: 'mock-small', primaryApiKey: null, fallbackProvider: 'mock', fallbackModel: 'mock-backup', fallbackApiKey: null },
    });
    for (const sql of sentenciasDeCopia()) await prisma.$executeRawUnsafe(sql);
    expect(await prisma.aiProviderStep.count({ where: { accountId } })).toBe(0);
  });

  it('con un solo proveedor real y respaldo de prueba, queda un único paso', async () => {
    await prisma.aiAgentConfig.update({
      where: { accountId },
      data: { primaryProvider: 'anthropic', primaryModel: 'claude-sonnet-5-5', primaryApiKey: 'cifrada-a', fallbackProvider: 'mock', fallbackModel: 'mock-backup', fallbackApiKey: null },
    });
    for (const sql of sentenciasDeCopia()) await prisma.$executeRawUnsafe(sql);
    const pasos = await prisma.aiProviderStep.findMany({ where: { accountId } });
    expect(pasos.map((p) => [p.position, p.provider])).toEqual([[0, 'anthropic']]);
  });

  it('con principal de prueba (mock) y respaldo real, el respaldo pasa a ser el primer paso', async () => {
    await prisma.aiAgentConfig.update({
      where: { accountId },
      data: { primaryProvider: 'mock', primaryModel: 'mock-small', primaryApiKey: null, fallbackProvider: 'groq', fallbackModel: 'llama-3.3-70b-versatile', fallbackApiKey: 'cifrada-r' },
    });
    for (const sql of sentenciasDeCopia()) await prisma.$executeRawUnsafe(sql);
    const pasos = await prisma.aiProviderStep.findMany({ where: { accountId } });
    expect(pasos.map((p) => [p.position, p.provider, p.apiKey])).toEqual([[0, 'groq', 'cifrada-r']]);
  });
});