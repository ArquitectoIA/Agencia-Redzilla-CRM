/**
 * Motor de envío de difusiones (plan difusiones T10: M19, M22, M28, M30, M31; R5, R12, R13, R14, R15, R30, R31, R34, R35)
 * contra la base y el Redis reales. Solo Meta va fingido: el canal es simulado y se espía `ChannelsService.send` para contar,
 * demorar o hacer fallar envíos. Crea cuentas propias con sufijo único y, al terminar, borra SOLO esas cuentas (y sus usuarios)
 * por id; la cola usa un nombre propio (`BROADCASTS_QUEUE_NAME`) que se vacía al final, nunca todo Redis.
 * Los umbrales de tiempo se afirman junto a una afirmación estructural (envíos a la vez) y con margen para la suite en paralelo.
 */
import 'dotenv/config';

const queueName = vi.hoisted(() => {
  const name = `broadcasts-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  process.env.BROADCASTS_QUEUE_NAME = name;
  return name;
});

import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { AppModule } from '../src/app.module.js';
import { TenantContext, type TenantScope } from '../src/common/context/tenant-context.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';
import { BroadcastEngineService } from '../src/modules/broadcasts/engine.service.js';
import { BroadcastSenderService, REASON, type ClaimedRow, type SendContext } from '../src/modules/broadcasts/sender.service.js';
import { BROADCAST_ENGINE_OPTIONS, type EngineOptions } from '../src/modules/broadcasts/engine.constants.js';
import { ChannelsService } from '../src/modules/channels/channels.service.js';
import { MetaApiError } from '../src/modules/channels/adapters/whatsapp-template-api.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';

const OPTIONS: EngineOptions = { claimSize: 10, sendConcurrency: 6, sendsPerSecond: 5000 };

interface Fx {
  accountId: string;
  userId: string;
  channelId: string;
  scope: TenantScope;
}

describe('Motor de difusiones (T10, e2e)', () => {
  let app: Awaited<ReturnType<ReturnType<typeof Test.createTestingModule>['compile']>>;
  let prisma: PrismaService;
  let engine: BroadcastEngineService;
  let sender: BroadcastSenderService;
  let lifecycle: BroadcastLifecycleService;
  let inbox: InboxService;
  let queue: Queue;
  let A: Fx;
  let B: Fx;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  let counter = 0;

  // Meta fingido: cada envío pasa por aquí.
  const sent: { phone: string; at: number }[] = [];
  let inFlight = 0;
  let peakInFlight = 0;
  let sendDelayMs = 0;
  let sendHook: ((phone: string, n: number) => Promise<void> | void) | null = null;
  const uploads: string[] = [];

  const resetFakes = () => {
    sent.length = 0;
    inFlight = 0;
    peakInFlight = 0;
    sendDelayMs = 0;
    sendHook = null;
    uploads.length = 0;
  };

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Motor ${label}`, slug: `motor-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const user = await prisma.user.create({ data: { email: `motor-${label}-${suffix}@redzilla.test`, name: `Usuario ${label}`, passwordHash: template.passwordHash } });
    userIds.push(user.id);
    await prisma.membership.create({ data: { accountId, userId: user.id, role: 'OWNER', canSendBroadcasts: true } });
    const channel = await prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name: 'uno', externalId: `motor-${label}-${suffix}`, settings: { simulated: true } } });
    await prisma.messageTemplate.create({ data: { accountId, name: 'saludo', language: 'es', body: 'Hola {{1}}', components: [{ type: 'BODY', text: 'Hola {{1}}' }] } as never });
    await prisma.messageTemplate.create({ data: { accountId, name: 'conimagen', language: 'es', body: 'Mira {{1}}', components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Mira {{1}}' }] } as never });
    return { accountId, userId: user.id, channelId: channel.id, scope: { userId: user.id, accountId, role: 'OWNER', isPlatformAdmin: false } };
  }

  interface PersonOpts { phone?: boolean; optedOut?: boolean; blocked?: boolean; samePhone?: string }
  /** Personas con teléfono propio (o el dado), por lotes. Devuelve ids y teléfonos en el mismo orden. */
  async function people(fx: Fx, n: number, o: PersonOpts = {}, tagId?: string) {
    const ids = Array.from({ length: n }, () => randomUUID());
    const phones = ids.map((_, k) => (o.samePhone ? `${o.samePhone}${String(k).padStart(2, '0')}` : `57${suffix.slice(-6)}${String(++counter).padStart(8, '0')}`));
    for (let i = 0; i < n; i += 1000) {
      const part = ids.slice(i, i + 1000);
      await prisma.person.createMany({ data: part.map((id) => ({ id, accountId: fx.accountId, name: 'Ana Pérez', optedOutAt: o.optedOut ? new Date() : null, blockedAt: o.blocked ? new Date() : null })) });
      if (o.phone !== false) await prisma.personIdentifier.createMany({ data: part.map((id, k) => ({ accountId: fx.accountId, personId: id, type: 'PHONE' as const, value: phones[i + k] })) });
      if (tagId) await prisma.personTag.createMany({ data: part.map((id) => ({ accountId: fx.accountId, personId: id, tagId })) });
    }
    return { ids, phones };
  }

  /** Una difusión ya `SENDING` con una fila `PENDING` por persona (lo que deja `create`), sin pasar por la cola. */
  async function sendingBroadcast(fx: Fx, personIds: string[], over: Partial<Prisma.BroadcastUncheckedCreateInput> = {}) {
    const broadcast = await prisma.broadcast.create({
      data: {
        accountId: fx.accountId, name: 'Promo Secreta', channelId: fx.channelId, templateName: 'saludo', templateLanguage: 'es',
        variables: { 'body.1': { kind: 'TEXT', text: 'Ana' } }, audience: { all: true }, status: 'SENDING', startedAt: new Date(), createdById: fx.userId,
        consentById: fx.userId, consentAt: new Date(), recipientsCount: personIds.length, pendingCount: personIds.length, ...over,
      },
    });
    for (let i = 0; i < personIds.length; i += 1000) {
      await prisma.broadcastRecipient.createMany({ data: personIds.slice(i, i + 1000).map((personId) => ({ accountId: fx.accountId, broadcastId: broadcast.id, personId, values: { 'body.1': 'Ana' } })) });
    }
    return broadcast.id;
  }

  const statusCounts = async (broadcastId: string) => {
    const groups = await prisma.broadcastRecipient.groupBy({ by: ['status'], where: { broadcastId }, _count: true });
    return Object.fromEntries(groups.map((g) => [g.status, g._count])) as Partial<Record<string, number>>;
  };
  const messagesOf = (fx: Fx, broadcastId: string) =>
    prisma.message.findMany({ where: { accountId: fx.accountId, clientId: { startsWith: 'bc:' }, conversation: { accountId: fx.accountId } }, select: { id: true, clientId: true, externalId: true, status: true, payload: true } }).then((all) =>
      all.filter((m) => (m.payload as { broadcast?: { id?: string } } | null)?.broadcast?.id === broadcastId));
  async function waitFor<T>(fn: () => Promise<T | false | undefined>, ms = 60_000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('Se agotó la espera');
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  /**
   * Reclama `n` filas. `FOR UPDATE SKIP LOCKED` puede devolver menos de lo pedido (u ninguna) si otro reclamo tiene bloqueadas
   * filas pendientes en ese instante; por eso se repite hasta tenerlas, igual que hace el motor.
   */
  async function claimN(broadcastId: string, accountId: string, n: number) {
    const rows: ClaimedRow[] = [];
    for (let i = 0; i < 50 && rows.length < n; i++) {
      rows.push(...(await engine.claim(broadcastId, accountId, n - rows.length)));
      if (rows.length < n) await new Promise((r) => setTimeout(r, 20));
    }
    return rows;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BROADCAST_ENGINE_OPTIONS)
      .useValue(OPTIONS)
      .compile();
    app = moduleRef;
    const nest = moduleRef.createNestApplication();
    await nest.init();
    app = nest as never;
    prisma = nest.get(PrismaService);
    engine = nest.get(BroadcastEngineService);
    sender = nest.get(BroadcastSenderService);
    lifecycle = nest.get(BroadcastLifecycleService);
    inbox = nest.get(InboxService);
    queue = nest.get<Queue>(getQueueToken(queueName));
    const channels = nest.get(ChannelsService);
    const realSend = channels.send.bind(channels);
    vi.spyOn(channels, 'send').mockImplementation(async (channel, target, message) => {
      // Las colas `ai-agent`, `automations`, `inbound-messages`, `sla` y `webhooks-out` tienen nombre compartido entre los
      // archivos e2e: este proceso puede tomar un trabajo de OTRO archivo. Solo se cuentan los envíos de las cuentas de esta prueba.
      if (!accountIds.includes(channel.accountId)) return realSend(channel, target, message);
      const phone = target.recipient;
      sent.push({ phone, at: Date.now() });
      inFlight++;
      peakInFlight = Math.max(peakInFlight, inFlight);
      try {
        if (sendHook) await sendHook(phone, sent.length);
        if (sendDelayMs) await new Promise((r) => setTimeout(r, sendDelayMs));
        return await realSend(channel, target, message);
      } finally {
        inFlight--;
      }
    });
    A = await makeAccount('a');
    B = await makeAccount('b');
  }, 90_000);

  afterAll(async () => {
    vi.useRealTimers();
    await queue.resume().catch(() => undefined);
    await queue.obliterate({ force: true }).catch(() => undefined);
    await prisma.auditLog.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await (app as unknown as { close(): Promise<void> }).close();
  }, 120_000);

  beforeEach(() => {
    resetFakes();
  });

  it('M28, M30: 300 pendientes → 300 mensajes únicos, 300 envíos, contadores al día y la difusión FINISHED', async () => {
    const { ids } = await people(A, 300);
    const id = await sendingBroadcast(A, ids);
    sendDelayMs = 5;
    const t0 = Date.now();
    const result = await engine.run(id, A.accountId);
    const elapsed = Date.now() - t0;
    console.info(`[T10] 300 destinatarios enviados en ${elapsed} ms (ritmo de prueba ${OPTIONS.sendsPerSecond}/s, ${OPTIONS.sendConcurrency} a la vez)`);

    expect(result).toMatchObject({ state: 'drained', claimed: 300, finished: true });
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'FINISHED', recipientsCount: 300, pendingCount: 0, sentCount: 300, failedCount: 0 });
    expect(row.finishedAt).toBeInstanceOf(Date);
    expect(await statusCounts(id)).toEqual({ SENT: 300 });
    const messages = await messagesOf(A, id);
    expect(messages).toHaveLength(300);
    expect(new Set(messages.map((m) => m.clientId)).size).toBe(300);
    expect(new Set(messages.map((m) => m.externalId)).size).toBe(300);
    expect(sent).toHaveLength(300);
    expect(new Set(sent.map((s) => s.phone)).size).toBe(300);
    expect(peakInFlight).toBeLessThanOrEqual(OPTIONS.sendConcurrency);
    const filas = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id }, select: { messageId: true, conversationId: true, sentAt: true } });
    expect(filas.every((f) => f.messageId && f.conversationId && f.sentAt)).toBe(true);
  }, 120_000);

  it('M19, M22: crear encola solo y el motor envía: de 100 con 10 fuera salen 90 mensajes y los 10 no reciben nada (uno de cada motivo)', async () => {
    const tag = (await prisma.tag.create({ data: { accountId: A.accountId, name: `cien-${suffix}` } })).id;
    const ok = await people(A, 90, {}, tag);
    const sinId = await people(A, 4, { phone: false }, tag);
    const baja = await people(A, 3, { optedOut: true }, tag);
    const bloqueados = await people(A, 3, { blocked: true }, tag);
    const id = await TenantContext.run(A.scope, async () => {
      const res = await lifecycle.create({ name: 'Cien', channelId: A.channelId, template: { name: 'saludo', language: 'es' }, variables: { 'body.1': { kind: 'FIELD', field: 'firstName', fallback: 'cliente' } }, audience: { filters: { tagIds: [tag] } }, consent: true, requestKey: `motor-cien-${suffix}` });
      expect(res.excluded).toEqual({ NO_IDENTIFIER: 4, OPTED_OUT: 3, BLOCKED: 3 });
      return res.id;
    });
    await waitFor(async () => (await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status === 'FINISHED');

    expect(await statusCounts(id)).toEqual({ SENT: 90 });
    expect(await messagesOf(A, id)).toHaveLength(90);
    expect(sent).toHaveLength(90);
    const fuera = [...sinId.ids, ...baja.ids, ...bloqueados.ids];
    expect(fuera).toHaveLength(10);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id, personId: { in: fuera } } })).toBe(0);
    expect(await prisma.conversation.count({ where: { accountId: A.accountId, personId: { in: fuera } } })).toBe(0);
    expect(await prisma.message.count({ where: { accountId: A.accountId, conversation: { personId: { in: fuera } } } })).toBe(0);
    const phonesFuera = new Set([...baja.phones, ...bloqueados.phones]);
    expect(sent.some((s) => phonesFuera.has(s.phone))).toBe(false);
    expect(new Set(sent.map((s) => s.phone))).toEqual(new Set(ok.phones));
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED', recipientsCount: 90, sentCount: 90, pendingCount: 0 });
  }, 120_000);

  it('M30, R12: dos o más reclamos a la vez no toman la misma fila; cada fila queda con la marca de su reclamo', async () => {
    const { ids } = await people(A, 60);
    const id = await sendingBroadcast(A, ids);
    const grupos = await Promise.all(Array.from({ length: 12 }, () => engine.claim(id, A.accountId, 10)));
    // Con reclamos a la vez, cada uno puede quedarse corto (salta lo que otro tiene bloqueado), pero nunca repite una fila.
    for (let i = 0; i < 50 && grupos.flat().length < 60; i++) grupos.push(await engine.claim(id, A.accountId, 10));
    const todas = grupos.flat();
    expect(todas).toHaveLength(60);
    expect(new Set(todas.map((r) => r.id)).size).toBe(60);
    const tokens = new Set(grupos.filter((g) => g.length).map((g) => g[0].claimToken));
    for (const g of grupos) expect(new Set(g.map((r) => r.claimToken)).size).toBeLessThanOrEqual(1);
    expect(tokens.size).toBe(grupos.filter((g) => g.length).length);
    expect(await statusCounts(id)).toEqual({ SENDING: 60 });
    const guardadas = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id }, select: { id: true, claimToken: true, claimedAt: true } });
    const porId = new Map(todas.map((r) => [r.id, r.claimToken]));
    expect(guardadas.every((g) => g.claimedAt && porId.get(g.id) === g.claimToken)).toBe(true);
  });

  it('R12: un reclamo nunca toma más filas de las que pidió, ni siquiera con otros reclamos a la vez', async () => {
    const { ids } = await people(A, 40);
    const id = await sendingBroadcast(A, ids);
    for (let i = 0; i < 5; i++) expect(await engine.claim(id, A.accountId, 3)).toHaveLength(3);
    const aLaVez = await Promise.all(Array.from({ length: 8 }, () => engine.claim(id, A.accountId, 2)));
    for (const g of aLaVez) expect(g.length).toBeLessThanOrEqual(2);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: 'SENDING' } })).toBe(15 + aLaVez.flat().length);
  });

  it('M30: un rechazo no detiene a los demás: la fila rechazada queda FAILED con motivo y código, y suma failed', async () => {
    const { ids, phones } = await people(A, 30);
    const id = await sendingBroadcast(A, ids);
    const malos = new Set(phones.slice(0, 3));
    sendHook = (phone) => {
      if (malos.has(phone)) throw Object.assign(new Error('(#131026) Message undeliverable'), { code: 131026 });
    };
    await engine.run(id, A.accountId);
    expect(await statusCounts(id)).toEqual({ SENT: 27, FAILED: 3 });
    const fallidas = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id, status: 'FAILED' } });
    expect(fallidas.every((f) => f.metaCode === 131026 && f.reason === REASON.REJECTED_BY_WHATSAPP && f.failedAt && !f.sentAt)).toBe(true);
    // R6: el texto libre de Meta no llega a la fila.
    expect(JSON.stringify(fallidas)).not.toContain('undeliverable');
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED', sentCount: 27, failedCount: 3, pendingCount: 0 });
  });

  it('R14: quien pide baja DESPUÉS de reclamada su fila y antes de enviar no recibe; la fila queda FAILED', async () => {
    const { ids } = await people(A, 3);
    const id = await sendingBroadcast(A, ids);
    const [row] = await engine.claim(id, A.accountId, 1);
    await prisma.person.updateMany({ where: { id: row.personId, accountId: A.accountId }, data: { optedOutAt: new Date() } });
    const outcome = await sender.send(ctxOf(A, id), row);
    expect(outcome).toBe('FAILED');
    expect(sent).toHaveLength(0);
    expect(await prisma.message.count({ where: { accountId: A.accountId, conversation: { personId: row.personId } } })).toBe(0);
    const guardada = await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: row.id } });
    expect(guardada).toMatchObject({ status: 'FAILED', reason: REASON.OPTED_OUT_OR_BLOCKED, messageId: null });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ failedCount: 1, pendingCount: 2 });
  });

  it('R14: quien pide baja o es bloqueado después de empezar (antes de que el motor lo reclame) tampoco recibe: sus filas quedan FAILED con el motivo fijo y no existe ningún mensaje ni chat para esa persona', async () => {
    const { ids } = await people(A, 10);
    const id = await sendingBroadcast(A, ids);
    const bajas = ids.slice(0, 2);
    const bloqueado = ids[2];
    await prisma.person.updateMany({ where: { id: { in: bajas }, accountId: A.accountId }, data: { optedOutAt: new Date() } });
    await prisma.person.updateMany({ where: { id: bloqueado, accountId: A.accountId }, data: { blockedAt: new Date() } });
    await engine.run(id, A.accountId);
    expect(await statusCounts(id)).toEqual({ SENT: 7, FAILED: 3 });
    expect(sent).toHaveLength(7);
    const fallidas = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id, status: 'FAILED' } });
    expect(fallidas.map((f) => f.personId).sort()).toEqual([...bajas, bloqueado].sort());
    for (const f of fallidas) expect(f).toMatchObject({ reason: REASON.OPTED_OUT_OR_BLOCKED, messageId: null, sentAt: null, metaCode: null });
    expect(REASON.OPTED_OUT_OR_BLOCKED).toBe('baja o bloqueo después de empezar');
    // Para ninguno de los tres existe un mensaje (ni siquiera un chat silencioso).
    expect(await prisma.message.count({ where: { accountId: A.accountId, conversation: { personId: { in: [...bajas, bloqueado] } } } })).toBe(0);
    expect(await prisma.conversation.count({ where: { accountId: A.accountId, personId: { in: [...bajas, bloqueado] } } })).toBe(0);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED', sentCount: 7, failedCount: 3, pendingCount: 0 });
  });

  it('R14: quien se queda sin identificador de WhatsApp DESPUÉS de empezar tampoco recibe: FAILED con su motivo fijo y sin mensaje; los demás salen', async () => {
    const { ids } = await people(A, 5);
    const id = await sendingBroadcast(A, ids);
    await prisma.personIdentifier.deleteMany({ where: { accountId: A.accountId, personId: ids[0] } });
    await engine.run(id, A.accountId);
    expect(await statusCounts(id)).toEqual({ SENT: 4, FAILED: 1 });
    expect(sent).toHaveLength(4);
    expect(await prisma.broadcastRecipient.findFirstOrThrow({ where: { broadcastId: id, personId: ids[0] } })).toMatchObject({ status: 'FAILED', reason: REASON.NO_IDENTIFIER, messageId: null, sentAt: null });
    expect(REASON.NO_IDENTIFIER).toBe('sin identificador de WhatsApp después de empezar');
    expect(await prisma.message.count({ where: { accountId: A.accountId, conversation: { personId: ids[0] } } })).toBe(0);
    expect(await prisma.conversation.count({ where: { accountId: A.accountId, personId: ids[0] } })).toBe(0);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED', sentCount: 4, failedCount: 1, pendingCount: 0 });
  });

  it('R13: al cancelar a MITAD de un grupo ya reclamado, las filas reclamadas que no habían empezado quedan CANCELED sin mensaje; la difusión queda CANCELED y nunca FINISHED', async () => {
    // Un grupo de 10 reclamadas (claimSize 10) con 6 envíos a la vez: las filas 7 a 10 ya están reclamadas (SENDING) pero esperan
    // turno. Todos los envíos en vuelo esperan a que la cancelación termine, así que las 4 que esperan empiezan DESPUÉS de cancelar
    // y solo la relectura del estado antes de cada fila (R13) las detiene. Sin ella, saldrían 10.
    const { ids } = await people(A, 120);
    const id = await sendingBroadcast(A, ids);
    let cancelacion: Promise<unknown> | null = null;
    sendHook = async (_phone, n) => {
      if (n === 1) cancelacion = TenantContext.run(A.scope, () => lifecycle.cancel(id));
      await cancelacion;
    };
    const result = await engine.run(id, A.accountId);
    expect(result.finished).toBe(false);
    const row = await prisma.broadcast.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'CANCELED', cancelReason: 'MANUAL', finishedAt: null });
    expect(sent).toHaveLength(OPTIONS.sendConcurrency); // solo los 6 que ya estaban en vuelo
    expect(await statusCounts(id)).toEqual({ SENT: 6, CANCELED: 114 });
    // Las 4 reclamadas que esperaban turno (llevan la marca del reclamo) se cerraron CANCELED sin mensaje ni chat.
    const reclamadasCanceladas = await prisma.broadcastRecipient.findMany({ where: { broadcastId: id, status: 'CANCELED', claimToken: { not: null } } });
    expect(reclamadasCanceladas).toHaveLength(OPTIONS.claimSize - OPTIONS.sendConcurrency);
    for (const f of reclamadasCanceladas) expect(f).toMatchObject({ messageId: null, conversationId: null, sentAt: null, failedAt: null });
    const personas = reclamadasCanceladas.map((f) => f.personId);
    expect(await prisma.message.count({ where: { accountId: A.accountId, conversation: { personId: { in: personas } } } })).toBe(0);
    expect(await prisma.conversation.count({ where: { accountId: A.accountId, personId: { in: personas } } })).toBe(0);
    // `pending` baja una sola vez por fila: lo canceló `cancel` (110 sin reclamar) o el cierre de cada reclamada (4); los 6 enviados lo bajaron al cerrar.
    expect(row).toMatchObject({ pendingCount: 0, sentCount: 6, failedCount: 0, recipientsCount: 120 });
  }, 120_000);

  it('R13, R15: una difusión cancelada no se reclama ni pasa a terminada, aunque el motor corra de nuevo', async () => {
    const { ids } = await people(A, 5);
    const id = await sendingBroadcast(A, ids, { status: 'CANCELED', cancelReason: 'MANUAL' });
    expect(await engine.claim(id, A.accountId, 10)).toEqual([]);
    expect(await engine.run(id, A.accountId)).toMatchObject({ state: 'skipped', finished: false });
    expect(await engine.finishIfDone(id, A.accountId)).toBe(false);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CANCELED', finishedAt: null });
    expect(sent).toHaveLength(0);
  });

  it('R5: con dos cuentas y el mismo teléfono nada cruza: cada mensaje va al chat de su cuenta, y con la cuenta equivocada no se toca nada', async () => {
    const compartido = `57${suffix.slice(-6)}999999`;
    const a = await people(A, 6, { samePhone: compartido });
    const b = await people(B, 6, { samePhone: compartido });
    const idA = await sendingBroadcast(A, a.ids);
    const idB = await sendingBroadcast(B, b.ids);

    // Pedir una difusión con la cuenta equivocada no reclama, no envía y no cierra nada.
    expect(await engine.claim(idB, A.accountId, 10)).toEqual([]);
    expect(await engine.run(idB, A.accountId)).toMatchObject({ state: 'skipped' });
    expect(await engine.finishIfDone(idB, A.accountId)).toBe(false);
    expect(await statusCounts(idB)).toEqual({ PENDING: 6 });

    await Promise.all([engine.run(idA, A.accountId), engine.run(idB, B.accountId)]);
    expect(await statusCounts(idA)).toEqual({ SENT: 6 });
    expect(await statusCounts(idB)).toEqual({ SENT: 6 });
    expect(await prisma.message.count({ where: { accountId: A.accountId, conversation: { personId: { in: b.ids } } } })).toBe(0);
    expect(await prisma.message.count({ where: { accountId: B.accountId, conversation: { personId: { in: a.ids } } } })).toBe(0);
    const chatsA = await prisma.conversation.findMany({ where: { accountId: A.accountId, personId: { in: a.ids } }, select: { channelId: true } });
    expect(chatsA).toHaveLength(6);
    expect(chatsA.every((c) => c.channelId === A.channelId)).toBe(true);
    expect(await messagesOf(A, idB)).toHaveLength(0);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id: idA } })).toMatchObject({ status: 'FINISHED', sentCount: 6 });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id: idB } })).toMatchObject({ status: 'FINISHED', sentCount: 6 });
  });

  it('R12: solo cierra quien tiene la marca; cerrar dos veces o con otra marca deja un solo cierre y un solo conteo', async () => {
    const { ids } = await people(A, 3);
    const id = await sendingBroadcast(A, ids);
    const [r1, r2] = await claimN(id, A.accountId, 2);
    // r2: otro reclamo (el reloj) se llevó la fila: la marca ya no es la mía.
    await prisma.broadcastRecipient.updateMany({ where: { id: r2.id, accountId: A.accountId }, data: { claimToken: 'de-otro' } });
    expect(await sender.send(ctxOf(A, id), r2)).toBe('LOST');
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r2.id } })).toMatchObject({ status: 'SENDING', claimToken: 'de-otro', sentAt: null });

    expect(await sender.send(ctxOf(A, id), r1)).toBe('SENT');
    // El mismo cierre otra vez (la fila ya no está SENDING): no cambia nada ni suma.
    expect(await sender.send(ctxOf(A, id), r1)).toBe('LOST');
    expect(sent).toHaveLength(1); // el segundo `send` ni llegó al envío: la fila ya estaba cerrada (LOST)
    // Con el chat ya guardado en la fila, lo único que impide el cierre de quien perdió la fila es la marca (el cierre mismo).
    const [r3] = await claimN(id, A.accountId, 1);
    const chat = await inbox.ensureQuietConversation(A.accountId, r3.personId, A.channelId);
    await prisma.broadcastRecipient.updateMany({ where: { id: r3.id, accountId: A.accountId }, data: { conversationId: chat, claimToken: 'de-otro-2' } });
    expect(await sender.send(ctxOf(A, id), { ...r3, conversationId: chat })).toBe('LOST');
    // El mensaje sí salió (la llave `bc:` lo hace único) y el aviso de Meta suma `sent` una vez (T12, R18b); quien perdió la
    // marca no cierra la fila: sigue SENDING y sin mensaje guardado.
    await vi.waitFor(async () => expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).sentCount).toBe(2));
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r3.id } })).toMatchObject({ status: 'SENDING', messageId: null });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ sentCount: 2, pendingCount: 2, failedCount: 0 });
    // Quien sí tiene la marca cierra después: la fila pasa a SENT y los pendientes bajan, pero `sent` no vuelve a sumar.
    expect(await sender.closeStalled(A.accountId, id, { id: r3.id, claimToken: 'de-otro-2' }, { status: 'SENT', messageId: 'm-r3' })).toBe(true);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ sentCount: 2, pendingCount: 1, failedCount: 0 });
  });

  it('R30: la idempotencia es por la llave bc:<fila>: repetir el envío de una fila que vuelve a SENDING no manda otro mensaje ni crea otro', async () => {
    const { ids } = await people(A, 1);
    const id = await sendingBroadcast(A, ids);
    const [row] = await claimN(id, A.accountId, 1);
    expect(await sender.send(ctxOf(A, id), row)).toBe('SENT');
    expect(sent).toHaveLength(1);
    const guardada = await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: row.id } });

    // La fila vuelve a quedar como la dejaría un corte antes del cierre: SENDING, misma marca, chat ya guardado, sin cierre.
    await prisma.broadcastRecipient.updateMany({ where: { id: row.id, accountId: A.accountId }, data: { status: 'SENDING', sentAt: null, messageId: null } });
    const outcome = await sender.send(ctxOf(A, id), { ...row, conversationId: guardada.conversationId });
    expect(outcome).toBe('SENT');
    expect(sent).toHaveLength(1); // el canal no recibió un segundo envío
    expect((await messagesOf(A, id)).filter((m) => m.clientId === `bc:${row.id}`)).toHaveLength(1);
    expect((await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: row.id } })).messageId).toBe(guardada.messageId);
  });

  it('R18b: si Meta ya había puesto sentAt (y sumado sent) antes del cierre, el cierre no suma sent otra vez', async () => {
    const { ids } = await people(A, 1);
    const id = await sendingBroadcast(A, ids);
    const [row] = await engine.claim(id, A.accountId, 1);
    // Lo que haría el contador de estados de Meta (T12): pone la fecha y suma, antes de que el sender cierre.
    await prisma.broadcastRecipient.updateMany({ where: { id: row.id, accountId: A.accountId }, data: { sentAt: new Date() } });
    await prisma.broadcast.updateMany({ where: { id, accountId: A.accountId }, data: { sentCount: { increment: 1 } } });
    expect(await sender.send(ctxOf(A, id), row)).toBe('SENT');
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ sentCount: 1, pendingCount: 0 });
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SENT' });
  });

  it('R30: si el envío responde PENDING (otro sigue en curso) la fila se queda SENDING, sin cerrar ni contar, y la difusión no termina', async () => {
    const { ids } = await people(A, 2);
    const id = await sendingBroadcast(A, ids);
    const espia = vi.spyOn(inbox, 'sendTemplateForBroadcast').mockResolvedValueOnce({ messageId: 'm-en-curso', status: 'PENDING' });
    const result = await engine.run(id, A.accountId);
    espia.mockRestore();
    expect(result.finished).toBe(false);
    expect(await statusCounts(id)).toEqual({ SENDING: 1, SENT: 1 });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SENDING', pendingCount: 1, sentCount: 1, finishedAt: null });
  });

  it('R31: el chat se guarda en la fila ANTES de enviar y un reintento lo reutiliza sin pedir otro', async () => {
    const { ids } = await people(A, 2);
    const id = await sendingBroadcast(A, ids);
    let guardadoAlEnviar: string | null = null;
    sendHook = async (phone) => {
      const persona = await prisma.personIdentifier.findFirstOrThrow({ where: { accountId: A.accountId, value: phone }, select: { personId: true } });
      guardadoAlEnviar = (await prisma.broadcastRecipient.findFirstOrThrow({ where: { broadcastId: id, personId: persona.personId } })).conversationId;
      throw new Error('Meta caído');
    };
    const [primera] = await engine.claim(id, A.accountId, 1);
    await sender.send(ctxOf(A, id), primera);
    expect(guardadoAlEnviar).toBeTruthy();
    const fila = await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: primera.id } });
    expect(fila.conversationId).toBe(guardadoAlEnviar);

    // Reintento con el chat ya guardado: no vuelve a pedir un chat silencioso.
    const espia = vi.spyOn(inbox, 'ensureQuietConversation');
    const [segunda] = await engine.claim(id, A.accountId, 1);
    await prisma.broadcastRecipient.updateMany({ where: { id: segunda.id, accountId: A.accountId }, data: { conversationId: (await inbox.ensureQuietConversation(A.accountId, segunda.personId, A.channelId)) } });
    espia.mockClear();
    sendHook = null;
    await sender.send(ctxOf(A, id), { ...segunda, conversationId: (await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: segunda.id } })).conversationId });
    expect(espia).not.toHaveBeenCalled();
    espia.mockRestore();
  });

  it('R34: el archivo de la cabecera se sube UNA vez por difusión, aunque haya 30 destinatarios y se vuelva a correr el motor', async () => {
    const { ids } = await people(A, 30);
    const id = await sendingBroadcast(A, ids, { templateName: 'conimagen', media: { fileId: 'archivo-de-la-biblioteca' } });
    const espia = vi.spyOn(inbox, 'uploadBroadcastMedia').mockImplementation(async () => {
      uploads.push('subida');
      return { handle: 'MEDIA-HANDLE-1', kind: 'IMAGE', mimeType: 'image/png', fileName: 'promo.png' };
    });
    await engine.run(id, A.accountId);
    await engine.run(id, A.accountId);
    espia.mockRestore();
    expect(uploads).toHaveLength(1);
    expect(await statusCounts(id)).toEqual({ SENT: 30 });
    const adjuntos = await prisma.messageAttachment.findMany({ where: { accountId: A.accountId, message: { clientId: { startsWith: 'bc:' }, conversation: { personId: { in: ids } } } }, select: { providerMediaId: true } });
    expect(adjuntos).toHaveLength(30);
    expect(new Set(adjuntos.map((x) => x.providerMediaId))).toEqual(new Set(['MEDIA-HANDLE-1']));
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).media).toMatchObject({ fileId: 'archivo-de-la-biblioteca', handle: 'MEDIA-HANDLE-1' });
  });

  it('R34: si el archivo ya no existe, nadie recibe: las filas quedan FAILED con ese motivo y la difusión termina', async () => {
    const { ids } = await people(A, 4);
    const id = await sendingBroadcast(A, ids, { templateName: 'conimagen', media: { fileId: 'borrado' } });
    const espia = vi.spyOn(inbox, 'uploadBroadcastMedia').mockRejectedValue(new NotFoundException('Ese archivo ya no está en la biblioteca'));
    await engine.run(id, A.accountId);
    espia.mockRestore();
    expect(sent).toHaveLength(0);
    expect(await statusCounts(id)).toEqual({ FAILED: 4 });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED', failedCount: 4, pendingCount: 0 });
  });

  it('R34: un rechazo definitivo de Meta (4xx) al subir el archivo deja las filas FAILED y la difusión FINISHED', async () => {
    const { ids } = await people(A, 3);
    const id = await sendingBroadcast(A, ids, { templateName: 'conimagen', media: { fileId: 'rechazado' } });
    const espia = vi.spyOn(inbox, 'uploadBroadcastMedia').mockRejectedValue(new MetaApiError('WhatsApp no recibió el archivo', 400));
    await engine.run(id, A.accountId);
    espia.mockRestore();
    expect(sent).toHaveLength(0);
    expect(await statusCounts(id)).toEqual({ FAILED: 3 });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED', failedCount: 3, pendingCount: 0 });
  });

  it('R34: un fallo pasajero al subir (5xx, 429 o red) no cierra nada: se relanza, las filas siguen PENDING y un reintento envía a todos', async () => {
    const { ids } = await people(A, 3);
    const id = await sendingBroadcast(A, ids, { templateName: 'conimagen', media: { fileId: 'pasajero' } });
    for (const e of [new MetaApiError('x', 503), new MetaApiError('x', 429), new MetaApiError('Meta no respondió')]) {
      const espia = vi.spyOn(inbox, 'uploadBroadcastMedia').mockRejectedValue(e);
      await expect(engine.run(id, A.accountId)).rejects.toBe(e);
      espia.mockRestore();
      expect(await statusCounts(id)).toEqual({ PENDING: 3 });
      expect((await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status).toBe('SENDING');
    }
    const ok = vi.spyOn(inbox, 'uploadBroadcastMedia').mockResolvedValue({ handle: 'H-OK', kind: 'IMAGE', mimeType: 'image/png', fileName: 'a.png' });
    await engine.run(id, A.accountId);
    ok.mockRestore();
    expect(await statusCounts(id)).toEqual({ SENT: 3 });
  });

  it('R34: dos trabajos a la vez que suben el archivo dejan un solo identificador y todos los mensajes lo llevan', async () => {
    const { ids } = await people(A, 20);
    const id = await sendingBroadcast(A, ids, { templateName: 'conimagen', media: { fileId: 'carrera' } });
    let n = 0;
    const espia = vi.spyOn(inbox, 'uploadBroadcastMedia').mockImplementation(async () => {
      const mine = ++n;
      await new Promise((r) => setTimeout(r, mine === 1 ? 150 : 10)); // la segunda subida termina antes que la primera
      return { handle: `HANDLE-${mine}`, kind: 'IMAGE', mimeType: 'image/png', fileName: 'p.png' };
    });
    await Promise.all([engine.run(id, A.accountId), engine.run(id, A.accountId)]);
    espia.mockRestore();
    expect(n).toBe(2);
    const guardado = (await prisma.broadcast.findUniqueOrThrow({ where: { id } })).media as { handle: string };
    const adjuntos = await prisma.messageAttachment.findMany({ where: { accountId: A.accountId, message: { clientId: { startsWith: 'bc:' }, conversation: { personId: { in: ids } } } }, select: { providerMediaId: true } });
    expect(adjuntos).toHaveLength(20);
    expect(new Set(adjuntos.map((x) => x.providerMediaId))).toEqual(new Set([guardado.handle]));
    expect(guardado.handle).toBe('HANDLE-2'); // quien escribe primero gana, aunque no sea quien empezó antes
  });

  it('apagado: al parar el servidor las filas reclamadas que no empezaron vuelven a PENDING y al retomar nada sale dos veces', async () => {
    const { ids, phones } = await people(A, 40);
    const id = await sendingBroadcast(A, ids);
    sendDelayMs = 10;
    sendHook = (_phone, n) => { if (n === 8) engine.onModuleDestroy(); };
    const first = await engine.run(id, A.accountId);
    expect(first.state).toBe('stopped');
    const enviadosAntes = sent.length;
    const estados = await statusCounts(id);
    expect(estados.SENDING ?? 0).toBe(0); // ninguna fila queda reclamada sin dueño
    expect(estados.SENT).toBe(enviadosAntes);
    expect((estados.PENDING ?? 0) + (estados.SENT ?? 0)).toBe(40);
    expect(estados.PENDING).toBeGreaterThan(0);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SENDING', sentCount: enviadosAntes, pendingCount: 40 - enviadosAntes });

    (engine as unknown as { stopping: boolean }).stopping = false; // el servidor «vuelve»
    sendHook = null;
    await engine.run(id, A.accountId);
    expect(sent).toHaveLength(40);
    expect(new Set(sent.map((s) => s.phone))).toEqual(new Set(phones));
    expect(await messagesOf(A, id)).toHaveLength(40);
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED', sentCount: 40, pendingCount: 0 });
  }, 60_000);

  it('M31, R35: con 300 difusiones en curso un envío del chat sale en menos de 5 s; el motor nunca pasa de sus envíos a la vez', async () => {
    // 300 difusiones de 3 destinatarios cada una, con 300 personas repartidas (sin choques de candado).
    const { ids } = await people(A, 300);
    const difusiones: string[] = [];
    for (let i = 0; i < 300; i++) difusiones.push(await sendingBroadcast(A, [ids[i], ids[(i + 1) % 300], ids[(i + 2) % 300]]));
    const cliente = (await people(A, 1)).ids[0];
    const chat = await prisma.conversation.create({ data: { accountId: A.accountId, personId: cliente, channelId: A.channelId, status: 'OPEN' } });

    sendDelayMs = 30;
    for (const d of difusiones) await engine.enqueue(d, A.accountId);
    await waitFor(async () => sent.length > 20);

    const t0 = Date.now();
    const mensaje = await inbox.deliver(A.accountId, chat.id, { senderType: 'USER', senderUserId: A.userId, type: 'TEXT', body: 'Hola desde el chat' });
    const chatMs = Date.now() - t0;
    const pendientes = await prisma.broadcastRecipient.count({ where: { accountId: A.accountId, broadcastId: { in: difusiones }, status: { in: ['PENDING', 'SENDING'] } } });
    console.info(`[T10] envío del chat con 300 difusiones en curso: ${chatMs} ms (${pendientes} filas aún por salir)`);

    expect(mensaje.status).toBe('SENT');
    expect(chatMs).toBeLessThan(5000);
    expect(pendientes).toBeGreaterThan(0); // la prueba midió con carga real encima
    expect(peakInFlight).toBeLessThanOrEqual(OPTIONS.sendConcurrency + 1); // +1: el propio envío del chat

    await waitFor(async () => (await prisma.broadcast.count({ where: { id: { in: difusiones }, status: 'FINISHED' } })) === 300, 120_000);
    expect(await prisma.broadcast.aggregate({ where: { id: { in: difusiones } }, _sum: { sentCount: true, pendingCount: true } })).toMatchObject({ _sum: { sentCount: 900, pendingCount: 0 } });
  }, 240_000);

  it('M31: con la cola de difusiones detenida un envío del chat sale sin tocar esa cola (no añade ni toma trabajos), y el trabajo de la difusión espera sin perderse', async () => {
    const { ids } = await people(A, 3);
    const id = await sendingBroadcast(A, ids);
    const cliente = (await people(A, 1)).ids[0];
    const chat = await prisma.conversation.create({ data: { accountId: A.accountId, personId: cliente, channelId: A.channelId, status: 'OPEN' } });
    await queue.pause();
    try {
      await engine.enqueue(id, A.accountId);
      const contar = async () => Object.values(await queue.getJobCounts('paused', 'waiting', 'active', 'delayed', 'completed', 'failed')).reduce((a, b) => a + b, 0);
      const antes = await contar();
      const agregados = vi.spyOn(queue, 'add');
      const t0 = Date.now();
      const mensaje = await inbox.deliver(A.accountId, chat.id, { senderType: 'USER', senderUserId: A.userId, type: 'TEXT', body: 'Con la cola parada' });
      agregados.mockRestore();
      expect(mensaje.status).toBe('SENT');
      // Si el chat usara la cola de difusiones, aquí aparecería un trabajo nuevo (o el envío se quedaría esperando a una cola parada).
      expect(agregados).not.toHaveBeenCalled();
      expect(await contar()).toBe(antes);
      expect(Date.now() - t0).toBeLessThan(5000);
      expect(await statusCounts(id)).toEqual({ PENDING: 3 });
      expect((await queue.getJobCounts('paused', 'waiting')).paused + (await queue.getJobCounts('paused', 'waiting')).waiting).toBeGreaterThanOrEqual(1);
    } finally {
      await queue.resume();
    }
    // Al reanudar, el trabajo guardado se procesa.
    await waitFor(async () => (await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status === 'FINISHED');
  }, 60_000);

  it('R16: encolar la misma difusión dos veces deja un solo trabajo', async () => {
    const { ids } = await people(A, 1);
    const id = await sendingBroadcast(A, ids);
    await queue.pause();
    try {
      await engine.enqueue(id, A.accountId);
      await engine.enqueue(id, A.accountId);
      const jobs = await queue.getJobs(['paused', 'waiting']);
      expect(jobs.filter((j) => j.data.broadcastId === id)).toHaveLength(1);
    } finally {
      await queue.resume();
    }
    await waitFor(async () => (await prisma.broadcast.findUniqueOrThrow({ where: { id } })).status === 'FINISHED');
  }, 60_000);

  // Va al final a propósito: congela la fecha un momento y no debe cruzarse con los trabajos de la cola.
  it('M22: con la fecha congelada en un domingo a las 23:00 (America/Bogota) el motor envía igual: lo que prueba es que no depende del reloj, no que lo consulte', async () => {
    const { ids } = await people(A, 10);
    const id = await sendingBroadcast(A, ids);
    // El PRÓXIMO domingo a las 23:00 en Bogotá (UTC-5), que son las 04:00 UTC del lunes. Se calcula desde hoy porque una
    // fecha fija que ya pasó deja el reloj de la prueba por detrás del de la base y el motor espera hasta agotar el tiempo.
    const domingo = new Date();
    domingo.setUTCHours(4, 0, 0, 0);
    do domingo.setUTCDate(domingo.getUTCDate() + 1);
    while (domingo.getUTCDay() !== 1);
    vi.useFakeTimers({ toFake: ['Date'], now: domingo });
    try {
      const bogota = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', weekday: 'long', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      expect(bogota.find((p) => p.type === 'weekday')?.value).toBe('Sunday');
      expect(bogota.find((p) => p.type === 'hour')?.value).toBe('23');
      await engine.run(id, A.accountId);
    } finally {
      vi.useRealTimers();
    }
    expect(await statusCounts(id)).toEqual({ SENT: 10 });
    expect(await prisma.broadcast.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FINISHED' });
  });

  it('M22: ningún archivo del motor lee el día ni la hora para decidir si envía (estructural)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dir = path.join(import.meta.dirname, '..', 'src', 'modules', 'broadcasts');
    // Incluye el reloj y el ciclo de vida: ahí solo se permiten comparaciones de instante (`scheduledAt`, edades en milisegundos),
    // nunca el día de la semana ni la hora del día.
    const archivos = ['engine.service.ts', 'sender.service.ts', 'engine.processor.ts', 'engine.limits.ts', 'engine.constants.ts', 'clock.service.ts', 'lifecycle.service.ts'];
    const prohibido = /getDay\(|getHours\(|getUTCDay\(|getUTCHours\(|getMinutes\(|toLocale\w*\(|DateTimeFormat|timeZone|getTimezoneOffset|weekday|dayjs|luxon|date-fns|isHoliday|business[- ]?hours/i;
    for (const f of archivos) {
      const texto = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(texto, `${f} no debe leer día ni hora`).not.toMatch(prohibido);
    }
  });

  function ctxOf(fx: Fx, broadcastId: string): SendContext {
    return { accountId: fx.accountId, broadcast: { id: broadcastId, name: 'Promo Secreta', channelId: fx.channelId, templateName: 'saludo', templateLanguage: 'es' } };
  }
});

export type { ClaimedRow };
