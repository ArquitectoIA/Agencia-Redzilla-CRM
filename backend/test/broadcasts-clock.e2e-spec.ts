/**
 * El reloj de difusiones (plan difusiones T11: M23, M25, M26, M29; R6, R7, R9, R10, R12, R15, R16, R32) contra la base y el
 * Redis reales, con el reloj controlado: `runDue(ahora, { accountIds })` recibe la hora y las cuentas de la prueba, y el
 * programador automático del proceso se detiene. Solo Meta va fingido (canal simulado, `ChannelsService.send` espiado).
 * Crea cuentas propias con sufijo único y al terminar borra SOLO esas por id; la cola usa un nombre propio.
 */
import 'dotenv/config';

const queueName = vi.hoisted(() => {
  const name = `broadcasts-clock-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  process.env.BROADCASTS_QUEUE_NAME = name;
  return name;
});

import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { BroadcastClockService, STALLED_AFTER_MS } from '../src/modules/broadcasts/clock.service.js';
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';
import { BroadcastEngineService } from '../src/modules/broadcasts/engine.service.js';
import { BroadcastSenderService, REASON } from '../src/modules/broadcasts/sender.service.js';
import { BROADCAST_ENGINE_OPTIONS, type EngineOptions } from '../src/modules/broadcasts/engine.constants.js';
import { ChannelsService } from '../src/modules/channels/channels.service.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';

const OPTIONS: EngineOptions = { claimSize: 10, sendConcurrency: 6, sendsPerSecond: 5000 };
const MIN = 60_000;

interface Fx {
  accountId: string;
  ownerId: string;
  advisorId: string;
  channelId: string;
}

describe('Reloj de difusiones (T11, e2e)', () => {
  let nest: Awaited<ReturnType<ReturnType<typeof Test.createTestingModule>['compile']>> & { init(): Promise<unknown>; close(): Promise<void> };
  let prisma: PrismaService;
  let clock: BroadcastClockService;
  let engine: BroadcastEngineService;
  let sender: BroadcastSenderService;
  let lifecycle: BroadcastLifecycleService;
  let inbox: InboxService;
  let queue: Queue;
  let A: Fx;
  let B: Fx;
  let C: Fx;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  let counter = 0;
  const sent: { phone: string }[] = [];
  const allPhones: string[] = [];
  const logged: string[] = [];

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Reloj ${label}`, slug: `reloj-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const mk = async (tag: string, role: 'OWNER' | 'ADVISOR') => {
      const user = await prisma.user.create({ data: { email: `reloj-${label}-${tag}-${suffix}@redzilla.test`, name: `Usuario ${tag}`, passwordHash: template.passwordHash } });
      userIds.push(user.id);
      await prisma.membership.create({ data: { accountId, userId: user.id, role, canSendBroadcasts: true } });
      return user.id;
    };
    const ownerId = await mk('owner', 'OWNER');
    const advisorId = await mk('adv', 'ADVISOR');
    const channel = await prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name: 'uno', externalId: `reloj-${label}-${suffix}`, settings: { simulated: true } } });
    await prisma.messageTemplate.create({ data: { accountId, name: 'saludo', language: 'es', body: 'Hola {{1}}', components: [{ type: 'BODY', text: 'Hola {{1}}' }] } as never });
    await prisma.messageTemplate.create({ data: { accountId, name: 'sinaprobar', language: 'es', body: 'Hola {{1}}', status: 'PENDING', components: [{ type: 'BODY', text: 'Hola {{1}}' }] } as never });
    await prisma.messageTemplate.create({ data: { accountId, name: 'conimagen', language: 'es', body: 'Mira {{1}}', components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Mira {{1}}' }] } as never });
    return { accountId, ownerId, advisorId, channelId: channel.id };
  }

  async function people(fx: Fx, n: number, o: { ownerId?: string } = {}) {
    const ids = Array.from({ length: n }, () => randomUUID());
    const phones = ids.map(() => `57${suffix.slice(-6)}${String(++counter).padStart(8, '0')}`);
    allPhones.push(...phones);
    await prisma.person.createMany({ data: ids.map((id) => ({ id, accountId: fx.accountId, name: 'Ana Pérez', ...(o.ownerId ? { ownerId: o.ownerId } : {}) })) });
    await prisma.personIdentifier.createMany({ data: ids.map((id, k) => ({ accountId: fx.accountId, personId: id, type: 'PHONE' as const, value: phones[k] })) });
    return { ids, phones };
  }

  const base = (fx: Fx, over: Partial<Prisma.BroadcastUncheckedCreateInput> = {}): Prisma.BroadcastUncheckedCreateInput => ({
    accountId: fx.accountId, name: 'Promo Secreta', channelId: fx.channelId, templateName: 'saludo', templateLanguage: 'es',
    variables: { 'body.1': { kind: 'TEXT', text: 'Ana' } }, audience: { all: true }, status: 'SCHEDULED', createdById: fx.ownerId,
    consentById: fx.ownerId, consentAt: new Date(), ...over,
  });

  /** Una programada con su hora ya fijada. `at` es una hora lejana de la real para que ningún otro reloj del proceso la toque. */
  const scheduled = (fx: Fx, at: Date, over: Partial<Prisma.BroadcastUncheckedCreateInput> = {}) =>
    prisma.broadcast.create({ data: base(fx, { scheduledAt: at, ...over }) }).then((b) => b.id);

  /** Una difusión `SENDING` con una fila `PENDING` por persona. */
  async function sendingBroadcast(fx: Fx, personIds: string[], over: Partial<Prisma.BroadcastUncheckedCreateInput> = {}) {
    const b = await prisma.broadcast.create({ data: base(fx, { status: 'SENDING', startedAt: new Date(), recipientsCount: personIds.length, pendingCount: personIds.length, ...over }) });
    await prisma.broadcastRecipient.createMany({ data: personIds.map((personId) => ({ accountId: fx.accountId, broadcastId: b.id, personId, values: { 'body.1': 'Ana' } })) });
    return b.id;
  }

  /** Una fila ya reclamada en `claimedAt` por un trabajo que murió. */
  async function stall(broadcastId: string, personId: string, claimedAt: Date, token = 'viejo') {
    const found = await prisma.broadcastRecipient.findFirstOrThrow({ where: { broadcastId, personId } });
    await prisma.broadcastRecipient.update({ where: { id: found.id }, data: { status: 'SENDING', claimToken: token, claimedAt } });
    return found.id;
  }

  async function messageFor(fx: Fx, rowId: string, personId: string, data: { status: 'PENDING' | 'SENT' | 'FAILED' | 'DELIVERED'; externalId?: string; errorCode?: number; error?: string }) {
    const conversationId = await inbox.ensureQuietConversation(fx.accountId, personId, fx.channelId);
    await prisma.broadcastRecipient.update({ where: { id: rowId }, data: { conversationId } });
    return prisma.message.create({ data: { accountId: fx.accountId, conversationId, direction: 'OUTBOUND', senderType: 'SYSTEM', type: 'TEMPLATE', body: 'Hola', clientId: `bc:${rowId}`, ...data } });
  }

  const statusCounts = async (broadcastId: string) => {
    const groups = await prisma.broadcastRecipient.groupBy({ by: ['status'], where: { broadcastId }, _count: true });
    return Object.fromEntries(groups.map((g) => [g.status, g._count])) as Partial<Record<string, number>>;
  };
  const row = (id: string) => prisma.broadcast.findUniqueOrThrow({ where: { id } });
  const audits = (id: string) => prisma.auditLog.findMany({ where: { entity: 'Broadcast', entityId: id }, orderBy: { createdAt: 'asc' } });
  async function waitFor<T>(fn: () => Promise<T | false | undefined>, ms = 60_000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('Se agotó la espera');
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  /** Una vuelta del reloj solo sobre las cuentas de la prueba. */
  const tick = (now: Date, fx: Fx[] = [A, B]) => clock.runDue(now, { accountIds: fx.map((f) => f.accountId) });
  // 12 h: lejos de la hora real (ningún reloj del servidor la alcanza) pero a menos de 24 h, el tope de edad de las difusiones en curso.
  const FAR = () => new Date(Date.now() + 12 * 60 * MIN);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(BROADCAST_ENGINE_OPTIONS).useValue(OPTIONS).compile();
    nest = moduleRef.createNestApplication() as never;
    await nest.init();
    const app = nest as unknown as { get<T>(t: unknown): T };
    // El programador automático del proceso se apaga: aquí el reloj lo mueve la prueba.
    const registry = app.get<SchedulerRegistry>(SchedulerRegistry);
    for (const job of registry.getCronJobs().values()) void job.stop();
    prisma = app.get(PrismaService);
    clock = app.get(BroadcastClockService);
    engine = app.get(BroadcastEngineService);
    sender = app.get(BroadcastSenderService);
    lifecycle = app.get(BroadcastLifecycleService);
    inbox = app.get(InboxService);
    queue = app.get<Queue>(getQueueToken(queueName));
    const channels = app.get(ChannelsService);
    const realSend = channels.send.bind(channels);
    vi.spyOn(channels, 'send').mockImplementation(async (channel, target, message) => {
      // Solo cuentan los envíos a las personas de ESTE archivo: la cola de mensajes entrantes del chat la comparten todos los
      // procesos (y otras corridas), y un trabajo ajeno puede acabar enviando por este proceso.
      if (allPhones.includes(target.recipient)) sent.push({ phone: target.recipient });
      return realSend(channel, target, message);
    });
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => { logged.push(args.map(String).join(' ')); });
    }
    A = await makeAccount('a');
    B = await makeAccount('b');
    C = await makeAccount('c');
  }, 90_000);

  afterAll(async () => {
    await queue.resume().catch(() => undefined);
    await queue.obliterate({ force: true }).catch(() => undefined);
    await prisma.auditLog.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await nest.close();
  }, 120_000);

  let huerfana = '';
  beforeEach(() => { sent.length = 0; });

  // C2: lo que una prueba deje programado (con hora lejana) se cancela al terminar; si no, la vuelta con hora lejana de otra
  // prueba (misma cuenta, `tick(at)`) lo dispararía y le sumaría envíos y filas que no son suyos.
  afterEach(async () => {
    await prisma.broadcast.updateMany({ where: { accountId: { in: accountIds }, status: 'SCHEDULED' }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
  });


  // ───────────── Aislamiento entre pruebas (C2) ─────────────

  it('C2 (a): una prueba que deja una programada sin cerrar...', async () => {
    await people(A, 2);
    huerfana = await scheduled(A, FAR());
    expect((await row(huerfana)).status).toBe('SCHEDULED');
  });

  it('C2 (b): ...no hace que la vuelta con hora lejana de la SIGUIENTE prueba la dispare', async () => {
    await tick(new Date(Date.now() + 13 * 60 * MIN), [A]); // pasada la hora de la huérfana
    expect(await row(huerfana)).toMatchObject({ status: 'CANCELED', recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: huerfana } })).toBe(0);
  });

  // ───────────── Programadas ─────────────

  it('M23, M26: antes de la hora no sale nada; a la hora sale con la audiencia de ESE momento y queda auditado sin teléfonos', async () => {
    const first = await people(A, 4);
    const at = FAR();
    const id = await scheduled(A, at);
    await tick(new Date(at.getTime() - MIN));
    expect(await row(id)).toMatchObject({ status: 'SCHEDULED', recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    expect(sent).toHaveLength(0);

    const late = await people(A, 2); // entra entre que se programó y su hora
    await prisma.person.update({ where: { id: first.ids[0] }, data: { optedOutAt: new Date() } }); // y otra se da de baja
    await tick(at);
    const started = await row(id);
    expect(started.recipientsCount).toBeGreaterThanOrEqual(5);
    await waitFor(async () => (await row(id)).status === 'FINISHED');
    const done = await row(id);
    expect(done).toMatchObject({ pendingCount: 0, excluded: { OPTED_OUT: 1 } });
    expect(done.sentCount).toBe(done.recipientsCount);
    const phones = new Set(sent.map((s) => s.phone));
    for (const p of [...first.phones.slice(1), ...late.phones]) expect(phones.has(p)).toBe(true);
    expect(phones.has(first.phones[0])).toBe(false);
    const log = await audits(id);
    const arranque = log.find((l) => l.action === 'broadcast.started');
    expect(arranque).toMatchObject({ accountId: A.accountId, actorId: A.ownerId, diff: { recipients: done.recipientsCount, excluded: { OPTED_OUT: 1 }, automatic: true } });
    expect(JSON.stringify(log)).not.toMatch(/57\d{10}/);
    expect(JSON.stringify(log)).not.toContain('Ana');
  }, 90_000);

  it('M25: una programada cancelada antes de su hora no sale ni crea filas', async () => {
    await people(A, 3);
    const at = FAR();
    const id = await scheduled(A, at);
    await prisma.broadcast.update({ where: { id }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
    await tick(at);
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: 'MANUAL', recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    expect(await audits(id)).toHaveLength(0);
  });

  it('R7: sin la casilla guardada (quién y cuándo) no arranca, aunque llegue su hora', async () => {
    await people(A, 2);
    const at = FAR();
    const sinFecha = await scheduled(A, at, { consentAt: null });
    const sinQuien = await scheduled(A, at, { consentById: null });
    await tick(at);
    for (const id of [sinFecha, sinQuien]) {
      expect(await row(id)).toMatchObject({ status: 'SCHEDULED', recipientsCount: 0 });
      expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    }
    await prisma.broadcast.updateMany({ where: { id: { in: [sinFecha, sinQuien] } }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
  });

  it.each([
    ['plantilla no aprobada', { templateName: 'sinaprobar' }, 'TEMPLATE'],
    ['plantilla que ya no existe', { templateName: 'borrada' }, 'TEMPLATE'],
  ] as const)('M29: %s → CANCELED con motivo %s, cero filas y cero mensajes, auditado', async (_n, over, reason) => {
    await people(A, 3);
    const at = FAR();
    const id = await scheduled(A, at, over);
    await tick(at);
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: reason, recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    expect(sent).toHaveLength(0);
    expect(await audits(id)).toMatchObject([{ action: 'broadcast.canceled', actorId: null, diff: { previousStatus: 'SCHEDULED', automatic: true, reason } }]);
  });

  it('M29: canal desconectado → CANCELED con motivo CHANNEL; una vez cancelada no vuelve a arrancar aunque el canal se reconecte', async () => {
    await people(A, 3);
    const at = FAR();
    const id = await scheduled(A, at);
    await prisma.channelConnection.update({ where: { id: A.channelId }, data: { status: 'DISCONNECTED' } });
    try {
      await tick(at);
    } finally {
      await prisma.channelConnection.update({ where: { id: A.channelId }, data: { status: 'CONNECTED' } });
    }
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: 'CHANNEL', recipientsCount: 0 });
    await tick(new Date(at.getTime() + 5 * MIN));
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: 'CHANNEL' });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it('archivo de la cabecera o carga borrados → CANCELED sin quedarse SCHEDULED reintentando; sin motivo del enum, con motivo en la auditoría', async () => {
    await people(A, 2);
    const at = FAR();
    const sinArchivo = await scheduled(A, at, { templateName: 'conimagen', media: { fileId: 'borrado' } });
    const sinCarga = await scheduled(A, at, { audience: { importId: 'carga-que-ya-no-existe' } });
    await tick(at);
    for (const id of [sinArchivo, sinCarga]) {
      expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: null, recipientsCount: 0 });
      expect((await audits(id))[0]).toMatchObject({ action: 'broadcast.canceled', diff: { reason: 'NOT_READY', automatic: true } });
    }
    await tick(new Date(at.getTime() + MIN)); // otra vuelta: no hay nada que reintentar
    expect(await audits(sinArchivo)).toHaveLength(1);
  });

  it('R9: si quien la creó perdió el permiso o dejó la cuenta → CANCELED con PERMISSION y cero filas', async () => {
    await people(A, 3, { ownerId: A.advisorId });
    const at = FAR();
    const id = await scheduled(A, at, { createdById: A.advisorId, consentById: A.advisorId });
    const membership = await prisma.membership.findFirstOrThrow({ where: { accountId: A.accountId, userId: A.advisorId } });
    try {
      await prisma.membership.update({ where: { id: membership.id }, data: { canSendBroadcasts: false } });
      await tick(at);
    } finally {
      await prisma.membership.update({ where: { id: membership.id }, data: { canSendBroadcasts: true } });
    }
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: 'PERMISSION', recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    expect(await audits(id)).toMatchObject([{ action: 'broadcast.canceled', diff: { reason: 'PERMISSION' } }]);
  });

  it('R39: la programada de un asesor solo alcanza los contactos de ese asesor', async () => {
    const mine = await people(C, 3, { ownerId: C.advisorId });
    await people(C, 4); // sin responsable
    await people(C, 2, { ownerId: C.ownerId });
    const at = FAR();
    const id = await scheduled(C, at, { createdById: C.advisorId, consentById: C.advisorId });
    await tick(at, [C]);
    await waitFor(async () => (await row(id)).status === 'FINISHED');
    expect(await row(id)).toMatchObject({ recipientsCount: 3, sentCount: 3 });
    expect(new Set(sent.map((s) => s.phone))).toEqual(new Set(mine.phones));
  }, 60_000);

  it('audiencia vacía a la hora → CANCELED sin motivo del enum (EMPTY_AUDIENCE en la auditoría) y sin filas', async () => {
    const at = FAR();
    const id = await scheduled(B, at, { audience: { all: true } }); // la cuenta B no tiene a nadie
    await tick(at, [B]);
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: null, recipientsCount: 0 });
    expect(await audits(id)).toMatchObject([{ action: 'broadcast.canceled', diff: { reason: 'EMPTY_AUDIENCE', automatic: true } }]);
  });

  it('tope de edad: una difusión SENDING con filas PENDING que lleva más de 24 h pasa sus pendientes a FAILED con motivo fijo y se cierra; antes de las 24 h se vuelve a encolar', async () => {
    const { ids } = await people(A, 3);
    const young = await sendingBroadcast(A, ids, { startedAt: new Date(Date.now() - 23 * 60 * MIN) });
    const old = await sendingBroadcast(A, ids, { startedAt: new Date(Date.now() - 25 * 60 * MIN) });
    const spy = vi.spyOn(engine, 'enqueue').mockResolvedValue(undefined as never);
    try {
      await tick(new Date(), [A]);
    } finally {
      spy.mockRestore();
    }
    expect(await row(young)).toMatchObject({ status: 'SENDING', pendingCount: 3, failedCount: 0 });
    expect(await statusCounts(young)).toEqual({ PENDING: 3 });
    expect(await row(old)).toMatchObject({ status: 'FINISHED', pendingCount: 0, failedCount: 3, sentCount: 0 });
    expect(await statusCounts(old)).toEqual({ FAILED: 3 });
    expect((await prisma.broadcastRecipient.findMany({ where: { broadcastId: old } })).every((r) => r.reason === REASON.SEND_FAILED && r.failedAt)).toBe(true);
    await prisma.broadcast.update({ where: { id: young }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
  });

  it('A1: el tope de 24 h mide el avance: una difusión de 30 h que sigue avanzando NO se toca; una de 30 h sin ninguna fila que avanzara en 24 h sí se cierra', async () => {
    const { ids } = await people(A, 3);
    const HORA = 60 * MIN;
    const antes = (h: number) => new Date(Date.now() - h * HORA);
    const sana = await sendingBroadcast(A, ids, { startedAt: antes(30) });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: sana, personId: ids[0] }, data: { status: 'SENT', sentAt: antes(1) } }); // salió hace 1 h
    await prisma.broadcast.update({ where: { id: sana }, data: { sentCount: 1, pendingCount: 2 } });
    const parada = await sendingBroadcast(A, ids, { startedAt: antes(30) });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: parada, personId: ids[0] }, data: { status: 'SENT', sentAt: antes(26) } }); // la última salida fue hace 26 h
    await prisma.broadcast.update({ where: { id: parada }, data: { sentCount: 1, pendingCount: 2 } });
    const spy = vi.spyOn(engine, 'enqueue').mockResolvedValue(undefined as never);
    try {
      await tick(new Date(), [A]);
    } finally {
      spy.mockRestore();
    }
    expect(await row(sana)).toMatchObject({ status: 'SENDING', pendingCount: 2, failedCount: 0 });
    expect(await statusCounts(sana)).toEqual({ SENT: 1, PENDING: 2 });
    expect(await row(parada)).toMatchObject({ status: 'FINISHED', pendingCount: 0, failedCount: 2, sentCount: 1 });
    expect(await statusCounts(parada)).toEqual({ SENT: 1, FAILED: 2 });
    await prisma.broadcast.update({ where: { id: sana }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: sana, status: 'PENDING' }, data: { status: 'CANCELED' } });
  });

  it('A1: la fila colgada sin mensaje de una difusión de 30 h vuelve a PENDING si la difusión avanza, y se cierra FAILED si no avanzó en 24 h', async () => {
    const { ids } = await people(A, 2);
    const HORA = 60 * MIN;
    const antes = (h: number) => new Date(Date.now() - h * HORA);
    const avanza = await sendingBroadcast(A, ids, { startedAt: antes(30) });
    const colgadaA = await stall(avanza, ids[0], antes(26));
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: avanza, personId: ids[1] }, data: { status: 'SENT', sentAt: antes(1) } });
    const quieta = await sendingBroadcast(A, ids.slice(0, 1), { startedAt: antes(30) });
    const colgadaQ = await stall(quieta, ids[0], antes(26));
    const spy = vi.spyOn(engine, 'enqueue').mockResolvedValue(undefined as never);
    try {
      await tick(new Date(), [A]);
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: colgadaA } })).toMatchObject({ status: 'PENDING', claimToken: null });
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: colgadaQ } })).toMatchObject({ status: 'FAILED', reason: REASON.SEND_FAILED });
    expect(await row(quieta)).toMatchObject({ status: 'FINISHED', failedCount: 1, pendingCount: 0 });
    await prisma.broadcast.update({ where: { id: avanza }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: avanza, status: 'PENDING' }, data: { status: 'CANCELED' } });
  });

  it('A1: reclamar no es avanzar: una difusión de 30 h cuya única actividad son reclamos recientes de filas que no salen se cierra (FAILED «no se pudo enviar», FINISHED); con un envío de hace 1 h no se toca', async () => {
    const { ids } = await people(A, 3);
    const HORA = 60 * MIN;
    const antes = (h: number) => new Date(Date.now() - h * HORA);
    // Envenenada (a): una sola fila colgada sin mensaje, reclamada hace 11 min (se reclama y se devuelve sin parar).
    const colgadaSola = await sendingBroadcast(A, ids.slice(0, 1), { startedAt: antes(30) });
    const colgada = await stall(colgadaSola, ids[0], new Date(Date.now() - 11 * MIN));
    // Envenenada (b): dos filas pendientes con reclamo reciente y nada enviado ni fallido.
    const pendientes = await sendingBroadcast(A, ids.slice(0, 2), { startedAt: antes(30) });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: pendientes }, data: { claimedAt: new Date(Date.now() - 2 * MIN) } });
    // Sana: igual que (a) pero con un envío de hace 1 h.
    const sana = await sendingBroadcast(A, ids, { startedAt: antes(30) });
    await stall(sana, ids[0], new Date(Date.now() - 11 * MIN));
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: sana, personId: ids[1] }, data: { claimedAt: new Date(Date.now() - 2 * MIN) } });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: sana, personId: ids[2] }, data: { status: 'SENT', sentAt: antes(1) } });
    const spy = vi.spyOn(engine, 'enqueue').mockResolvedValue(undefined as never);
    try {
      await tick(new Date(), [A]);
    } finally {
      spy.mockRestore();
    }
    expect(await row(colgadaSola)).toMatchObject({ status: 'FINISHED', pendingCount: 0, failedCount: 1 });
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: colgada } })).toMatchObject({ status: 'FAILED', reason: REASON.SEND_FAILED });
    expect(await row(pendientes)).toMatchObject({ status: 'FINISHED', pendingCount: 0, failedCount: 2 });
    expect(await statusCounts(pendientes)).toEqual({ FAILED: 2 });
    expect((await prisma.broadcastRecipient.findMany({ where: { broadcastId: pendientes } })).every((r) => r.reason === REASON.SEND_FAILED)).toBe(true);
    expect(await row(sana)).toMatchObject({ status: 'SENDING', failedCount: 0 });
    expect(await statusCounts(sana)).toEqual({ SENT: 1, PENDING: 2 });
    await prisma.broadcast.update({ where: { id: sana }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: sana, status: { in: ['PENDING', 'SENDING'] } }, data: { status: 'CANCELED' } });
  });

  it('A1: varias filas envenenadas (2 colgadas sin mensaje + 1 pendiente) en una difusión de 30 h se cierran TODAS en una sola vuelta, con contadores correctos', async () => {
    const { ids } = await people(A, 3);
    const id = await sendingBroadcast(A, ids, { startedAt: new Date(Date.now() - 30 * 60 * MIN) });
    await stall(id, ids[0], new Date(Date.now() - 11 * MIN));
    await stall(id, ids[1], new Date(Date.now() - 12 * MIN));
    const spy = vi.spyOn(engine, 'enqueue').mockResolvedValue(undefined as never);
    try {
      await tick(new Date(), [A]);
    } finally {
      spy.mockRestore();
    }
    expect(await statusCounts(id)).toEqual({ FAILED: 3 });
    expect(await row(id)).toMatchObject({ status: 'FINISHED', pendingCount: 0, failedCount: 3, sentCount: 0 });
    expect((await prisma.broadcastRecipient.findMany({ where: { broadcastId: id } })).every((r) => r.reason === REASON.SEND_FAILED && r.failedAt)).toBe(true);
  });

  it('A1: con una fila SENDING reciente (menos de 10 min, puede haber un envío en vuelo) la difusión se cierra en la vuelta siguiente al pasar los 10 min, no 24 h después', async () => {
    const { ids } = await people(A, 3);
    const id = await sendingBroadcast(A, ids, { startedAt: new Date(Date.now() - 30 * 60 * MIN) });
    await stall(id, ids[0], new Date(Date.now() - 11 * MIN));
    const reciente = await stall(id, ids[1], new Date(Date.now() - 2 * MIN), 'reciente');
    const spy = vi.spyOn(engine, 'enqueue').mockResolvedValue(undefined as never);
    try {
      await tick(new Date(), [A]);
      expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: reciente } })).toMatchObject({ status: 'SENDING', claimToken: 'reciente' }); // no se toca
      expect(await row(id)).toMatchObject({ status: 'SENDING', pendingCount: 1, failedCount: 2 });
      await tick(new Date(Date.now() + 10 * MIN), [A]);
    } finally {
      spy.mockRestore();
    }
    expect(await statusCounts(id)).toEqual({ FAILED: 3 });
    expect(await row(id)).toMatchObject({ status: 'FINISHED', pendingCount: 0, failedCount: 3 });
  });

  it('varios procesos: dos relojes a la vez arrancan una sola vez (unas filas, un solo arranque auditado)', async () => {
    await people(A, 30);
    const at = FAR();
    const id = await scheduled(A, at);
    await Promise.all([tick(at, [A]), tick(at, [A]), tick(at, [A])]);
    const total = await prisma.broadcastRecipient.count({ where: { broadcastId: id } });
    expect(total).toBe((await row(id)).recipientsCount);
    expect(new Set((await prisma.broadcastRecipient.findMany({ where: { broadcastId: id }, select: { personId: true } })).map((r) => r.personId)).size).toBe(total);
    await waitFor(async () => (await row(id)).status === 'FINISHED');
    expect((await audits(id)).filter((l) => l.action === 'broadcast.started')).toHaveLength(1);
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: 'SENT' } })).toBe(total);
  }, 90_000);

  it('varios procesos: dos relojes a la vez cancelan una sola vez (una auditoría)', async () => {
    const at = FAR();
    const id = await scheduled(A, at, { templateName: 'sinaprobar' });
    await Promise.all([tick(at, [A]), tick(at, [A]), tick(at, [A])]);
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: 'TEMPLATE' });
    expect((await audits(id)).filter((l) => l.action === 'broadcast.canceled')).toHaveLength(1);
  });

  it('R10: si la cancelan a mano justo antes (la actualización condicionada pierde) el reloj no la pisa ni audita', async () => {
    const at = FAR();
    const id = await scheduled(A, at, { templateName: 'sinaprobar' });
    // El reloj ya leyó la difusión como SCHEDULED; entre tanto, la cancelan a mano.
    const espia = vi.spyOn(lifecycle, 'launchScheduled').mockImplementationOnce(async () => {
      await prisma.broadcast.update({ where: { id }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
      return { state: 'not_ready', cause: 'TEMPLATE', missing: [] };
    });
    await tick(at, [A]);
    espia.mockRestore();
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: 'MANUAL' });
    expect(await audits(id)).toHaveLength(0);
  });

  it('R10: una programada cancelada justo después de que el reloj la leyó no arranca ni crea filas (el arranque exige seguir SCHEDULED)', async () => {
    await people(A, 3);
    const at = FAR();
    const id = await scheduled(A, at);
    const real = lifecycle.launchScheduled.bind(lifecycle);
    const espia = vi.spyOn(lifecycle, 'launchScheduled').mockImplementationOnce(async (...args) => {
      await prisma.broadcast.update({ where: { id }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
      return real(...args);
    });
    await tick(at, [A]);
    espia.mockRestore();
    expect(await row(id)).toMatchObject({ status: 'CANCELED', cancelReason: 'MANUAL', recipientsCount: 0 });
    expect(await prisma.broadcastRecipient.count({ where: { broadcastId: id } })).toBe(0);
    expect(await audits(id)).toHaveLength(0);
  });

  // ───────────── Filas colgadas ─────────────

  it('R10, R12: una fila SENDING de menos de 10 minutos no se toca; de más de 10, sí', async () => {
    const { ids } = await people(A, 2);
    const id = await sendingBroadcast(A, ids);
    const now = new Date(Date.now() + 60 * MIN);
    const reciente = await stall(id, ids[0], new Date(now.getTime() - (STALLED_AFTER_MS - MIN)));
    const vieja = await stall(id, ids[1], new Date(now.getTime() - (STALLED_AFTER_MS + MIN)));
    await messageFor(A, reciente, ids[0], { status: 'SENT', externalId: `wamid-${randomUUID()}` });
    await messageFor(A, vieja, ids[1], { status: 'SENT', externalId: `wamid-${randomUUID()}` });
    await tick(now, [A]);
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: reciente } })).toMatchObject({ status: 'SENDING', claimToken: 'viejo' });
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: vieja } })).toMatchObject({ status: 'SENT' });
    expect(await row(id)).toMatchObject({ status: 'SENDING', sentCount: 1, pendingCount: 1 });
  });

  it('M23: fila colgada con mensaje aceptado por Meta → SENT (un solo conteo); con mensaje fallido → FAILED con motivo fijo y código; la difusión termina', async () => {
    const { ids } = await people(A, 2);
    const id = await sendingBroadcast(A, ids);
    const now = new Date(Date.now() + 60 * MIN);
    const old = new Date(now.getTime() - 20 * MIN);
    const r1 = await stall(id, ids[0], old);
    const r2 = await stall(id, ids[1], old);
    const m1 = await messageFor(A, r1, ids[0], { status: 'DELIVERED', externalId: `wamid-${randomUUID()}` });
    await messageFor(A, r2, ids[1], { status: 'FAILED', errorCode: 131026, error: '(#131026) Message undeliverable +573001112233' });
    await tick(now, [A]);
    await tick(now, [A]); // una segunda vuelta no cambia nada
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r1 } })).toMatchObject({ status: 'SENT', messageId: m1.id });
    const fallida = await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r2 } });
    expect(fallida).toMatchObject({ status: 'FAILED', reason: REASON.REJECTED_BY_WHATSAPP, metaCode: 131026 });
    expect(JSON.stringify(fallida)).not.toContain('undeliverable');
    expect(await row(id)).toMatchObject({ status: 'FINISHED', sentCount: 1, failedCount: 1, pendingCount: 0 });
    expect(sent).toHaveLength(0);
  });

  it('B2: fila colgada cuyo mensaje sigue PENDING pero ya trae el identificador de Meta (la aceptó) → SENT con ese mensaje; ni «sin confirmar» ni reenvío', async () => {
    const { ids } = await people(A, 1);
    const id = await sendingBroadcast(A, ids);
    const now = new Date(Date.now() + 60 * MIN);
    const r = await stall(id, ids[0], new Date(now.getTime() - 20 * MIN));
    const m = await messageFor(A, r, ids[0], { status: 'PENDING', externalId: `wamid-${randomUUID()}` });
    await tick(now, [A]);
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r } })).toMatchObject({ status: 'SENT', messageId: m.id, reason: null });
    expect(await prisma.message.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ status: 'PENDING', error: null }); // el mensaje no se tocó
    expect(await row(id)).toMatchObject({ status: 'FINISHED', sentCount: 1, failedCount: 0, pendingCount: 0 });
    expect(sent).toHaveLength(0);
  });

  it('R32: fila colgada con mensaje a medias (PENDING sin id de Meta) → FAILED «sin confirmar», el mensaje también FAILED y NO se reenvía', async () => {
    const { ids } = await people(A, 1);
    const id = await sendingBroadcast(A, ids);
    const now = new Date(Date.now() + 60 * MIN);
    const r = await stall(id, ids[0], new Date(now.getTime() - 20 * MIN));
    const m = await messageFor(A, r, ids[0], { status: 'PENDING' });
    await tick(now, [A]);
    await tick(now, [A]);
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r } })).toMatchObject({ status: 'FAILED', reason: REASON.UNCONFIRMED, messageId: m.id });
    expect(await prisma.message.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ status: 'FAILED', externalId: null, error: REASON.UNCONFIRMED });
    expect(await row(id)).toMatchObject({ status: 'FINISHED', failedCount: 1, sentCount: 0, pendingCount: 0 });
    await new Promise((r2) => setTimeout(r2, 500));
    expect(sent).toHaveLength(0); // nada se reenvió
    expect(await prisma.message.count({ where: { accountId: A.accountId, clientId: `bc:${r}` } })).toBe(1);
  });

  it('R32: el mensaje a medias solo pasa a FAILED si sigue PENDING sin id de Meta (cambio condicionado) y de la cuenta', async () => {
    const { ids } = await people(A, 1);
    const id = await sendingBroadcast(A, ids);
    const r = await stall(id, ids[0], new Date(Date.now() - MIN));
    const m = await messageFor(A, r, ids[0], { status: 'SENT', externalId: `wamid-${randomUUID()}` });
    expect(await inbox.failUnconfirmedBroadcastMessage(A.accountId, m.id, REASON.UNCONFIRMED)).toBe(false);
    expect((await prisma.message.findUniqueOrThrow({ where: { id: m.id } })).status).toBe('SENT');
    expect(await inbox.failUnconfirmedBroadcastMessage(B.accountId, m.id, 'x')).toBe(false);
  });

  it('M23, R12: fila colgada sin mensaje → vuelve a PENDING y sale UNA sola vez; los contadores no se rompen', async () => {
    const { ids, phones } = await people(A, 3);
    const id = await sendingBroadcast(A, ids);
    const now = new Date(Date.now() + 60 * MIN);
    const r = await stall(id, ids[0], new Date(now.getTime() - 20 * MIN));
    await tick(now, [A]);
    await waitFor(async () => (await row(id)).status === 'FINISHED');
    expect(await row(id)).toMatchObject({ sentCount: 3, failedCount: 0, pendingCount: 0 });
    expect(sent.map((s) => s.phone).sort()).toEqual([...phones].sort());
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r } })).toMatchObject({ status: 'SENT' });
    expect(await prisma.message.count({ where: { accountId: A.accountId, clientId: `bc:${r}` } })).toBe(1);
  }, 60_000);

  it('difusión cancelada con una fila colgada sin mensaje → la fila se cierra CANCELED (no se queda SENDING) y nunca pasa a terminada', async () => {
    const { ids } = await people(A, 1);
    const id = await sendingBroadcast(A, ids, { status: 'CANCELED', cancelReason: 'MANUAL' });
    const now = new Date(Date.now() + 60 * MIN);
    const r = await stall(id, ids[0], new Date(now.getTime() - 20 * MIN));
    await tick(now, [A]);
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r } })).toMatchObject({ status: 'CANCELED' });
    expect(await row(id)).toMatchObject({ status: 'CANCELED', finishedAt: null, pendingCount: 0 });
    expect(sent).toHaveLength(0);
  });

  it('R12: el reloj y un trabajo vivo cerrando la misma fila dejan un solo cierre y un solo conteo (en los dos órdenes)', async () => {
    const { ids } = await people(A, 2);
    const id = await sendingBroadcast(A, ids);
    const now = new Date(Date.now() + 60 * MIN);
    const old = new Date(now.getTime() - 20 * MIN);
    await queue.pause(); // que ningún trabajo vivo tome las filas mientras se prueba a mano
    const ctx = { accountId: A.accountId, broadcast: { id, name: 'Promo Secreta', channelId: A.channelId, templateName: 'saludo', templateLanguage: 'es' } };

    // 1) El reloj cierra primero; el trabajo «vivo» llega tarde con su marca vieja: pierde y no suma.
    const r1 = await stall(id, ids[0], old, 'marca-1');
    await messageFor(A, r1, ids[0], { status: 'SENT', externalId: `wamid-${randomUUID()}` });
    await tick(now, [A]);
    const guardada = await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: r1 } });
    expect(guardada.status).toBe('SENT');
    expect(await sender.send(ctx, { id: r1, personId: ids[0], conversationId: guardada.conversationId, values: {}, claimToken: 'marca-1' })).toBe('LOST');
    // 2) El trabajo cierra primero; el reloj llega después: no ve nada colgado.
    const claimed = await engine.claim(id, A.accountId, 1);
    expect(await sender.send(ctx, claimed[0])).toBe('SENT');
    await prisma.broadcastRecipient.update({ where: { id: claimed[0].id }, data: { claimedAt: old } }); // aunque la fecha sea vieja, ya no está SENDING
    await tick(now, [A]);
    expect(await row(id)).toMatchObject({ sentCount: 2, pendingCount: 0, failedCount: 0 });
    expect(sent).toHaveLength(1);
    await queue.resume();
  });

  it('varios procesos: dos relojes a la vez sobre las mismas filas colgadas dejan un solo cierre y un solo conteo', async () => {
    const { ids } = await people(A, 6);
    const id = await sendingBroadcast(A, ids);
    const now = new Date(Date.now() + 60 * MIN);
    const old = new Date(now.getTime() - 20 * MIN);
    for (const p of ids) {
      const r = await stall(id, p, old);
      await messageFor(A, r, p, { status: 'SENT', externalId: `wamid-${randomUUID()}` });
    }
    await Promise.all([tick(now, [A]), tick(now, [A]), tick(now, [A])]);
    expect(await row(id)).toMatchObject({ status: 'FINISHED', sentCount: 6, pendingCount: 0, failedCount: 0 });
    expect(await statusCounts(id)).toEqual({ SENT: 6 });
  });

  // ───────────── Cola y cierre ─────────────

  it('R16: una difusión SENDING con pendientes y sin trabajo en la cola vuelve a encolarse sola y termina', async () => {
    const { ids, phones } = await people(A, 5);
    const id = await sendingBroadcast(A, ids); // como si el trabajo se hubiera perdido: nunca se encoló
    expect(await queue.getJob(`broadcast-${id}`)).toBeUndefined();
    await tick(new Date(), [A]);
    await waitFor(async () => (await row(id)).status === 'FINISHED');
    expect(sent.map((s) => s.phone).sort()).toEqual([...phones].sort());
  }, 60_000);

  it('R16: con el trabajo ya en la cola no se repite (un solo trabajo por difusión)', async () => {
    const { ids } = await people(A, 2);
    const id = await sendingBroadcast(A, ids);
    await queue.pause();
    try {
      await engine.enqueue(id, A.accountId);
      await tick(new Date(), [A]);
      await tick(new Date(), [A]);
      const jobs = await queue.getJobs(['paused', 'waiting', 'delayed']);
      expect(jobs.filter((j) => j.data.broadcastId === id)).toHaveLength(1);
    } finally {
      await queue.resume();
    }
    await waitFor(async () => (await row(id)).status === 'FINISHED');
  }, 60_000);

  it('R15: una SENDING sin filas PENDING ni SENDING se cierra a FINISHED; una CANCELED nunca; una con filas por salir no', async () => {
    const { ids } = await people(A, 2);
    const hecha = await sendingBroadcast(A, [ids[0]], { sentCount: 1, pendingCount: 0 });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: hecha }, data: { status: 'SENT', sentAt: new Date() } });
    const cancelada = await sendingBroadcast(A, [ids[1]], { status: 'CANCELED', cancelReason: 'MANUAL', pendingCount: 0 });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: cancelada }, data: { status: 'CANCELED' } });
    await queue.pause();
    const enCurso = await sendingBroadcast(A, [ids[0]]);
    try {
      await tick(new Date(), [A]);
      expect(await row(hecha)).toMatchObject({ status: 'FINISHED' });
      expect((await row(hecha)).finishedAt).toBeInstanceOf(Date);
      expect(await row(cancelada)).toMatchObject({ status: 'CANCELED', finishedAt: null });
      expect((await row(enCurso)).status).toBe('SENDING');
    } finally {
      await queue.resume();
    }
    await waitFor(async () => (await row(enCurso)).status === 'FINISHED');
  }, 60_000);

  it('R5: una vuelta limitada a una cuenta no toca las difusiones de otra', async () => {
    const { ids } = await people(B, 1);
    const hecha = await sendingBroadcast(B, ids, { pendingCount: 0 });
    await prisma.broadcastRecipient.updateMany({ where: { broadcastId: hecha }, data: { status: 'SENT', sentAt: new Date() } });
    await tick(new Date(), [A]);
    expect((await row(hecha)).status).toBe('SENDING');
    await tick(new Date(), [B]);
    expect((await row(hecha)).status).toBe('FINISHED');
  });

  // ───────────── Registros ─────────────

  it('R6: si el arranque falla con un error cuyo texto lleva un teléfono, el registro lleva solo el tipo y el identificador', async () => {
    const at = FAR();
    const id = await scheduled(A, at);
    const espia = vi.spyOn(lifecycle, 'launchScheduled').mockImplementationOnce(async () => { throw new TypeError('+573009998877 Ana'); });
    logged.length = 0;
    await tick(at, [A]);
    espia.mockRestore();
    expect(logged.join('\n')).toContain(id);
    expect(logged.join('\n')).toContain('TypeError');
    expect(logged.join('\n')).not.toContain('573009998877');
    await prisma.broadcast.update({ where: { id }, data: { status: 'CANCELED', cancelReason: 'MANUAL' } });
  });

  it('R6: ningún registro de todo lo anterior contiene teléfonos, nombres ni el texto de error de Meta', async () => {
    expect(logged.length).toBeGreaterThan(0);
    const todo = logged.join('\n');
    for (const phone of allPhones) expect(todo.includes(phone), 'teléfono en un registro').toBe(false);
    expect(todo).not.toContain('undeliverable');
    expect(todo).not.toContain('Ana Pérez');
    expect(todo).not.toContain('Promo Secreta');
  });
});
