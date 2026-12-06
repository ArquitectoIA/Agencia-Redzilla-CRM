/**
 * Lugares guardados contra la base de demo (pnpm db:seed): permisos por rol, aislamiento entre cuentas, nombre repetido y el
 * tope de 30. Ejercita la restricción única y los permisos reales, que las pruebas unitarias solo simulan. No prueba el candado
 * (lo fija la prueba de orden de llamadas del servicio) ni la cascada al borrar una cuenta.
 * Necesita la cuenta del gerente con 28 lugares o menos, y borra al terminar solo lo que crea (nombres «e2e-lugar-…»).
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

const PASSWORD = 'Redzy2026!';
const PREFIJO = 'e2e-lugar-';
type Sesion = { token: string; accountId: string };

describe('Lugares guardados (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let gerente: Sesion;
  let asesor: Sesion;
  let otraEmpresa: Sesion;

  const as = (u: Sesion) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const http = () => request(app.getHttpServer());
  async function login(email: string): Promise<Sesion> {
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    return { token: res.body.accessToken as string, accountId: res.body.user.accounts[0]?.id as string };
  }
  const crear = (u: Sesion, name: string, extra: Record<string, unknown> = {}) => http().post('/api/saved-places').set(as(u)).send({ name: `${PREFIJO}${name}`, latitude: 4.6533, longitude: -74.0836, ...extra });
  const limpiar = () => prisma.savedPlace.deleteMany({ where: { name: { startsWith: PREFIJO } } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor1@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
    await limpiar();
  }, 60_000);

  afterAll(async () => {
    if (prisma) await limpiar();
    await app?.close();
  });

  it('el gerente guarda un lugar y todo el equipo de la cuenta lo ve, sin datos internos', async () => {
    const res = await crear(gerente, 'oficina', { address: ' Calle 1 ' }).expect(201);
    expect(res.body).toMatchObject({ name: `${PREFIJO}oficina`, latitude: 4.6533, longitude: -74.0836, address: 'Calle 1' });
    const vistoPorAsesor = (await http().get('/api/saved-places').set(as(asesor)).expect(200)).body as Record<string, unknown>[];
    const lugar = vistoPorAsesor.find((l) => l.name === `${PREFIJO}oficina`);
    expect(lugar).toBeDefined();
    expect(Object.keys(lugar!).sort()).toEqual(['address', 'id', 'latitude', 'longitude', 'name']);
  });

  it('un nombre repetido en la cuenta da 409 (la restricción única real)', async () => {
    await crear(gerente, 'oficina').expect(409);
  });

  it('coordenadas fuera del mapa o nombre vacío dan 400', async () => {
    await crear(gerente, 'fuera', { latitude: 95 }).expect(400);
    await crear(gerente, 'fuera', { longitude: -181 }).expect(400);
    await http().post('/api/saved-places').set(as(gerente)).send({ name: '   ', latitude: 1, longitude: 1 }).expect(400);
  });

  it('un asesor ve la lista pero no puede guardar ni borrar (403)', async () => {
    await crear(asesor, 'del-asesor').expect(403);
    const id = (await prisma.savedPlace.findFirstOrThrow({ where: { name: `${PREFIJO}oficina` } })).id;
    await http().delete(`/api/saved-places/${id}`).set(as(asesor)).expect(403);
    expect(await prisma.savedPlace.count({ where: { id } })).toBe(1);
  });

  it('otra empresa no ve los lugares de esta ni puede borrarlos (404)', async () => {
    const lista = (await http().get('/api/saved-places').set(as(otraEmpresa)).expect(200)).body as { name: string }[];
    expect(lista.some((l) => l.name.startsWith(PREFIJO))).toBe(false);
    const id = (await prisma.savedPlace.findFirstOrThrow({ where: { name: `${PREFIJO}oficina` } })).id;
    await http().delete(`/api/saved-places/${id}`).set(as(otraEmpresa)).expect(404);
    expect(await prisma.savedPlace.count({ where: { id } })).toBe(1);
  });

  it('el mismo nombre puede existir en otra empresa', async () => {
    await crear(otraEmpresa, 'oficina').expect(201);
  });

  it('el tope es de 30 por cuenta, también con varias altas a la vez (no prueba por sí sola el candado: ver la prueba de orden del servicio)', { timeout: 60_000 }, async () => {
    const existentes = await prisma.savedPlace.count({ where: { accountId: gerente.accountId } });
    expect(existentes, 'La cuenta del gerente ya tiene demasiados lugares para armar esta prueba (máximo 28)').toBeLessThanOrEqual(28);
    const hastaLaCuenta = 28 - existentes;
    for (let i = 0; i < hastaLaCuenta; i++) await crear(gerente, `tope-${i}`).expect(201);
    // Quedan 2 cupos y llegan 6 altas a la vez: solo 2 pasan, el resto recibe 400. Aviso: sin el candado esta prueba también pasa
    // en este entorno (se comprobó quitándolo), así que el candado lo fija la prueba de orden de saved-places.service.spec.ts.
    const respuestas = await Promise.all(Array.from({ length: 6 }, (_, i) => crear(gerente, `carrera-${i}`)));
    expect(respuestas.filter((r) => r.status === 201)).toHaveLength(2);
    expect(respuestas.filter((r) => r.status === 400)).toHaveLength(4);
    expect(await prisma.savedPlace.count({ where: { accountId: gerente.accountId } })).toBe(30);
  });

  it('el gerente borra un lugar (204) y desaparece de la lista', async () => {
    const id = (await prisma.savedPlace.findFirstOrThrow({ where: { accountId: gerente.accountId, name: `${PREFIJO}oficina` } })).id;
    await http().delete(`/api/saved-places/${id}`).set(as(gerente)).expect(204);
    const lista = (await http().get('/api/saved-places').set(as(gerente)).expect(200)).body as { id: string }[];
    expect(lista.some((l) => l.id === id)).toBe(false);
    await http().delete(`/api/saved-places/${id}`).set(as(gerente)).expect(404);
  });
});
