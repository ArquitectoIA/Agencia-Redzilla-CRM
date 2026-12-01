/**
 * Las listas de la API (bandeja, contactos, tablero de oportunidades) solo muestran los identificadores
 * vigentes de una persona; el detalle conserva el historial (A6, A7). Contra la base de demostración.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

describe('Listas con identificadores vigentes (A6, A7)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let token = '';
  let accountId = '';
  let personId = '';
  let personName = '';
  let retiredNumber = '';
  let retiredId = '';

  const get = (path: string) =>
    request(app.getHttpServer()).get(path).set('authorization', `Bearer ${token}`).set('x-account-id', accountId).expect(200);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);

    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'gerente@redzilla.co', password: 'Redzy2026!' }).expect(200);
    token = res.body.accessToken as string;
    accountId = res.body.user.accounts[0].id as string;

    // Una persona con conversación y oportunidad, y un teléfono retirado MÁS NUEVO que los vigentes
    // (el peor caso para el orden por fecha de creación).
    const opportunity = await prisma.opportunity.findFirstOrThrow({
      where: { accountId, conversationId: { not: null }, person: { name: { not: null }, mergedIntoId: null } },
      include: { person: true },
    });
    personId = opportunity.personId;
    personName = opportunity.person.name as string;
    retiredNumber = `5739${String(Date.now()).slice(-8)}`;
    const retired = await prisma.personIdentifier.create({
      data: { accountId, personId, type: 'PHONE', value: retiredNumber, retiredAt: new Date(), createdAt: new Date(Date.now() + 60_000) },
    });
    retiredId = retired.id;
  });

  afterAll(async () => {
    await prisma.personIdentifier.deleteMany({ where: { id: retiredId } });
    await app.close();
  });

  it('la bandeja no muestra el teléfono retirado', async () => {
    const res = await get(`/api/conversations?personId=${personId}`);
    const body = JSON.stringify(res.body);
    expect(body).toContain(personId); // la persona sí está en la respuesta
    expect(body).not.toContain(retiredNumber);
  });

  it('la lista de contactos no muestra el teléfono retirado, pero la busca', async () => {
    const res = await get(`/api/contacts?search=${encodeURIComponent(personName)}`);
    const body = JSON.stringify(res.body);
    expect(body).toContain(personId);
    expect(body).not.toContain(retiredNumber);

    // Buscar por el número retirado sigue encontrando a la persona (sirve para reconocerla).
    const bySearch = await get(`/api/contacts?search=${retiredNumber}`);
    expect(JSON.stringify(bySearch.body)).toContain(personId);
  });

  it('el tablero de oportunidades no muestra el teléfono retirado', async () => {
    const res = await get(`/api/pipeline/board?search=${encodeURIComponent(personName)}`);
    const body = JSON.stringify(res.body);
    expect(body).toContain(personId);
    expect(body).not.toContain(retiredNumber);
  });

  it('el detalle de la persona conserva el historial, incluido el número retirado', async () => {
    const res = await get(`/api/contacts/${personId}`);
    expect(JSON.stringify(res.body)).toContain(retiredNumber);
  });
});
