import { BroadcastClockService, STALLED_AFTER_MS } from './clock.service.js';
import { REASON } from './sender.service.js';

/**
 * El reloj (T11) con dobles: qué decide en cada caso y que cada cambio va condicionado al estado anterior. La base real,
 * la cola real y dos relojes a la vez están en `test/broadcasts-clock.e2e-spec.ts`.
 */
const NOW = new Date('2026-12-10T15:00:00.000Z');
const due = (over: Record<string, unknown> = {}) => ({ id: 'b1', accountId: 'a1', createdById: 'u1', scheduledAt: new Date('2026-12-10T14:59:00.000Z'), ...over });
const stalled = (over: Record<string, unknown> = {}) => ({ id: 'r1', accountId: 'a1', broadcastId: 'b1', claimToken: 'tok', ...over });

function build(o: { due?: unknown[]; stalled?: unknown[]; launch?: unknown; message?: unknown; broadcastStatus?: string; sending?: unknown[]; finishable?: unknown[]; cancelCount?: number } = {}) {
  const prisma = {
    broadcast: {
      findMany: vi.fn(async (a: { where: Record<string, unknown> }) => {
        if (a.where.status === 'SCHEDULED') return o.due ?? [];
        if ('recipients' in a.where && JSON.stringify(a.where.recipients).includes('some')) return o.sending ?? [];
        return o.finishable ?? [];
      }),
      updateMany: vi.fn(async (_a: unknown) => ({ count: o.cancelCount ?? 1 })),
      findFirst: vi.fn(async () => ({ status: o.broadcastStatus ?? 'SENDING' })),
    },
    broadcastRecipient: { findMany: vi.fn(async () => o.stalled ?? []) },
  };
  const lifecycle = { launchScheduled: vi.fn(async () => o.launch ?? { state: 'lost' }) };
  const sender = { closeStalled: vi.fn(async () => true), releaseStalled: vi.fn(async () => true) };
  const inbox = { broadcastMessageState: vi.fn(async () => ('message' in o ? o.message : null)), failUnconfirmedBroadcastMessage: vi.fn(async () => true) };
  const engine = { enqueue: vi.fn(async () => undefined), finishIfDone: vi.fn(async () => true) };
  const audit = { logFor: vi.fn(async () => undefined) };
  const clock = new BroadcastClockService(prisma as never, lifecycle as never, sender as never, inbox as never, engine as never, audit as never);
  return { clock, prisma, lifecycle, sender, inbox, engine, audit };
}

