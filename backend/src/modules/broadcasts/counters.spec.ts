import { BroadcastCountersService, NOTIFY_EVERY_MS } from './counters.service.js';
import { countersOf, percentagesOf, percentOf, viewersOf } from './counters.view.js';

/**
 * T12, piezas que no necesitan la base: porcentajes, a quién llega el aviso en vivo, el ritmo del aviso y la regla de la
 * respuesta (ventana de 7 días, bloqueado, una sola vez). La suma contra la base real (estados repetidos, orden,
 * recuento, cuentas) está en `test/broadcasts-counters.e2e-spec.ts`.
 */
const DAY = 24 * 3_600_000;

describe('contadores: números y porcentajes (M34, M35)', () => {
  it('el caso de 10 da 10, 9, 8, 5, 2 y 3, con su porcentaje', () => {
    const c = countersOf({ recipientsCount: 10, pendingCount: 0, sentCount: 9, deliveredCount: 8, readCount: 5, failedCount: 2, repliedCount: 3 });
    expect(c).toEqual({ recipients: 10, sent: 9, delivered: 8, read: 5, failed: 2, replied: 3, pending: 0 });
    expect(percentagesOf(c)).toEqual({ sent: 90, delivered: 80, read: 50, failed: 20, replied: 30 });
  });

  it('sin destinatarios el porcentaje es 0 y los pendientes nunca salen negativos', () => {
    expect(percentOf(3, 0)).toBe(0);
    expect(percentOf(1, 3)).toBe(33.3);
    expect(countersOf({ recipientsCount: 1, pendingCount: -4, sentCount: 0, deliveredCount: 0, readCount: 0, failedCount: 0, repliedCount: 0 }).pending).toBe(0);
  });
});

describe('aviso en vivo: a quién llega (R4)', () => {
  const members = [
    { userId: 'dueno', role: 'OWNER' },
    { userId: 'admin', role: 'ADMIN' },
    { userId: 'gerente', role: 'MANAGER' },
    { userId: 'ana', role: 'ADVISOR' },
    { userId: 'beto', role: 'ADVISOR' },
  ];
  it('propietario, administrador y gerente con permiso la ven; de los asesores, solo quien la creó', () => {
    expect(viewersOf(members, 'ana').sort()).toEqual(['admin', 'ana', 'dueno', 'gerente']);
    expect(viewersOf(members, 'dueno').sort()).toEqual(['admin', 'dueno', 'gerente']);
  });
  it('el observador nunca', () => {
    expect(viewersOf([{ userId: 'v', role: 'VIEWER' }], 'v')).toEqual([]);
  });
});

