/**
 * G2 · Auditoría de la cuenta, por HTTP contra la base de pruebas: la ven el dueño y los administradores, cada cuenta ve solo
 * la suya, se filtra por persona, fecha, tipo y quién (IA, Redzy, automático), se pide por páginas y el `diff` nunca sale.
 */
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type Sesion = { token: string; accountId: string; userId: string };
const marca = `g2-${Date.now()}`;

describe('Auditoría de la cuenta (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let duena: Sesion;
  let gerente: Sesion;
  let asesor: Sesion;
  let observador: Sesion;
  let otraEmpresa: Sesion;
  const filas: string[] = [];

  const login = async (email: string): Promise<Sesion> => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Redzy2026!' }).expect(200);
    return { token: res.body.accessToken, accountId: res.body.user.accounts[0].id, userId: res.body.user.id };
  };
  const como = (u: Sesion) => ({ authorization: `Bearer ${u.token}`, 'x-account-id': u.accountId });
  const auditoria = (u: Sesion, query: Record<string, string | number> = {}) => request(app.getHttpServer()).get('/api/audit').query(query).set(como(u));
  const anotar = async (data: { accountId: string | null; actorId?: string | null; actorKind?: string; action: string; entity?: string; entityId?: string; diff?: object; sourceId?: string; sourceName?: string; createdAt?: Date }) => {
    const f = await prisma.auditLog.create({ data: { entity: 'Person', entityId: marca, ...data } });
    filas.push(f.id);
    return f;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    duena = await login('daniel@redzilla.co');
    gerente = await login('gerente@redzilla.co');
    asesor = await login('asesor1@redzilla.co');
    observador = await login('observador@redzilla.co');
    otraEmpresa = await login('dueno@sonrisa.co');
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { id: { in: filas } } });
    await app.close();
  });

  it('sin sesión 401; asesor, gerente y observador no entran (403); dueño sí', async () => {
    await request(app.getHttpServer()).get('/api/audit').expect(401);
    await auditoria(asesor).expect(403);
    await auditoria(gerente).expect(403);
    await auditoria(observador).expect(403);
    await auditoria(duena).expect(200);
  });

  it('muestra quién hizo qué: una persona, la IA, Redzy (con quién aprobó) y un flujo automático con su nombre', async () => {
    await anotar({ accountId: duena.accountId, actorId: duena.userId, action: 'person.tag.added', diff: { tag: `VIP ${marca}` } });
    await anotar({ accountId: duena.accountId, actorKind: 'AI', action: 'person.tag.added', diff: { tag: `Caliente ${marca}` } });
    await anotar({ accountId: duena.accountId, actorId: gerente.userId, actorKind: 'REDZY', action: 'redzy.action.executed', entity: 'Redzy', diff: { type: 'TAG_CONTACTS', changed: 3, title: `Etiquetar ${marca}` } });
    await anotar({ accountId: duena.accountId, actorKind: 'AUTOMATION', sourceId: 'flujo-1', sourceName: `Bienvenida ${marca}`, action: 'opportunity.moved', entity: 'Opportunity', diff: { from: 'Nuevo', to: 'Propuesta' } });
    const res = await auditoria(duena, { take: 100 }).expect(200);
    const mios = (res.body.items as { text: string; actor: { kind: string; name: string; approvedBy?: string }; source: { name: string } | null }[]).filter((i) => JSON.stringify(i).includes(marca));
    expect(mios).toHaveLength(4);
    expect(mios.find((i) => i.text.includes(`VIP ${marca}`))?.actor.kind).toBe('USER');
    expect(mios.find((i) => i.text.includes(`Caliente ${marca}`))?.actor).toMatchObject({ kind: 'AI', name: 'La IA' });
    expect(mios.find((i) => i.text.includes(`Etiquetar ${marca}`))?.actor).toMatchObject({ kind: 'REDZY', name: 'Redzy' });
    expect(mios.find((i) => i.text.includes(`Etiquetar ${marca}`))?.actor.approvedBy).toBeTruthy();
    expect(mios.find((i) => i.source)?.source?.name).toBe(`Bienvenida ${marca}`);
  });

  it('otra cuenta no entra: cada una ve solo lo suyo (regla 7)', async () => {
    await anotar({ accountId: otraEmpresa.accountId, actorId: otraEmpresa.userId, action: 'person.tag.added', diff: { tag: `Ajena ${marca}` } });
    const mia = await auditoria(duena, { take: 100 }).expect(200);
    expect(JSON.stringify(mia.body)).not.toContain(`Ajena ${marca}`);
    const suya = await auditoria(otraEmpresa, { take: 100 }).expect(200);
    expect(JSON.stringify(suya.body)).toContain(`Ajena ${marca}`);
    expect(JSON.stringify(suya.body)).not.toContain(`VIP ${marca}`);
    // Pedir con la persona de otra cuenta como filtro no abre nada.
    const cruce = await auditoria(duena, { actorId: otraEmpresa.userId, take: 100 }).expect(200);
    expect(JSON.stringify(cruce.body)).not.toContain(`Ajena ${marca}`);
    // Sesión de una cuenta con la cuenta de otra en la cabecera: no entra.
    await request(app.getHttpServer()).get('/api/audit').set({ authorization: `Bearer ${duena.token}`, 'x-account-id': otraEmpresa.accountId }).expect(403);
  });

  it('lo del equipo de la plataforma no aparece (es de G3)', async () => {
    await anotar({ accountId: duena.accountId, actorId: duena.userId, actorKind: 'PLATFORM', action: 'account.suspended', entity: 'Account', diff: { motivo: `Plataforma ${marca}` } });
    const res = await auditoria(duena, { take: 100 }).expect(200);
    expect(JSON.stringify(res.body)).not.toContain(`Plataforma ${marca}`);
  });

  it('filtra por persona, por quién (IA), por tipo de acción y por fecha', async () => {
    const porPersona = await auditoria(duena, { actorId: duena.userId, take: 100 }).expect(200);
    expect((porPersona.body.items as { actor: { id: string } }[]).every((i) => i.actor.id === duena.userId)).toBe(true);
    expect(JSON.stringify(porPersona.body)).toContain(`VIP ${marca}`);

    const porIA = await auditoria(duena, { kind: 'AI', take: 100 }).expect(200);
    expect((porIA.body.items as { actor: { kind: string } }[]).every((i) => i.actor.kind === 'AI')).toBe(true);
    expect(JSON.stringify(porIA.body)).toContain(`Caliente ${marca}`);

    const porTipo = await auditoria(duena, { type: 'embudo', take: 100 }).expect(200);
    expect(JSON.stringify(porTipo.body)).toContain('Propuesta');
    expect(JSON.stringify(porTipo.body)).not.toContain(`VIP ${marca}`);
    const etiquetas = await auditoria(duena, { type: 'etiquetas', take: 100 }).expect(200);
    expect((etiquetas.body.items as { category: string }[]).every((i) => i.category === 'etiquetas')).toBe(true);
    const contactos = await auditoria(duena, { type: 'contactos', take: 100 }).expect(200);
    expect(JSON.stringify(contactos.body)).not.toContain(`VIP ${marca}`);

    const vieja = await anotar({ accountId: duena.accountId, actorId: duena.userId, action: 'person.merged', diff: {}, createdAt: new Date('2025-03-10T15:00:00Z') });
    const enMarzo = await auditoria(duena, { from: '2025-03-10T00:00:00Z', to: '2025-03-10T23:59:59Z' }).expect(200);
    expect((enMarzo.body.items as { id: string }[]).map((i) => i.id)).toEqual([vieja.id]);
    const sinResultados = await auditoria(duena, { from: '2025-03-11T00:00:00Z', to: '2025-03-11T23:59:59Z' }).expect(200);
    expect(sinResultados.body.items).toEqual([]);
  });

  it('pide por páginas sin repetir ni saltar nada', async () => {
    const mismoInstante = new Date('2025-04-01T10:00:00Z');
    for (let i = 0; i < 5; i++) await anotar({ accountId: duena.accountId, actorId: duena.userId, action: 'person.merged', diff: {}, createdAt: mismoInstante });
    const vistos: string[] = [];
    let cursor: string | undefined;
    let paginas = 0;
    do {
      const res = await auditoria(duena, { from: '2025-04-01T00:00:00Z', to: '2025-04-01T23:59:59Z', take: 2, ...(cursor ? { cursor } : {}) }).expect(200);
      vistos.push(...(res.body.items as { id: string }[]).map((i) => i.id));
      cursor = res.body.nextCursor ?? undefined;
      paginas++;
    } while (cursor && paginas < 10);
    expect(paginas).toBe(3);
    expect(vistos).toHaveLength(5);
    expect(new Set(vistos).size).toBe(5);
  });

  it('nunca devuelve el diff en crudo ni datos personales de una ficha', async () => {
    await anotar({ accountId: duena.accountId, actorId: duena.userId, action: 'person.updated', diff: { name: `Nombre ${marca}`, city: `Ciudad ${marca}`, summary: `Secreto ${marca}` } });
    const res = await auditoria(duena, { take: 100 }).expect(200);
    const texto = JSON.stringify(res.body);
    expect(texto).not.toContain(`Nombre ${marca}`);
    expect(texto).not.toContain(`Ciudad ${marca}`);
    expect(texto).not.toContain(`Secreto ${marca}`);
    expect(texto).not.toContain('"diff"');
  });

  it('rechaza filtros mal hechos (400) y no se puede escribir ni borrar por aquí', async () => {
    await auditoria(duena, { type: 'inventado' }).expect(400);
    await auditoria(duena, { kind: 'PLATFORM' }).expect(400);
    await auditoria(duena, { take: 5000 }).expect(400);
    await request(app.getHttpServer()).delete('/api/audit').set(como(duena)).expect(404);
    await request(app.getHttpServer()).patch('/api/audit/x').set(como(duena)).expect(404);
    await request(app.getHttpServer()).post('/api/audit').set(como(duena)).send({}).expect(404);
  });

  it('la lista de tipos para el filtro', async () => {
    const res = await request(app.getHttpServer()).get('/api/audit/types').set(como(duena)).expect(200);
    expect(res.body.map((t: { id: string }) => t.id)).toEqual(expect.arrayContaining(['etiquetas', 'embudo', 'redzy']));
    await request(app.getHttpServer()).get('/api/audit/types').set(como(asesor)).expect(403);
  });
});