describe('reloj: programadas que llegan a su hora', () => {
  it('solo mira las SCHEDULED con hora cumplida y casilla guardada', async () => {
    const { clock, prisma } = build();
    await clock.runDue(NOW);
    expect(prisma.broadcast.findMany.mock.calls[0][0]).toMatchObject({ where: { status: 'SCHEDULED', scheduledAt: { lte: NOW }, consentById: { not: null }, consentAt: { not: null } } });
  });

  it('arrancada: audita con cantidades y sin nombres ni teléfonos, a nombre de quien la creó', async () => {
    const { clock, audit } = build({ due: [due()], launch: { state: 'started', recipients: 7, excluded: { NO_IDENTIFIER: 1, OPTED_OUT: 2, BLOCKED: 3 } } });
    await clock.runDue(NOW);
    expect(audit.logFor).toHaveBeenCalledWith('a1', 'u1', 'broadcast.started', 'Broadcast', 'b1', { recipients: 7, excluded: { NO_IDENTIFIER: 1, OPTED_OUT: 2, BLOCKED: 3 }, scheduledAt: '2026-12-10T14:59:00.000Z', automatic: true });
  });

  it.each([
    [{ state: 'no_permission' }, 'PERMISSION'],
    [{ state: 'not_ready', cause: 'TEMPLATE', missing: [] }, 'TEMPLATE'],
    [{ state: 'not_ready', cause: 'CHANNEL', missing: [] }, 'CHANNEL'],
    [{ state: 'not_ready', cause: 'OTHER', missing: ['MEDIA'] }, null],
    [{ state: 'empty', excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 } }, null],
  ])('%j → CANCELED con motivo %s, condicionado a SCHEDULED, y auditado', async (launch, reason) => {
    const { clock, prisma, audit } = build({ due: [due()], launch });
    await clock.runDue(NOW);
    expect(prisma.broadcast.updateMany).toHaveBeenCalledWith({ where: { id: 'b1', accountId: 'a1', status: 'SCHEDULED' }, data: { status: 'CANCELED', cancelReason: reason } });
    expect(audit.logFor).toHaveBeenCalledTimes(1);
    expect(audit.logFor.mock.calls[0].slice(0, 5)).toEqual(['a1', null, 'broadcast.canceled', 'Broadcast', 'b1']);
    expect(audit.logFor.mock.calls[0][5]).toMatchObject({ previousStatus: 'SCHEDULED', automatic: true, reason: reason ?? expect.any(String) });
  });

  it('si otra persona (o el otro reloj) la cambió antes, la cancelación no cuenta y no se audita', async () => {
    const { clock, audit } = build({ due: [due()], launch: { state: 'no_permission' }, cancelCount: 0 });
    await clock.runDue(NOW);
    expect(audit.logFor).not.toHaveBeenCalled();
  });

  it('perdida (ya cancelada o arrancada): no escribe ni audita', async () => {
    const { clock, prisma, audit } = build({ due: [due()], launch: { state: 'lost' } });
    await clock.runDue(NOW);
    expect(prisma.broadcast.updateMany).not.toHaveBeenCalled();
    expect(audit.logFor).not.toHaveBeenCalled();
  });

  it('si una falla, las demás siguen y el registro lleva solo el identificador y el tipo del error', async () => {
    const { clock, lifecycle } = build({ due: [due({ id: 'b1' }), due({ id: 'b2' })] });
    lifecycle.launchScheduled.mockRejectedValueOnce(new TypeError('dato de +573001112233') as never);
    const log = vi.spyOn((clock as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    await clock.runDue(NOW);
    expect(lifecycle.launchScheduled).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.map((c) => String(c[0])).join('\n')).toContain('b1');
    expect(log.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain('573001112233');
  });

  it('acota a las cuentas pedidas cuando se le indican', async () => {
    const { clock, prisma } = build();
    await clock.runDue(NOW, { accountIds: ['a1'] });
    expect(prisma.broadcast.findMany.mock.calls[0][0]).toMatchObject({ where: { accountId: { in: ['a1'] } } });
  });
});

describe('reloj: filas SENDING colgadas (R10, R12, R32)', () => {
  it('solo toma las SENDING reclamadas hace más de 10 minutos', async () => {
    const { clock, prisma } = build();
    await clock.runDue(NOW);
    expect(STALLED_AFTER_MS).toBe(10 * 60_000);
    expect(prisma.broadcastRecipient.findMany.mock.calls[0][0]).toMatchObject({ where: { status: 'SENDING', claimedAt: { lt: new Date(NOW.getTime() - 10 * 60_000) } } });
  });

  it.each(['SENT', 'DELIVERED', 'READ'])('mensaje aceptado por Meta (%s) → la fila SENT con ese mensaje', async (status) => {
    const { clock, sender } = build({ stalled: [stalled()], message: { id: 'm1', status, externalId: 'wamid.1', errorCode: null, error: null } });
    await clock.runDue(NOW);
    expect(sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'SENT', messageId: 'm1' });
  });

  it('mensaje fallido → la fila FAILED con motivo fijo y el código, sin el texto de Meta', async () => {
    const { clock, sender } = build({ stalled: [stalled()], message: { id: 'm1', status: 'FAILED', externalId: null, errorCode: 131026, error: 'texto libre +573001112233' } });
    await clock.runDue(NOW);
    expect(sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'FAILED', reason: REASON.REJECTED_BY_WHATSAPP, metaCode: 131026, messageId: 'm1' });
  });

  it('mensaje PENDING sin identificador de Meta → fila FAILED «sin confirmar», mensaje FAILED condicionado y NO se reenvía', async () => {
    const { clock, sender, inbox, engine } = build({ stalled: [stalled()], message: { id: 'm1', status: 'PENDING', externalId: null, errorCode: null, error: null } });
    await clock.runDue(NOW);
    expect(inbox.failUnconfirmedBroadcastMessage).toHaveBeenCalledWith('a1', 'm1', REASON.UNCONFIRMED);
    expect(sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'FAILED', reason: REASON.UNCONFIRMED, messageId: 'm1' });
    expect(sender.releaseStalled).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
  });

  it('el mensaje que ya quedó FAILED «sin confirmar» en una vuelta anterior mantiene ese motivo', async () => {
    const { clock, sender } = build({ stalled: [stalled()], message: { id: 'm1', status: 'FAILED', externalId: null, errorCode: null, error: REASON.UNCONFIRMED } });
    await clock.runDue(NOW);
    expect(sender.closeStalled.mock.calls[0][3]).toMatchObject({ status: 'FAILED', reason: REASON.UNCONFIRMED });
  });

  it('sin mensaje y la difusión sigue SENDING → la fila vuelve a PENDING (no se cierra)', async () => {
    const { clock, sender } = build({ stalled: [stalled()], message: null });
    await clock.runDue(NOW);
    expect(sender.releaseStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' });
    expect(sender.closeStalled).not.toHaveBeenCalled();
  });

  it('sin mensaje y la difusión ya no está SENDING → la fila se cierra CANCELED', async () => {
    const { clock, sender } = build({ stalled: [stalled()], message: null, broadcastStatus: 'CANCELED' });
    await clock.runDue(NOW);
    expect(sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'CANCELED' });
    expect(sender.releaseStalled).not.toHaveBeenCalled();
  });

  it('todas las consultas llevan la cuenta de la fila', async () => {
    const { clock, inbox, prisma } = build({ stalled: [stalled()], message: null });
    await clock.runDue(NOW);
    expect(inbox.broadcastMessageState).toHaveBeenCalledWith('a1', 'r1');
    expect(prisma.broadcast.findFirst.mock.calls[0][0]).toMatchObject({ where: { id: 'b1', accountId: 'a1' } });
  });
});