function build(over: { rows?: unknown; statuses?: unknown[]; replyAt?: Date | null; blocked?: boolean; members?: { userId: string; role: string }[]; txCount?: number } = {}) {
  const tx = {
    broadcastRecipient: { updateMany: vi.fn(async (_a: unknown) => ({ count: over.txCount ?? 1 })) },
    broadcast: { updateMany: vi.fn(async (_a: unknown) => ({ count: 1 })) },
  };
  const prisma = {
    broadcastRecipient: { findFirst: vi.fn(async () => (over.rows === undefined ? { id: 'r1', repliedAt: null } : over.rows)) },
    broadcast: { findFirst: vi.fn(async () => ({ id: 'b1', status: 'SENDING', createdById: 'ana', recipientsCount: 2, pendingCount: 0, sentCount: 2, deliveredCount: 1, readCount: 0, failedCount: 0, repliedCount: 1 })) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const sentAt = new Date('2026-12-01T10:00:00Z');
  const inbox = {
    messageStatuses: vi.fn(async () => over.statuses ?? [{ recipientId: 'r1', messageId: 'm0', status: 'SENT', externalId: 'w', errorCode: null, createdAt: sentAt }]),
    messageCreatedAt: vi.fn(async () => (over.replyAt === undefined ? new Date(sentAt.getTime() + DAY) : over.replyAt)),
  };
  const identity = { sendability: vi.fn(async () => [{ personId: 'p1', optedOut: false, blocked: over.blocked ?? false, hasIdentifier: true }]) };
  const users = { membersWithBroadcastAccess: vi.fn(async () => over.members ?? [{ userId: 'dueno', role: 'OWNER' }, { userId: 'ana', role: 'ADVISOR' }, { userId: 'beto', role: 'ADVISOR' }]) };
  const realtime = { toUser: vi.fn() };
  const service = new BroadcastCountersService(prisma as never, inbox as never, identity as never, users as never, realtime as never);
  return { service, prisma, tx, inbox, realtime, sentAt };
}
const reply = { accountId: 'a1', broadcastId: 'b1', personId: 'p1', messageId: 'm9' };

describe('respuesta (R22, R36)', () => {
  it('dentro de los 7 días cuenta una vez, con la cuenta y la difusión en cada cambio', async () => {
    const { service, tx } = build();
    expect(await service.applyReply(reply)).toBe(true);
    expect(tx.broadcastRecipient.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r1', accountId: 'a1', broadcastId: 'b1', repliedAt: null } }));
    expect(tx.broadcast.updateMany).toHaveBeenCalledWith({ where: { id: 'b1', accountId: 'a1' }, data: { repliedCount: { increment: 1 } } });
  });

  it('con exactamente 7 días o el día 8 ya no cuenta', async () => {
    const dentro = build();
    const justo = build({ replyAt: new Date(dentro.sentAt.getTime() + 7 * DAY) });
    expect(await justo.service.applyReply(reply)).toBe(false);
    const dia8 = build({ replyAt: new Date(dentro.sentAt.getTime() + 8 * DAY) });
    expect(await dia8.service.applyReply(reply)).toBe(false);
    expect(dia8.tx.broadcast.updateMany).not.toHaveBeenCalled();
    const casi = build({ replyAt: new Date(dentro.sentAt.getTime() + 7 * DAY - 1) });
    expect(await casi.service.applyReply(reply)).toBe(true);
  });

  it('un contacto bloqueado no suma', async () => {
    const { service, tx } = build({ blocked: true });
    expect(await service.applyReply(reply)).toBe(false);
    expect(tx.broadcast.updateMany).not.toHaveBeenCalled();
  });

  it('si la fila ya respondió, o no existe en esa cuenta, no suma', async () => {
    expect(await build({ rows: { id: 'r1', repliedAt: new Date() } }).service.applyReply(reply)).toBe(false);
    const sin = build({ rows: null });
    expect(await sin.service.applyReply(reply)).toBe(false);
    expect(sin.prisma.broadcastRecipient.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'a1', broadcastId: 'b1', personId: 'p1' } }));
  });

  it('si otra respuesta ganó la carrera (el cambio condicionado no toca ninguna fila) no suma dos veces', async () => {
    const { service, tx } = build({ txCount: 0 });
    expect(await service.applyReply(reply)).toBe(false);
    expect(tx.broadcast.updateMany).not.toHaveBeenCalled();
  });

  it('un evento sin difusión no hace nada', async () => {
    const { service, prisma } = build();
    await service.onReceived({ accountId: 'a1', payload: { messageId: 'm', personId: 'p1' } } as never);
    expect(prisma.broadcastRecipient.findFirst).not.toHaveBeenCalled();
  });
});

describe('aviso en vivo: como mucho uno por segundo (M36)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('50 cambios en un segundo dan un aviso al momento y uno al final, no 50', async () => {
    const { service, realtime } = build();
    for (let i = 0; i < 50; i++) service.notify('a1', 'b1');
    await vi.advanceTimersByTimeAsync(0);
    expect(realtime.toUser).toHaveBeenCalledTimes(2); // un aviso: ana y dueno
    await vi.advanceTimersByTimeAsync(NOTIFY_EVERY_MS);
    expect(realtime.toUser).toHaveBeenCalledTimes(4); // el segundo aviso (el que se juntó)
    await vi.advanceTimersByTimeAsync(5 * NOTIFY_EVERY_MS);
    expect(realtime.toUser).toHaveBeenCalledTimes(4);
  });

  it('dos difusiones no se frenan entre sí', async () => {
    const { service, realtime } = build();
    service.notify('a1', 'b1');
    service.notify('a1', 'b2');
    await vi.advanceTimersByTimeAsync(0);
    expect(realtime.toUser).toHaveBeenCalledTimes(4);
  });

  it('llega solo a quien puede verla: un asesor que no la creó no recibe nada', async () => {
    const { service, realtime } = build();
    service.notify('a1', 'b1');
    await vi.advanceTimersByTimeAsync(0);
    const users = realtime.toUser.mock.calls.map((c) => String(c[0])).sort((a, b) => a.localeCompare(b));
    expect(users).toEqual(['ana', 'dueno']);
    expect(realtime.toUser).toHaveBeenCalledWith('ana', 'broadcast.updated', expect.objectContaining({ id: 'b1', status: 'SENDING', counters: expect.objectContaining({ sent: 2 }) }));
  });

  it('el aviso no lleva motivos ni personas, solo números', async () => {
    const { service, realtime } = build();
    service.notify('a1', 'b1');
    await vi.advanceTimersByTimeAsync(0);
    const payload = realtime.toUser.mock.calls[0][2] as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['counters', 'id', 'percentages', 'status']);
  });
});
