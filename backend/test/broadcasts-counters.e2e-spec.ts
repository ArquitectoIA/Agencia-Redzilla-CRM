/**
 * Contadores e informe en vivo (plan difusiones T12: M34 a M37; R4, R5, R17 a R19, R21, R22, R36) contra la base y el Redis
 * reales. Solo Meta va fingido (no se llama a Meta: los estados entran por los mismos avisos internos que emite `inbox`).
 * Crea cuentas propias con sufijo único y al terminar borra SOLO esas por id. El programador automático se detiene.
 */
import 'dotenv/config';

const queueName = vi.hoisted(() => {
  const name = `broadcasts-counters-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  process.env.BROADCASTS_QUEUE_NAME = name;
  return name;
});

import { randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import pg from 'pg';
import { AppModule } from '../src/app.module.js';
import { TenantContext, type TenantScope } from '../src/common/context/tenant-context.js';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { RealtimeService } from '../src/infrastructure/realtime/realtime.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { BroadcastCountersService } from '../src/modules/broadcasts/counters.service.js';
import { BroadcastEngineService } from '../src/modules/broadcasts/engine.service.js';
import { BroadcastLifecycleService } from '../src/modules/broadcasts/lifecycle.service.js';
import { BroadcastSenderService } from '../src/modules/broadcasts/sender.service.js';
import { BroadcastsService } from '../src/modules/broadcasts/broadcasts.service.js';
import { BROADCAST_ENGINE_OPTIONS, type EngineOptions } from '../src/modules/broadcasts/engine.constants.js';
import { InboxService } from '../src/modules/inbox/inbox.service.js';
import type { MessageStatusEvent } from '../src/modules/inbox/inbox.types.js';

const OPTIONS: EngineOptions = { claimSize: 10, sendConcurrency: 6, sendsPerSecond: 5000 };
const DAY = 24 * 3_600_000;

interface Fx {
  accountId: string;
  ownerId: string;
  managerId: string;
  advisorId: string;
  otherAdvisorId: string;
  noPermissionAdvisorId: string;
  viewerId: string;
  channelId: string;
}

describe('Contadores de difusiones (T12, e2e)', () => {
  let nest: { init(): Promise<unknown>; close(): Promise<void>; get<T>(t: unknown): T };
  let prisma: PrismaService;
  let counters: BroadcastCountersService;
  let inbox: InboxService;
  let engine: BroadcastEngineService;
  let sender: BroadcastSenderService;
  let broadcasts: BroadcastsService;
  let lifecycle: BroadcastLifecycleService;
  let realtime: RealtimeService;
  let queue: Queue;
  let A: Fx;
  let B: Fx;
  const suffix = `${Date.now()}`;
  const accountIds: string[] = [];
  const userIds: string[] = [];
  let counter = 0;

  async function makeAccount(label: string): Promise<Fx> {
    const agencyId = (await prisma.account.findFirstOrThrow({ select: { agencyId: true } })).agencyId;
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'daniel@redzilla.co' } });
    const account = await prisma.account.create({ data: { agencyId, name: `Contadores ${label}`, slug: `contadores-${label}-${suffix}` } });
    accountIds.push(account.id);
    const accountId = account.id;
    const mk = async (tag: string, role: 'OWNER' | 'MANAGER' | 'ADVISOR' | 'VIEWER', canSendBroadcasts: boolean) => {
      const user = await prisma.user.create({ data: { email: `cont-${label}-${tag}-${suffix}@redzilla.test`, name: `Usuario ${tag}`, passwordHash: template.passwordHash } });
      userIds.push(user.id);
      await prisma.membership.create({ data: { accountId, userId: user.id, role, canSendBroadcasts } });
      return user.id;
    };
    const ownerId = await mk('owner', 'OWNER', true);
    const managerId = await mk('mgr', 'MANAGER', true);
    const advisorId = await mk('adv', 'ADVISOR', true);
    const otherAdvisorId = await mk('adv2', 'ADVISOR', true);
    const noPermissionAdvisorId = await mk('adv3', 'ADVISOR', false);
    const viewerId = await mk('viewer', 'VIEWER', false);
    const channel = await prisma.channelConnection.create({ data: { accountId, type: 'WHATSAPP', name: 'uno', externalId: `cont-${label}-${suffix}`, settings: { simulated: true } } });
    return { accountId, ownerId, managerId, advisorId, otherAdvisorId, noPermissionAdvisorId, viewerId, channelId: channel.id };
  }

  async function people(fx: Fx, n: number) {
    const ids = Array.from({ length: n }, () => randomUUID());
    const phones = ids.map(() => `57${suffix.slice(-6)}${String(++counter).padStart(8, '0')}`);
    await prisma.person.createMany({ data: ids.map((id) => ({ id, accountId: fx.accountId, name: 'Ana' })) });
    await prisma.personIdentifier.createMany({ data: ids.map((id, k) => ({ accountId: fx.accountId, personId: id, type: 'PHONE' as const, value: phones[k] })) });
    return { ids, phones };
  }

  /**
   * Una difusión `SENDING` con una fila por persona y, para cada una, el mensaje de difusión ya creado en su chat silencioso
   * (llave `bc:<fila>`, marca `payload.broadcast`). Las filas nacen `SENT` sin fechas: las fechas las ponen los avisos.
   */
  async function setup(fx: Fx, n: number, o: { rowStatus?: 'SENT' | 'SENDING'; messageStatus?: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'PENDING'; createdById?: string; createdAt?: Date; status?: 'SENDING' | 'FINISHED' } = {}) {
    const { ids } = await people(fx, n);
    const b = await prisma.broadcast.create({
      data: {
        accountId: fx.accountId, name: 'Promo', channelId: fx.channelId, templateName: 'saludo', templateLanguage: 'es', variables: {}, audience: { all: true },
        status: o.status ?? 'SENDING', createdById: o.createdById ?? fx.ownerId, consentById: fx.ownerId, consentAt: new Date(), startedAt: new Date(),
        recipientsCount: n, pendingCount: o.rowStatus === 'SENDING' ? n : 0,
      },
    });
    const rows: { id: string; personId: string; conversationId: string }[] = [];
    for (const personId of ids) {
      const conversationId = await inbox.ensureQuietConversation(fx.accountId, personId, fx.channelId);
      const r = await prisma.broadcastRecipient.create({
        data: { accountId: fx.accountId, broadcastId: b.id, personId, conversationId, status: o.rowStatus ?? 'SENT', ...(o.rowStatus === 'SENDING' ? { claimToken: 'tok', claimedAt: new Date() } : {}) },
      });
      await prisma.message.create({
        data: {
          accountId: fx.accountId, conversationId, direction: 'OUTBOUND', senderType: 'SYSTEM', type: 'TEMPLATE', body: 'Hola', clientId: `bc:${r.id}`,
          externalId: `wamid.${r.id}`, status: o.messageStatus ?? 'SENT', payload: { broadcast: { id: b.id, name: 'Promo' } }, ...(o.createdAt ? { createdAt: o.createdAt } : {}),
        },
      });
      rows.push({ id: r.id, personId, conversationId });
    }
    return { id: b.id, rows };
  }

  const status = (fx: Fx, broadcastId: string, recipientId: string, s: MessageStatusEvent['status'], errorCode?: number): MessageStatusEvent => ({
    accountId: fx.accountId, broadcastId, recipientId, messageId: 'm', status: s, ...(errorCode !== undefined ? { errorCode } : {}),
  });
  const get = (id: string) => prisma.broadcast.findUniqueOrThrow({ where: { id } });
  const numbers = async (id: string) => {
    const b = await get(id);
    return { recipients: b.recipientsCount, sent: b.sentCount, delivered: b.deliveredCount, read: b.readCount, failed: b.failedCount, replied: b.repliedCount, pending: b.pendingCount };
  };
  /** Las fechas puestas en las filas, contadas desde la tabla: debe coincidir con lo sumado. */
  const fromRows = async (id: string) => {
    const f = (k: 'sentAt' | 'deliveredAt' | 'readAt' | 'failedAt' | 'repliedAt') => prisma.broadcastRecipient.count({ where: { broadcastId: id, [k]: { not: null } } });
    return { sent: await f('sentAt'), delivered: await f('deliveredAt'), read: await f('readAt'), failed: await f('failedAt'), replied: await f('repliedAt') };
  };
  /** Un mensaje que escribe la persona, a la hora dada, en el chat de su fila. */
  async function inboundAt(fx: Fx, conversationId: string, at: Date) {
    return prisma.message.create({ data: { accountId: fx.accountId, conversationId, direction: 'INBOUND', senderType: 'CONTACT', type: 'TEXT', body: 'Me interesa', status: 'RECEIVED', createdAt: at } });
  }
  async function waitFor<T>(fn: () => Promise<T | false | undefined>, ms = 20_000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('Se agotó la espera');
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  const scopeOf = (fx: Fx, userId: string, role: TenantScope['role']): TenantScope => ({ accountId: fx.accountId, userId, role, isPlatformAdmin: false });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(BROADCAST_ENGINE_OPTIONS).useValue(OPTIONS).compile();
    const app = moduleRef.createNestApplication();
    nest = app as never;
    await app.init();
    // El programador automático del proceso se apaga: aquí nada corre solo.
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) void job.stop();
    prisma = app.get(PrismaService);
    counters = app.get(BroadcastCountersService);
    inbox = app.get(InboxService);
    engine = app.get(BroadcastEngineService);
    sender = app.get(BroadcastSenderService);
    broadcasts = app.get(BroadcastsService);
    lifecycle = app.get(BroadcastLifecycleService);
    realtime = app.get(RealtimeService);
    queue = app.get<Queue>(getQueueToken(queueName));
    A = await makeAccount('a');
    B = await makeAccount('b');
  }, 90_000);

  afterAll(async () => {
    await queue.obliterate({ force: true }).catch(() => undefined);
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await nest.close();
  }, 120_000);

  // ───────────── M34 ─────────────

  it('M34: 10 personas, 9 aceptadas, 8 entregadas, 5 vistas, 2 fallidas en total y 3 respuestas → 10, 9, 8, 5, 2 y 3', async () => {
    const { id, rows } = await setup(A, 10);
    for (const r of rows.slice(0, 9)) await counters.applyStatus(status(A, id, r.id, 'SENT'));
    for (const r of rows.slice(0, 8)) await counters.applyStatus(status(A, id, r.id, 'DELIVERED'));
    for (const r of rows.slice(0, 5)) await counters.applyStatus(status(A, id, r.id, 'READ'));
    await counters.applyStatus(status(A, id, rows[9].id, 'FAILED', 131026)); // rechazada al enviar: nunca fue «enviada»
    await counters.applyStatus(status(A, id, rows[8].id, 'FAILED', 131047)); // aceptada y fallida después: cuenta en las dos
    const sentAt = new Date(Date.now() + 1000);
    for (const r of rows.slice(0, 3)) {
      const reply = await inboundAt(A, r.conversationId, sentAt);
      expect(await counters.applyReply({ accountId: A.accountId, broadcastId: id, personId: r.personId, messageId: reply.id })).toBe(true);
    }
    expect(await numbers(id)).toEqual({ recipients: 10, sent: 9, delivered: 8, read: 5, failed: 2, replied: 3, pending: 0 });
    expect(await fromRows(id)).toEqual({ sent: 9, delivered: 8, read: 5, failed: 2, replied: 3 });

    const view = await TenantContext.run(scopeOf(A, A.ownerId, 'OWNER'), () => broadcasts.get(id));
    expect(view.counters).toEqual({ recipients: 10, sent: 9, delivered: 8, read: 5, failed: 2, replied: 3, pending: 0 });
    expect(view.percentages).toEqual({ sent: 90, delivered: 80, read: 50, failed: 20, replied: 30 });
    const list = await TenantContext.run(scopeOf(A, A.ownerId, 'OWNER'), () => broadcasts.list());
    const item = list.broadcasts.find((b) => b.id === id);
    expect(item?.counters).toEqual(view.counters);
    expect(item?.percentages).toEqual(view.percentages);
    // M35: de los fallidos solo cantidad y porcentaje, en ninguna ruta de lectura.
    const text = JSON.stringify([view, list]);
    expect(text).not.toMatch(/131026|131047|metaCode|reason|rechazado por WhatsApp|recipients":\[/);
    expect(Object.keys(view)).not.toContain('recipientRows');
  });

  it('un estado repetido no suma dos veces (en serie y a la vez)', async () => {
    const { id, rows } = await setup(A, 2);
    for (let i = 0; i < 3; i++) for (const s of ['SENT', 'DELIVERED', 'READ', 'FAILED'] as const) await counters.applyStatus(status(A, id, rows[0].id, s));
    expect(await numbers(id)).toMatchObject({ sent: 1, delivered: 1, read: 1, failed: 1 });
    await Promise.all(Array.from({ length: 12 }, () => counters.applyStatus(status(A, id, rows[1].id, 'READ'))));
    expect(await numbers(id)).toMatchObject({ sent: 2, delivered: 2, read: 2, failed: 1 });
    expect(await fromRows(id)).toMatchObject({ sent: 2, delivered: 2, read: 2, failed: 1 });
  });

  it('un «visto» sin «entregado» suma los dos (y el enviado)', async () => {
    const { id, rows } = await setup(A, 1);
    expect(await counters.applyStatus(status(A, id, rows[0].id, 'READ'))).toBe(true);
    expect(await numbers(id)).toMatchObject({ sent: 1, delivered: 1, read: 1 });
    // y el «entregado» que llega tarde no suma otra vez
    expect(await counters.applyStatus(status(A, id, rows[0].id, 'DELIVERED'))).toBe(false);
    expect(await numbers(id)).toMatchObject({ delivered: 1, read: 1 });
  });

  it('R18b: un «enviado» de Meta que llega antes del cierre del sender suma `sent` una sola vez, y el cierre baja los pendientes una vez', async () => {
    const { id, rows } = await setup(A, 1, { rowStatus: 'SENDING', messageStatus: 'PENDING' });
    await counters.applyStatus(status(A, id, rows[0].id, 'SENT'));
    expect(await numbers(id)).toMatchObject({ sent: 1, pending: 1 });
    const closed = await sender.closeStalled(A.accountId, id, { id: rows[0].id, claimToken: 'tok' }, { status: 'SENT', messageId: 'm1' });
    expect(closed).toBe(true);
    expect(await numbers(id)).toMatchObject({ sent: 1, pending: 0 });
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: rows[0].id } })).toMatchObject({ status: 'SENT', messageId: 'm1' });
  });

  it('un estado que llega antes de que la fila guarde su mensaje se cuenta igual (R17)', async () => {
    const { id, rows } = await setup(A, 1, { rowStatus: 'SENDING', messageStatus: 'PENDING' });
    expect((await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: rows[0].id } })).messageId).toBeNull();
    await counters.applyStatus(status(A, id, rows[0].id, 'DELIVERED'));
    expect(await numbers(id)).toMatchObject({ sent: 1, delivered: 1 });
  });

  it('una fila enviada que luego falla cuenta en enviados y en fallidos, con motivo fijo y sin texto de Meta', async () => {
    const { id, rows } = await setup(A, 1);
    await counters.applyStatus(status(A, id, rows[0].id, 'SENT'));
    await counters.applyStatus({ ...status(A, id, rows[0].id, 'FAILED', 131026), reason: 'texto de Meta con +573001112233' });
    expect(await numbers(id)).toMatchObject({ sent: 1, failed: 1 });
    const row = await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: rows[0].id } });
    expect(row).toMatchObject({ status: 'FAILED', metaCode: 131026, reason: 'rechazado por WhatsApp' });
    expect(JSON.stringify(row)).not.toContain('573001112233');
  });

  it('`pending` nunca es negativo: un cierre con el número ya en cero lo deja en cero', async () => {
    const { id, rows } = await setup(A, 1, { rowStatus: 'SENDING', messageStatus: 'PENDING' });
    await prisma.broadcast.update({ where: { id }, data: { pendingCount: 0 } });
    await sender.closeStalled(A.accountId, id, { id: rows[0].id, claimToken: 'tok' }, { status: 'SENT', messageId: 'm1' });
    expect((await get(id)).pendingCount).toBe(0);
  });

  // ───────────── Respuestas ─────────────

  it('R36: la respuesta del día 8 no cuenta; la del día 6 sí, una sola vez', async () => {
    const bcAt = new Date(Date.now() - 10 * DAY);
    const { id, rows } = await setup(A, 2, { createdAt: bcAt });
    const tarde = await inboundAt(A, rows[0].conversationId, new Date(bcAt.getTime() + 8 * DAY));
    expect(await counters.applyReply({ accountId: A.accountId, broadcastId: id, personId: rows[0].personId, messageId: tarde.id })).toBe(false);
    const justo = await inboundAt(A, rows[0].conversationId, new Date(bcAt.getTime() + 7 * DAY));
    expect(await counters.applyReply({ accountId: A.accountId, broadcastId: id, personId: rows[0].personId, messageId: justo.id })).toBe(false);
    const a = await inboundAt(A, rows[1].conversationId, new Date(bcAt.getTime() + 6 * DAY));
    const b = await inboundAt(A, rows[1].conversationId, new Date(bcAt.getTime() + 6 * DAY + 1000));
    expect(await counters.applyReply({ accountId: A.accountId, broadcastId: id, personId: rows[1].personId, messageId: a.id })).toBe(true);
    expect(await counters.applyReply({ accountId: A.accountId, broadcastId: id, personId: rows[1].personId, messageId: b.id })).toBe(false);
    expect((await get(id)).repliedCount).toBe(1);
  });

  it('R22: la respuesta de un contacto bloqueado no suma', async () => {
    const { id, rows } = await setup(A, 1);
    await prisma.person.update({ where: { id: rows[0].personId }, data: { blockedAt: new Date() } });
    const reply = await inboundAt(A, rows[0].conversationId, new Date(Date.now() + 1000));
    expect(await counters.applyReply({ accountId: A.accountId, broadcastId: id, personId: rows[0].personId, messageId: reply.id })).toBe(false);
    expect((await get(id)).repliedCount).toBe(0);
  });

  it('R21: con dos difusiones a la misma persona en 7 días, su respuesta (por la entrada real de mensajes) cuenta solo para la última', async () => {
    const { ids } = await people(A, 1);
    const personId = ids[0];
    const phone = (await prisma.personIdentifier.findFirstOrThrow({ where: { personId } })).value;
    const conversationId = await inbox.ensureQuietConversation(A.accountId, personId, A.channelId);
    const mk = async (createdAt: Date) => {
      const b = await prisma.broadcast.create({ data: { accountId: A.accountId, name: 'Promo', channelId: A.channelId, templateName: 'saludo', templateLanguage: 'es', variables: {}, audience: {}, status: 'FINISHED', createdById: A.ownerId, recipientsCount: 1, sentCount: 1 } });
      const r = await prisma.broadcastRecipient.create({ data: { accountId: A.accountId, broadcastId: b.id, personId, conversationId, status: 'SENT', sentAt: createdAt } });
      await prisma.message.create({ data: { accountId: A.accountId, conversationId, direction: 'OUTBOUND', senderType: 'SYSTEM', type: 'TEMPLATE', body: 'Hola', clientId: `bc:${r.id}`, externalId: `wamid.${r.id}`, status: 'SENT', payload: { broadcast: { id: b.id, name: 'Promo' } }, createdAt } });
      return b.id;
    };
    const primera = await mk(new Date(Date.now() - 3 * DAY));
    const ultima = await mk(new Date(Date.now() - 1 * DAY));
    await inbox.ingestInbound({ accountId: A.accountId, channelId: A.channelId, externalMessageId: `wamid.in-${suffix}-${counter}`, from: { identifiers: [{ type: 'PHONE', value: phone }] }, type: 'TEXT', body: 'Me interesa', timestamp: new Date().toISOString() }, personId);
    await waitFor(async () => (await get(ultima)).repliedCount === 1);
    expect((await get(primera)).repliedCount).toBe(0);
    expect((await get(ultima)).repliedCount).toBe(1);
  });

  // ───────────── Cableado real con inbox ─────────────

  it('un estado de Meta que entra por `inbox.updateStatusByExternalId` llega a los contadores por el aviso interno', async () => {
    const { id, rows } = await setup(A, 1, { messageStatus: 'SENT' });
    await inbox.updateStatusByExternalId(A.accountId, `wamid.${rows[0].id}`, 'DELIVERED');
    await waitFor(async () => (await get(id)).deliveredCount === 1);
    expect(await numbers(id)).toMatchObject({ sent: 1, delivered: 1 });
  });

  // ───────────── Aislamiento (R5) ─────────────

  it('con dos cuentas, un estado o una respuesta de la cuenta A no cambia filas ni contadores de la cuenta B', async () => {
    const mine = await setup(A, 1);
    const theirs = await setup(B, 1);
    // Aviso de A que apunta a la fila y a la difusión de B: no toca nada.
    for (const s of ['SENT', 'DELIVERED', 'READ', 'FAILED'] as const) {
      expect(await counters.applyStatus({ ...status(A, theirs.id, theirs.rows[0].id, s) })).toBe(false);
      expect(await counters.applyStatus({ ...status(A, mine.id, theirs.rows[0].id, s) })).toBe(false);
    }
    const reply = await inboundAt(B, theirs.rows[0].conversationId, new Date(Date.now() + 1000));
    expect(await counters.applyReply({ accountId: A.accountId, broadcastId: theirs.id, personId: theirs.rows[0].personId, messageId: reply.id })).toBe(false);
    expect(await numbers(theirs.id)).toMatchObject({ sent: 0, delivered: 0, read: 0, failed: 0, replied: 0 });
    expect(await fromRows(theirs.id)).toEqual({ sent: 0, delivered: 0, read: 0, failed: 0, replied: 0 });
    expect(await numbers(mine.id)).toMatchObject({ sent: 0, failed: 0 });
    // y el recuento de A no mira a B
    await counters.recount(A.accountId, theirs.id);
    expect((await get(theirs.id)).recipientsCount).toBe(1);
  });

  // ───────────── Recuento ─────────────

  it('R19: con contadores alterados a mano, el recuento los corrige desde el estado de los mensajes', async () => {
    const { id, rows } = await setup(A, 4);
    const setMessage = (r: { id: string }, statusValue: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED', errorCode?: number) =>
      prisma.message.updateMany({ where: { accountId: A.accountId, clientId: `bc:${r.id}` }, data: { status: statusValue, ...(errorCode ? { errorCode } : {}) } });
    await setMessage(rows[0], 'READ');
    await setMessage(rows[1], 'DELIVERED');
    await setMessage(rows[2], 'SENT');
    await setMessage(rows[3], 'FAILED', 131026);
    // la fila 2 ya había sido enviada (con fecha) aunque su mensaje terminara fallido
    await prisma.broadcastRecipient.update({ where: { id: rows[3].id }, data: { sentAt: new Date() } });
    await prisma.broadcast.update({ where: { id }, data: { sentCount: 99, deliveredCount: -3, readCount: 40, failedCount: 7, repliedCount: 5, pendingCount: -8, recipientsCount: 1 } });
    await counters.recount(A.accountId, id);
    expect(await numbers(id)).toEqual({ recipients: 4, sent: 4, delivered: 2, read: 1, failed: 1, replied: 0, pending: 0 });
    expect(await fromRows(id)).toMatchObject({ sent: 4, delivered: 2, read: 1, failed: 1 });
    expect(await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: rows[3].id } })).toMatchObject({ status: 'FAILED', metaCode: 131026, reason: 'rechazado por WhatsApp' });
    // el recuento es idempotente
    await counters.recount(A.accountId, id);
    expect(await numbers(id)).toEqual({ recipients: 4, sent: 4, delivered: 2, read: 1, failed: 1, replied: 0, pending: 0 });
  });

  it('B2: el recuento cuenta como enviado un mensaje PENDING que ya trae identificador de Meta, y no uno PENDING sin él', async () => {
    const { id, rows } = await setup(A, 2, { messageStatus: 'PENDING' });
    await prisma.message.updateMany({ where: { accountId: A.accountId, clientId: `bc:${rows[1].id}` }, data: { externalId: null } });
    await prisma.broadcast.update({ where: { id }, data: { sentCount: 0 } });
    await counters.recount(A.accountId, id);
    expect(await numbers(id)).toMatchObject({ recipients: 2, sent: 1, delivered: 0, failed: 0 });
    expect((await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: rows[0].id } })).sentAt).toBeInstanceOf(Date);
    expect((await prisma.broadcastRecipient.findUniqueOrThrow({ where: { id: rows[1].id } })).sentAt).toBeNull();
  });

  it('al terminar la difusión el recuento corre solo y corrige un contador alterado', async () => {
    const { id, rows } = await setup(A, 2);
    await prisma.message.updateMany({ where: { accountId: A.accountId, clientId: { in: rows.map((r) => `bc:${r.id}`) } }, data: { status: 'DELIVERED' } });
    await prisma.broadcast.update({ where: { id }, data: { sentCount: 50, deliveredCount: 50 } });
    expect(await engine.finishIfDone(id, A.accountId)).toBe(true);
    expect(await numbers(id)).toMatchObject({ recipients: 2, sent: 2, delivered: 2, pending: 0 });
    expect((await get(id)).status).toBe('FINISHED');
  });

  it('el recuento de cada hora solo toca difusiones terminadas en los últimos 7 días (A6: y no las repasadas hace poco; las de 2 a 7 días, una vez al día)', async () => {
    const HORA = 3_600_000;
    const mk = async (finishedHoursAgo: number, updatedHoursAgo: number) => {
      const b = await setup(A, 1, { status: 'FINISHED' });
      await prisma.broadcast.update({ where: { id: b.id }, data: { finishedAt: new Date(Date.now() - finishedHoursAgo * HORA), sentCount: 9, updatedAt: new Date(Date.now() - updatedHoursAgo * HORA) } });
      return b.id;
    };
    const reciente = await mk(1, 2); // terminada hace 1 h, sin tocar hace 2 h → se repasa
    const tocada = await mk(1, 0.2); // una suma de Meta la tocó hace 12 min → se salta
    const media = await mk(72, 5); // hace 3 días y repasada hace 5 h → se salta (una vez al día)
    const mediaVieja = await mk(72, 25); // hace 3 días y sin repasar hace 25 h → se repasa
    const vieja = await mk(8 * 24, 30); // hace 8 días → fuera de los 7 días
    await counters.recountRecent(new Date(), { accountIds: [A.accountId] });
    expect((await get(reciente)).sentCount).toBe(1); // corregida desde su mensaje (enviado), no el 9 alterado
    expect((await get(tocada)).sentCount).toBe(9);
    expect((await get(media)).sentCount).toBe(9);
    expect((await get(mediaVieja)).sentCount).toBe(1);
    expect((await get(vieja)).sentCount).toBe(9);
    // lo recién repasado queda al final: una segunda vuelta inmediata no lo repasa otra vez
    await prisma.broadcast.update({ where: { id: reciente }, data: { sentCount: 9 } }); // `updatedAt` vuelve a ahora
    await counters.recountRecent(new Date(), { accountIds: [A.accountId] });
    expect((await get(reciente)).sentCount).toBe(9);
  });

  // ───────────── Aviso en vivo (R4) ─────────────

  it('R4: `broadcast.updated` llega solo a quien puede ver la difusión', async () => {
    const spy = vi.spyOn(realtime, 'toUser');
    try {
      const { id, rows } = await setup(A, 1, { createdById: A.advisorId });
      await counters.applyStatus(status(A, id, rows[0].id, 'SENT'));
      await waitFor(async () => spy.mock.calls.some((c) => c[1] === 'broadcast.updated'));
      await new Promise((r) => setTimeout(r, 200));
      const to = spy.mock.calls.filter((c) => c[1] === 'broadcast.updated' && (c[2] as { id: string }).id === id).map((c) => c[0]).sort();
      expect(to).toEqual([A.advisorId, A.managerId, A.ownerId].sort());
      // ni otro asesor, ni el asesor sin permiso, ni el observador, ni nadie de otra cuenta
      for (const nope of [A.otherAdvisorId, A.noPermissionAdvisorId, A.viewerId, B.ownerId, B.advisorId]) expect(to).not.toContain(nope);
      const payload = spy.mock.calls.find((c) => (c[2] as { id: string }).id === id)?.[2] as { counters: { sent: number } };
      expect(payload.counters.sent).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('A2: cerrar una fila, cancelar y vencer pendientes también avisan en vivo `broadcast.updated`, con el estado y los números nuevos', async () => {
    const spy = vi.spyOn(realtime, 'toUser');
    const updates = (id: string) => spy.mock.calls.filter((c) => c[1] === 'broadcast.updated' && (c[2] as { id: string }).id === id).map((c) => c[2] as { status: string; counters: { sent: number; failed: number; pending: number } });
    try {
      // 1) el cierre de una fila por el sender
      const cierre = await setup(A, 1, { rowStatus: 'SENDING', messageStatus: 'PENDING' });
      expect(await sender.closeStalled(A.accountId, cierre.id, { id: cierre.rows[0].id, claimToken: 'tok' }, { status: 'SENT', messageId: 'm1' })).toBe(true);
      await waitFor(async () => updates(cierre.id).length > 0);
      expect(updates(cierre.id).at(-1)).toMatchObject({ status: 'SENDING', counters: { sent: 1, pending: 0 } });
      // y un cierre que no cambia nada (la fila ya no es de ese reclamo) no avisa
      const antes = spy.mock.calls.length;
      expect(await sender.closeStalled(A.accountId, cierre.id, { id: cierre.rows[0].id, claimToken: 'tok' }, { status: 'SENT', messageId: 'm1' })).toBe(false);
      await new Promise((r) => setTimeout(r, 100));
      expect(spy.mock.calls.length).toBe(antes);

      // 2) cancelar
      const cancelada = await setup(A, 2, { rowStatus: 'SENDING' });
      await prisma.broadcastRecipient.updateMany({ where: { broadcastId: cancelada.id }, data: { status: 'PENDING', claimToken: null, claimedAt: null } });
      await TenantContext.run(scopeOf(A, A.ownerId, 'OWNER'), () => lifecycle.cancel(cancelada.id));
      await waitFor(async () => updates(cancelada.id).length > 0);
      expect(updates(cancelada.id).at(-1)).toMatchObject({ status: 'CANCELED', counters: { pending: 0 } });

      // 3) vencer las pendientes (tope por edad)
      const vencida = await setup(A, 2, { rowStatus: 'SENDING' });
      await prisma.broadcastRecipient.updateMany({ where: { broadcastId: vencida.id }, data: { status: 'PENDING', claimToken: null, claimedAt: null } });
      expect(await engine.failPending(A.accountId, vencida.id, 'no se pudo enviar')).toBe(2);
      await waitFor(async () => updates(vencida.id).length > 0);
      expect(updates(vencida.id).at(-1)).toMatchObject({ counters: { failed: 2, pending: 0 } });
    } finally {
      spy.mockRestore();
    }
  });

  // ───────────── M37: la lista no lee destinatarios ─────────────

  it('M37: `list` con 200 difusiones y una de 5 000 destinatarios hace 0 consultas a destinatarios y un número acotado de consultas (no una por difusión)', async () => {
    const mkMany = (fx: Fx, n: number) =>
      prisma.broadcast.createMany({ data: Array.from({ length: n }, (_, i) => ({ accountId: fx.accountId, name: `Masiva ${i}`, channelId: fx.channelId, templateName: 'saludo', templateLanguage: 'es', variables: {}, audience: {}, status: 'FINISHED' as const, createdById: fx.ownerId, recipientsCount: 10, sentCount: 9 })) } as Prisma.BroadcastCreateManyArgs);
    // Cuenta pequeña: 200 difusiones sin destinatarios. Cuenta grande: 199 iguales y una de 5 000.
    await mkMany(B, 200);
    await mkMany(A, 199);
    const big = await prisma.broadcast.create({ data: { accountId: A.accountId, name: 'Enorme', channelId: A.channelId, templateName: 'saludo', templateLanguage: 'es', variables: {}, audience: {}, status: 'FINISHED', createdById: A.ownerId, recipientsCount: 5000, sentCount: 5000 } });
    const { ids } = await people(A, 5000);
    await prisma.broadcastRecipient.createMany({ data: ids.map((personId) => ({ accountId: A.accountId, broadcastId: big.id, personId, status: 'SENT' as const, sentAt: new Date() })) });

    const queries: string[] = [];
    const original = pg.Client.prototype.query;
    const spy = vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (this: unknown, ...args: unknown[]) {
      const first = args[0] as string | { text?: string } | undefined;
      queries.push(typeof first === 'string' ? first : (first?.text ?? ''));
      return (original as (...a: unknown[]) => unknown).apply(this, args);
    } as never);
    const time = async (fx: Fx) => {
      let best = Infinity;
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        const out = await TenantContext.run(scopeOf(fx, fx.ownerId, 'OWNER'), () => broadcasts.list());
        best = Math.min(best, performance.now() - t0);
        expect(out.broadcasts.length).toBeGreaterThanOrEqual(200);
      }
      return best;
    };
    try {
      await time(B);
      queries.length = 0;
      const large = await time(A);
      const touchingRecipients = queries.filter((q) => q.includes('"BroadcastRecipient"'));
      expect(touchingRecipients).toHaveLength(0);
      const listQueries = queries.filter((q) => q.includes('"Broadcast"'));
      expect(listQueries.length).toBeGreaterThan(0); // la espía sí ve las consultas
      expect(listQueries.length).toBeLessThanOrEqual(5); // una por llamada: no una por difusión
      // Tope de tiempo holgado (no un cociente entre dos mediciones: dependía de la carga de la máquina).
      expect(large).toBeLessThan(5_000);
    } finally {
      spy.mockRestore();
    }
  }, 120_000);
});