describe('reloj: difusiones SENDING (R16, R15)', () => {
  it('una SENDING con filas PENDING se vuelve a encolar (un trabajo por difusión: la llave es fija)', async () => {
    const { clock, engine } = build({ sending: [{ id: 'b1', accountId: 'a1' }, { id: 'b2', accountId: 'a2' }] });
    await clock.runDue(NOW);
    expect(engine.enqueue.mock.calls).toEqual([['b1', 'a1'], ['b2', 'a2']]);
  });

  it('una SENDING sin filas PENDING ni SENDING se cierra con el cierre condicionado del motor', async () => {
    const { clock, engine } = build({ finishable: [{ id: 'b1', accountId: 'a1' }] });
    await clock.runDue(NOW);
    expect(engine.finishIfDone).toHaveBeenCalledWith('b1', 'a1');
  });

  it('si la cola no responde no se cae: lo registra con el tipo del error y sigue', async () => {
    const { clock, engine } = build({ sending: [{ id: 'b1', accountId: 'a1' }, { id: 'b2', accountId: 'a1' }] });
    engine.enqueue.mockRejectedValueOnce(new Error('redis +573001112233') as never);
    const log = vi.spyOn((clock as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    await clock.runDue(NOW);
    expect(engine.enqueue).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.map((c) => String(c[0])).join('')).not.toContain('573001112233');
  });
});

describe('reloj: apagado por configuración (BROADCASTS_CLOCK_ENABLED)', () => {
  it('apagado, el programador automático (`tick`) no hace nada; `runDue` sigue funcionando para quien lo llama', async () => {
    const { clock, prisma } = build();
    (clock as unknown as { enabled: () => boolean }).enabled = () => false;
    await clock.tick();
    expect(prisma.broadcast.findMany).not.toHaveBeenCalled();
    await clock.runDue(NOW);
    expect(prisma.broadcast.findMany).toHaveBeenCalled();
  });

  it('activado (por defecto), `tick` hace la vuelta', async () => {
    const { clock, prisma } = build();
    await clock.tick();
    expect(prisma.broadcast.findMany).toHaveBeenCalled();
  });
});

describe('reloj: una vuelta a la vez por proceso', () => {
  it('si la vuelta anterior sigue en curso, `tick` no empieza otra', async () => {
    const { clock, prisma } = build();
    let release!: () => void;
    prisma.broadcast.findMany.mockImplementationOnce((() => new Promise((r) => { release = () => r([]); })) as never);
    const first = clock.tick();
    await clock.tick();
    expect(prisma.broadcast.findMany).toHaveBeenCalledTimes(1);
    release();
    await first;
  });
});
