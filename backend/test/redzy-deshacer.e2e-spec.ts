/**
 * D2 · Registro y deshacer de Redzy, de punta a punta por HTTP contra la base de pruebas: cada acción queda anotada con quién la
 * aprobó, y etiquetar, mover de etapa, crear un seguimiento y programar un mensaje se pueden deshacer sin pisar lo que alguien
 * cambió después. Quién deshace (quien aprobó, o dueño/administrador), el plazo de 7 días y que otra cuenta no entra (regla 7).
 * No sale ningún mensaje al cliente: aquí solo se programa.
 */
import { Test } from '@nestjs/testing';
import {
  StandardSchemaValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';

type Sesion = { token: string; accountId: string; userId: string };
const HORA = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA);

const corrida = Date.now();
const titulo = (t: string) => `${t} ${corrida}`;

describe('Redzy · registro y deshacer (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let duena: Sesion;
  let gerente: Sesion;
  let asesor: Sesion;
  let observador: Sesion;
  let otraEmpresa: Sesion;
  const creadas = {
    tags: [] as string[],
    people: [] as string[],
    opps: [] as string[],
    tasks: [] as string[],
    actions: [] as string[],
  };

  const login = async (email: string): Promise<Sesion> => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: 'Redzy2026!' })
      .expect(200);
    return {
      token: res.body.accessToken as string,
      accountId: res.body.user.accounts[0].id as string,
      userId: res.body.user.id as string,
    };
  };
  const como = (u: Sesion) => ({
    authorization: `Bearer ${u.token}`,
    'x-account-id': u.accountId,
  });
  const ejecutar = (u: Sesion, action: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/api/redzy/ejecutar')
      .set(como(u))
      .send({ action });
  const deshacer = (u: Sesion, id: string) =>
    request(app.getHttpServer())
      .post(`/api/redzy/acciones/${id}/deshacer`)
      .set(como(u));
  const lista = (u: Sesion) =>
    request(app.getHttpServer()).get('/api/redzy/acciones').set(como(u));
  const registro = (id: string) =>
    prisma.redzyAction.findUniqueOrThrow({ where: { id } });

  const nuevaEtiqueta = async (u: Sesion, name: string) => {
    const t = await prisma.tag.create({
      data: {
        accountId: u.accountId,
        name: `${name} ${Date.now()}${Math.floor(Math.random() * 1000)}`,
      },
    });
    creadas.tags.push(t.id);
    return t;
  };
  const nuevaPersona = async (u: Sesion, name: string) => {
    const p = await prisma.person.create({
      data: { accountId: u.accountId, name },
    });
    creadas.people.push(p.id);
    return p;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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
    await prisma.task.deleteMany({ where: { id: { in: creadas.tasks } } });
    await prisma.opportunity.deleteMany({
      where: { id: { in: creadas.opps } },
    });
    await prisma.personTag.deleteMany({
      where: { tagId: { in: creadas.tags } },
    });
    await prisma.tag.deleteMany({ where: { id: { in: creadas.tags } } });
    await prisma.person.deleteMany({ where: { id: { in: creadas.people } } });
    await prisma.redzyAction.deleteMany({
      where: { id: { in: creadas.actions } },
    });
    await app.close();
  });

  // ───────────── Etiquetar ─────────────
  describe('etiquetar', () => {
    let origen: { id: string };
    let destino: { id: string };
    let ya: { id: string };
    let uno: { id: string };
    let dos: { id: string };
    let actionId = '';

    it('queda anotada con fecha, qué hizo, a cuántos afectó y quién la aprobó (solo a quienes no la tenían)', async () => {
      origen = await nuevaEtiqueta(gerente, 'e2e-origen');
      destino = await nuevaEtiqueta(gerente, 'e2e-destino');
      ya = await nuevaPersona(gerente, 'e2e ya la tenía');
      uno = await nuevaPersona(gerente, 'e2e uno');
      dos = await nuevaPersona(gerente, 'e2e dos');
      for (const p of [ya, uno, dos])
        await prisma.personTag.create({
          data: {
            personId: p.id,
            tagId: origen.id,
            accountId: gerente.accountId,
          },
        });
      await prisma.personTag.create({
        data: {
          personId: ya.id,
          tagId: destino.id,
          accountId: gerente.accountId,
          addedById: duena.userId,
        },
      });

      const res = await ejecutar(gerente, {
        type: 'TAG_CONTACTS',
        tagId: destino.id,
        filter: { tagIds: [origen.id] },
      }).expect(200);
      expect(res.body).toMatchObject({
        ok: true,
        changed: 2,
        reversible: true,
      });
      actionId = res.body.actionId;
      creadas.actions.push(actionId);
      const fila = await registro(actionId);
      expect(fila).toMatchObject({
        accountId: gerente.accountId,
        type: 'TAG_CONTACTS',
        affected: 2,
        approvedById: gerente.userId,
        reversible: true,
        status: 'DONE',
      });
      expect(fila.title).toContain('Etiquet');
      const audit = await prisma.auditLog.findFirst({
        where: {
          accountId: gerente.accountId,
          action: 'redzy.action.executed',
          entityId: actionId,
        },
      });
      expect(audit).not.toBeNull();
      // G2: en la auditoría de la cuenta consta como hecho por Redzy, aprobado por quien dijo «Sí».
      expect(audit).toMatchObject({ actorKind: 'REDZY', actorId: gerente.userId });
      expect(audit?.diff).toMatchObject({ title: fila.title });
    });

    it('un asesor ni ve lo de otra persona (404) y otra empresa tampoco', async () => {
      await deshacer(asesor, actionId).expect(404);
      await deshacer(otraEmpresa, actionId).expect(404);
      await deshacer(observador, actionId).expect(403);
    });

    it('deshacer quita la etiqueta solo a quienes Redzy se la puso (no a quien ya la tenía)', async () => {
      const res = await deshacer(duena, actionId).expect(200); // el dueño puede deshacer lo de otro
      expect(res.body).toMatchObject({ ok: true, undone: 2 });
      const quedan = await prisma.personTag.findMany({
        where: { tagId: destino.id },
        select: { personId: true },
      });
      expect(quedan.map((q) => q.personId)).toEqual([ya.id]);
      expect(await registro(actionId)).toMatchObject({
        status: 'UNDONE',
        undoneById: duena.userId,
        undoneCount: 2,
      });
    });

    it('no se deshace dos veces', async () => {
      await deshacer(gerente, actionId).expect(409);
    });

    it('no pisa a quien la volvió a poner después a mano', async () => {
      const res = await ejecutar(gerente, {
        type: 'TAG_CONTACTS',
        tagId: destino.id,
        filter: { tagIds: [origen.id] },
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      expect(res.body.changed).toBe(2);
      // Alguien quita la de «uno» y otra persona se la vuelve a poner a mano.
      await prisma.personTag.delete({
        where: { personId_tagId: { personId: uno.id, tagId: destino.id } },
      });
      await prisma.personTag.create({
        data: {
          personId: uno.id,
          tagId: destino.id,
          accountId: gerente.accountId,
          addedById: duena.userId,
        },
      });
      const deshecho = await deshacer(gerente, res.body.actionId).expect(200);
      expect(deshecho.body.undone).toBe(1);
      const quedan = await prisma.personTag.findMany({
        where: { tagId: destino.id },
        select: { personId: true },
      });
      expect(quedan.map((q) => q.personId).sort()).toEqual(
        [ya.id, uno.id].sort(),
      );
    });

    it('si una etiqueta ya no es la que puso Redzy (la puso la IA después), se queda: avisa «deshice 1 de 2» y deja su auditoría', async () => {
      const o = await nuevaEtiqueta(gerente, 'e2e-origen-ia');
      const d = await nuevaEtiqueta(gerente, 'e2e-destino-ia');
      const a = await nuevaPersona(gerente, 'e2e ia a');
      const b = await nuevaPersona(gerente, 'e2e ia b');
      for (const p of [a, b])
        await prisma.personTag.create({
          data: { personId: p.id, tagId: o.id, accountId: gerente.accountId },
        });
      const res = await ejecutar(gerente, {
        type: 'TAG_CONTACTS',
        tagId: d.id,
        filter: { tagIds: [o.id] },
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      expect(res.body.changed).toBe(2);
      // La de «a» la reemplaza otra pasada, ahora puesta por la IA y no por Redzy.
      await prisma.personTag.delete({
        where: { personId_tagId: { personId: a.id, tagId: d.id } },
      });
      await prisma.personTag.create({
        data: {
          personId: a.id,
          tagId: d.id,
          accountId: gerente.accountId,
          source: 'AI',
          addedById: gerente.userId,
        },
      });
      const deshecho = await deshacer(gerente, res.body.actionId).expect(200);
      expect(deshecho.body.undone).toBe(1);
      expect(String(deshecho.body.message)).toContain('deshice 1 de 2');
      const quedan = await prisma.personTag.findMany({
        where: { tagId: d.id },
        select: { personId: true },
      });
      expect(quedan.map((q) => q.personId)).toEqual([a.id]);
      expect(
        await prisma.auditLog.findFirst({
          where: {
            accountId: gerente.accountId,
            action: 'redzy.action.undone',
            entityId: res.body.actionId,
          },
        }),
      ).not.toBeNull();
    });
  });

  // ───────────── Mover de etapa ─────────────
  describe('mover de etapa', () => {
    let pipelineId = '';
    let desde = '';
    let hacia = '';
    let otraEtapa = '';
    const opp = async (
      stageId: string,
      title: string,
      extra: Record<string, unknown> = {},
    ) => {
      const p = await nuevaPersona(gerente, `e2e ${title}`);
      const o = await prisma.opportunity.create({
        data: {
          accountId: gerente.accountId,
          pipelineId,
          stageId,
          personId: p.id,
          title,
          ...extra,
        },
      });
      creadas.opps.push(o.id);
      return o;
    };

    beforeAll(async () => {
      const pipeline = await prisma.pipeline.findFirstOrThrow({
        where: { accountId: gerente.accountId },
        include: {
          stages: { where: { kind: 'OPEN' }, orderBy: { position: 'asc' } },
        },
      });
      pipelineId = pipeline.id;
      [desde, hacia, otraEtapa] = pipeline.stages.map((s) => s.id);
    });
    // Cada caso arranca con las etapas sin nadie, para que el conteo sea exacto.
    beforeEach(async () => {
      await prisma.opportunity.deleteMany({
        where: {
          stageId: { in: [desde, hacia, otraEtapa] },
          accountId: gerente.accountId,
        },
      });
    });

    it('guarda a quiénes movió y cómo estaban (motivo de pérdida y fecha de cierre incluidos), y al deshacer los devuelve', async () => {
      const antes = new Date('2026-11-01T10:00:00.000Z');
      const a = await opp(desde, 'e2e a', {
        stageEnteredAt: antes,
        closedAt: new Date('2026-11-05T10:00:00.000Z'),
        lostReason: 'Precio',
        lostNote: 'Dijo que muy caro',
      });
      const b = await opp(desde, 'e2e b', {
        stageEnteredAt: new Date('2026-11-02T10:00:00.000Z'),
      });
      const res = await ejecutar(gerente, {
        type: 'MOVE_STAGE',
        fromStageId: desde,
        toStageId: hacia,
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      expect(res.body).toMatchObject({ changed: 2, reversible: true });
      const movida = await prisma.opportunity.findUniqueOrThrow({
        where: { id: a.id },
      });
      expect(movida).toMatchObject({
        stageId: hacia,
        closedAt: null,
        lostReason: null,
        lostNote: null,
      });

      const fila = await registro(res.body.actionId);
      expect(fila).toMatchObject({
        type: 'MOVE_STAGE',
        affected: 2,
        approvedById: gerente.userId,
      });

      const deshecho = await deshacer(gerente, res.body.actionId).expect(200);
      expect(deshecho.body.undone).toBe(2);
      const vuelta = await prisma.opportunity.findUniqueOrThrow({
        where: { id: a.id },
      });
      expect(vuelta).toMatchObject({
        stageId: desde,
        lostReason: 'Precio',
        lostNote: 'Dijo que muy caro',
      });
      expect(vuelta.stageEnteredAt.toISOString()).toBe(antes.toISOString());
      expect(vuelta.closedAt?.toISOString()).toBe('2026-11-05T10:00:00.000Z');
      expect(
        (await prisma.opportunity.findUniqueOrThrow({ where: { id: b.id } }))
          .stageId,
      ).toBe(desde);
    });

    it('no pisa lo que una persona movió después: esa oportunidad se queda donde está', async () => {
      const a = await opp(desde, 'e2e c');
      const b = await opp(desde, 'e2e d');
      const res = await ejecutar(gerente, {
        type: 'MOVE_STAGE',
        fromStageId: desde,
        toStageId: hacia,
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      // Alguien mueve «c» a otra etapa a mano después de Redzy.
      await prisma.opportunity.update({
        where: { id: a.id },
        data: { stageId: otraEtapa, stageEnteredAt: new Date() },
      });
      const deshecho = await deshacer(gerente, res.body.actionId).expect(200);
      expect(deshecho.body.undone).toBe(1);
      expect(
        (await prisma.opportunity.findUniqueOrThrow({ where: { id: a.id } }))
          .stageId,
      ).toBe(otraEtapa);
      expect(
        (await prisma.opportunity.findUniqueOrThrow({ where: { id: b.id } }))
          .stageId,
      ).toBe(desde);
    });

    it('si una persona la sacó y la volvió a meter en la misma etapa (marca nueva), no se pisa', async () => {
      const a = await opp(desde, 'e2e f');
      const res = await ejecutar(gerente, {
        type: 'MOVE_STAGE',
        fromStageId: desde,
        toStageId: hacia,
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      await prisma.opportunity.update({
        where: { id: a.id },
        data: { stageEnteredAt: new Date(Date.now() + 5_000) },
      });
      await deshacer(gerente, res.body.actionId).expect(409);
      expect(
        (await prisma.opportunity.findUniqueOrThrow({ where: { id: a.id } }))
          .stageId,
      ).toBe(hacia);
    });

    it('si cambiaron todas después, avisa y deja la acción como estaba (409)', async () => {
      const a = await opp(desde, 'e2e e');
      const res = await ejecutar(gerente, {
        type: 'MOVE_STAGE',
        fromStageId: desde,
        toStageId: hacia,
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      await prisma.opportunity.update({
        where: { id: a.id },
        data: { stageId: otraEtapa, stageEnteredAt: new Date() },
      });
      await deshacer(gerente, res.body.actionId).expect(409);
      expect((await registro(res.body.actionId)).status).toBe('DONE');
    });
  });

  it('un gerente no deshace lo que aprobó el dueño (403); el asesor ni lo ve (404)', async () => {
    const res = await ejecutar(duena, {
      type: 'CREATE_FOLLOWUP',
      title: titulo('e2e del dueño'),
      dueAt: enHoras(6).toISOString(),
    }).expect(200);
    creadas.actions.push(res.body.actionId);
    creadas.tasks.push(
      (
        await prisma.task.findFirstOrThrow({
          where: { accountId: duena.accountId, title: titulo('e2e del dueño') },
        })
      ).id,
    );
    await deshacer(gerente, res.body.actionId).expect(403);
    await deshacer(asesor, res.body.actionId).expect(404);
    expect((await registro(res.body.actionId)).status).toBe('DONE');
    await deshacer(duena, res.body.actionId).expect(200);
  });

  it('dos «Deshacer» a la vez: solo uno gana', async () => {
    const res = await ejecutar(gerente, {
      type: 'CREATE_FOLLOWUP',
      title: titulo('e2e doble toque'),
      dueAt: enHoras(6).toISOString(),
    }).expect(200);
    creadas.actions.push(res.body.actionId);
    creadas.tasks.push(
      (
        await prisma.task.findFirstOrThrow({
          where: {
            accountId: gerente.accountId,
            title: titulo('e2e doble toque'),
          },
        })
      ).id,
    );
    const codigos = (
      await Promise.all([
        deshacer(gerente, res.body.actionId),
        deshacer(gerente, res.body.actionId),
      ])
    )
      .map((r) => r.status)
      .sort((a, b) => a - b);
    expect(codigos).toEqual([200, 409]);
    // El estado final es el de una sola acción deshecha, no el de una que se soltó de vuelta.
    expect(await registro(res.body.actionId)).toMatchObject({
      status: 'UNDONE',
      undoneCount: 1,
    });
  });

  // ───────────── Seguimiento ─────────────
  describe('crear un seguimiento', () => {
    it('queda anotado y se deshace descartándolo; si ya lo cerraron, no se toca', async () => {
      const res = await ejecutar(asesor, {
        type: 'CREATE_FOLLOWUP',
        title: titulo('e2e llamar'),
        dueAt: enHoras(5).toISOString(),
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      const fila = await registro(res.body.actionId);
      expect(fila).toMatchObject({
        type: 'CREATE_FOLLOWUP',
        affected: 1,
        approvedById: asesor.userId,
        reversible: true,
      });
      const tarea = await prisma.task.findFirstOrThrow({
        where: { accountId: asesor.accountId, title: titulo('e2e llamar') },
      });
      creadas.tasks.push(tarea.id);

      // El asesor deshace lo suyo (no pasa por «pedir descarte» al gerente).
      const hecho = await deshacer(asesor, res.body.actionId).expect(200);
      expect(hecho.body.undone).toBe(1);
      expect(
        (await prisma.task.findUniqueOrThrow({ where: { id: tarea.id } }))
          .status,
      ).toBe('DISMISSED');

      const otra = await ejecutar(asesor, {
        type: 'CREATE_FOLLOWUP',
        title: titulo('e2e llamar 2'),
        dueAt: enHoras(6).toISOString(),
      }).expect(200);
      creadas.actions.push(otra.body.actionId);
      const t2 = await prisma.task.findFirstOrThrow({
        where: { accountId: asesor.accountId, title: titulo('e2e llamar 2') },
      });
      creadas.tasks.push(t2.id);
      await prisma.task.update({
        where: { id: t2.id },
        data: { status: 'DONE', completedAt: new Date() },
      });
      await deshacer(asesor, otra.body.actionId).expect(409);
      expect(
        (await prisma.task.findUniqueOrThrow({ where: { id: t2.id } })).status,
      ).toBe('DONE');
    });
  });

  // ───────────── Programar un mensaje ─────────────
  describe('programar un mensaje', () => {
    let conversationId = '';
    let lastInboundAntes: Date | null = null;

    beforeAll(async () => {
      const c = await prisma.conversation.findFirstOrThrow({
        where: { accountId: gerente.accountId, channel: { type: 'WHATSAPP' } },
        orderBy: { createdAt: 'asc' },
      });
      conversationId = c.id;
      lastInboundAntes = c.lastInboundAt;
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { lastInboundAt: enHoras(-1) },
      });
    });
    afterEach(async () => {
      await prisma.scheduledReminder.deleteMany({
        where: { conversationId, kind: 'TEXT' },
      });
    });
    afterAll(async () => {
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { lastInboundAt: lastInboundAntes },
      });
    });

    const programar = async (body: string, runAt: Date) => {
      const res = await ejecutar(gerente, {
        type: 'SCHEDULE_MESSAGE',
        conversationId,
        body,
        runAt: runAt.toISOString(),
      }).expect(200);
      creadas.actions.push(res.body.actionId);
      return res.body as { actionId: string };
    };

    it('deshacer cancela el programado; y devuelve el que Redzy reemplazó y la «siguiente acción» que descartó', async () => {
      const vieja = await prisma.scheduledReminder.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          createdById: gerente.userId,
          runAt: enHoras(3),
          kind: 'TEXT',
          body: 'el de antes',
          label: 'el de antes',
        },
      });
      const siguiente = await prisma.task.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          assigneeId: gerente.userId,
          dueAt: enHoras(5),
          title: 'e2e siguiente acción',
          isNextAction: true,
        },
      });
      creadas.tasks.push(siguiente.id);

      const { actionId } = await programar('el nuevo', enHoras(2));
      expect(
        (
          await prisma.scheduledReminder.findUniqueOrThrow({
            where: { id: vieja.id },
          })
        ).status,
      ).toBe('CANCELED');
      expect(
        (await prisma.task.findUniqueOrThrow({ where: { id: siguiente.id } }))
          .status,
      ).toBe('DISMISSED');

      await deshacer(gerente, actionId).expect(200);
      const nuevo = await prisma.scheduledReminder.findFirstOrThrow({
        where: { conversationId, body: 'el nuevo' },
      });
      expect(nuevo.status).toBe('CANCELED');
      expect(
        (
          await prisma.scheduledReminder.findUniqueOrThrow({
            where: { id: vieja.id },
          })
        ).status,
      ).toBe('PENDING');
      expect(
        (await prisma.task.findUniqueOrThrow({ where: { id: siguiente.id } }))
          .status,
      ).toBe('OPEN');
    });

    it('si el programado que reemplazó ya casi sale, no vuelve y el aviso lo dice', async () => {
      const vieja = await prisma.scheduledReminder.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          createdById: gerente.userId,
          runAt: new Date(Date.now() + 30_000),
          kind: 'TEXT',
          body: 'casi sale',
          label: 'casi sale',
        },
      });
      const { actionId } = await programar('el que lo reemplaza', enHoras(2));
      const res = await deshacer(gerente, actionId).expect(200);
      expect(String(res.body.message)).toContain('ya no se pudo devolver');
      expect(
        (
          await prisma.scheduledReminder.findUniqueOrThrow({
            where: { id: vieja.id },
          })
        ).status,
      ).toBe('CANCELED');
    });

    it('si el mensaje ya salió, no se puede deshacer (409) y no resucita lo que reemplazó', async () => {
      const vieja = await prisma.scheduledReminder.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          createdById: gerente.userId,
          runAt: enHoras(3),
          kind: 'TEXT',
          body: 'el de antes de salir',
          label: 'el de antes de salir',
        },
      });
      const siguiente = await prisma.task.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          assigneeId: gerente.userId,
          dueAt: enHoras(5),
          title: 'e2e siguiente 2',
          isNextAction: true,
        },
      });
      creadas.tasks.push(siguiente.id);
      const { actionId } = await programar('ya salió', enHoras(2));
      await prisma.scheduledReminder.updateMany({
        where: { conversationId, body: 'ya salió' },
        data: { status: 'SENT', executedAt: new Date() },
      });
      const res = await deshacer(gerente, actionId).expect(409);
      expect(String(res.body.message)).toContain('ya salió');
      expect((await registro(actionId)).status).toBe('DONE');
      const nuevo = await prisma.scheduledReminder.findFirstOrThrow({
        where: { conversationId, body: 'ya salió' },
      });
      expect(nuevo.status).toBe('SENT');
      expect(
        (
          await prisma.scheduledReminder.findUniqueOrThrow({
            where: { id: vieja.id },
          })
        ).status,
      ).toBe('CANCELED');
      expect(
        (await prisma.task.findUniqueOrThrow({ where: { id: siguiente.id } }))
          .status,
      ).toBe('DISMISSED');
    });

    it('si el mensaje se está enviando en este momento, no se puede frenar (409)', async () => {
      const { actionId } = await programar('enviando', enHoras(2));
      await prisma.scheduledReminder.updateMany({
        where: { conversationId, body: 'enviando' },
        data: { status: 'SENDING' },
      });
      const res = await deshacer(gerente, actionId).expect(409);
      expect(String(res.body.message)).toContain('se está enviando');
      expect((await registro(actionId)).status).toBe('DONE');
    });

    it('si una persona programó otro mensaje después (el de Redzy quedó cancelado), deshacer responde 409 y no devuelve el viejo ni la siguiente acción', async () => {
      const vieja = await prisma.scheduledReminder.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          createdById: gerente.userId,
          runAt: enHoras(4),
          kind: 'TEXT',
          body: 'viejo a mano',
          label: 'viejo a mano',
        },
      });
      const siguiente = await prisma.task.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          assigneeId: gerente.userId,
          dueAt: enHoras(6),
          title: 'e2e siguiente 3',
          isNextAction: true,
        },
      });
      creadas.tasks.push(siguiente.id);
      const { actionId } = await programar('el de redzy', enHoras(2));
      // Después, una persona programa el suyo: solo cabe uno activo por chat, así que el de Redzy queda cancelado.
      await prisma.scheduledReminder.updateMany({
        where: { conversationId, body: 'el de redzy' },
        data: { status: 'CANCELED' },
      });
      await prisma.scheduledReminder.create({
        data: {
          accountId: gerente.accountId,
          conversationId,
          createdById: gerente.userId,
          runAt: enHoras(8),
          kind: 'TEXT',
          body: 'el de la persona',
          label: 'el de la persona',
        },
      });
      const res = await deshacer(gerente, actionId).expect(409);
      expect(String(res.body.message)).toContain('ya no estaba programado');
      expect((await registro(actionId)).status).toBe('DONE');
      expect(
        (
          await prisma.scheduledReminder.findUniqueOrThrow({
            where: { id: vieja.id },
          })
        ).status,
      ).toBe('CANCELED');
      expect(
        (await prisma.task.findUniqueOrThrow({ where: { id: siguiente.id } }))
          .status,
      ).toBe('DISMISSED');
      expect(
        (
          await prisma.scheduledReminder.findFirstOrThrow({
            where: { conversationId, body: 'el de la persona' },
          })
        ).status,
      ).toBe('PENDING');
    });
  });

  // ───────────── Lista, plazo y cuentas ─────────────
  describe('lista «Lo que hizo Redzy»', () => {
    it('muestra quién aprobó, si se puede deshacer y hasta cuándo; el asesor solo ve lo suyo; otra empresa no ve nada de esta', async () => {
      const mia = await ejecutar(asesor, {
        type: 'CREATE_FOLLOWUP',
        title: titulo('e2e lista'),
        dueAt: enHoras(7).toISOString(),
      }).expect(200);
      creadas.actions.push(mia.body.actionId);
      creadas.tasks.push(
        (
          await prisma.task.findFirstOrThrow({
            where: { accountId: asesor.accountId, title: titulo('e2e lista') },
          })
        ).id,
      );

      const deLaDuena = await lista(duena).expect(200);
      const fila = deLaDuena.body.items.find(
        (i: { id: string }) => i.id === mia.body.actionId,
      );
      expect(fila).toMatchObject({
        type: 'CREATE_FOLLOWUP',
        affected: 1,
        approvedById: asesor.userId,
        status: 'DONE',
        reversible: true,
        canUndo: true,
      });
      expect(typeof fila.approvedByName).toBe('string');
      expect(new Date(fila.undoUntil).getTime()).toBeGreaterThan(
        Date.now() + 6 * 24 * HORA,
      );

      const delAsesor = await lista(asesor).expect(200);
      expect(
        delAsesor.body.items.every(
          (i: { approvedById: string }) => i.approvedById === asesor.userId,
        ),
      ).toBe(true);
      const otra = await lista(otraEmpresa).expect(200);
      expect(
        otra.body.items.some((i: { id: string }) => i.id === mia.body.actionId),
      ).toBe(false);
      await lista(observador).expect(403);
      await request(app.getHttpServer()).get('/api/redzy/acciones').expect(401);
    });

    it('pasados 7 días la acción sigue en la lista pero sin botón, y deshacer responde 409', async () => {
      // La lista trae las 50 más recientes: se vacía el registro de esta cuenta de pruebas para que la de hace 8 días entre.
      await prisma.redzyAction.deleteMany({
        where: { accountId: duena.accountId },
      });
      const r = await ejecutar(asesor, {
        type: 'CREATE_FOLLOWUP',
        title: titulo('e2e vieja'),
        dueAt: enHoras(8).toISOString(),
      }).expect(200);
      creadas.actions.push(r.body.actionId);
      creadas.tasks.push(
        (
          await prisma.task.findFirstOrThrow({
            where: { accountId: asesor.accountId, title: titulo('e2e vieja') },
          })
        ).id,
      );
      await prisma.redzyAction.update({
        where: { id: r.body.actionId },
        data: { createdAt: new Date(Date.now() - 8 * 24 * HORA) },
      });
      const vista = await lista(duena).expect(200);
      expect(
        vista.body.items.find((i: { id: string }) => i.id === r.body.actionId),
      ).toMatchObject({ canUndo: false });
      const res = await deshacer(duena, r.body.actionId).expect(409);
      expect(String(res.body.message)).toContain('7 días');
    });
  });
});
