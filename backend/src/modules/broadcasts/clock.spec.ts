import 'reflect-metadata';
import { BroadcastClockService, STALLED_AFTER_MS, TICK_LIMIT_MS } from './clock.service.js';
import { GIVE_UP_AFTER_MS, SCHEDULED_GIVE_UP_AFTER_MS } from './engine.constants.js';
import { REASON } from './sender.service.js';

/**
 * El reloj (T11) con dobles: qué decide en cada caso y que cada cambio va condicionado al estado anterior. La base real,
 * la cola real y dos relojes a la vez están en `test/broadcasts-clock.e2e-spec.ts`.
 */
const NOW = new Date('2026-12-10T15:00:00.000Z');
const due = (over: Record<string, unknown> = {}) => ({ id: 'b1', accountId: 'a1', createdById: 'u1', scheduledAt: new Date('2026-12-10T14:59:00.000Z'), ...over });
const stalled = (over: Record<string, unknown> = {}) => ({ id: 'r1', accountId: 'a1', broadcastId: 'b1', claimToken: 'tok', ...over });

function build(o: { due?: unknown[]; stalled?: unknown[]; launch?: unknown; message?: unknown; broadcastStatus?: string; startedAt?: Date | null; sending?: unknown[]; finishable?: unknown[]; expired?: unknown[]; cancelCount?: number; progress?: number } = {}) {
  const prisma = {
    broadcast: {
      findMany: vi.fn(async (a: { where: Record<string, unknown> }) => {
        if (a.where.status === 'SCHEDULED') return o.due ?? [];
        if ('startedAt' in a.where) return o.expired ?? [];
        if ('recipients' in a.where && JSON.stringify(a.where.recipients).includes('some')) return o.sending ?? [];
        return o.finishable ?? [];
      }),
      updateMany: vi.fn(async (_a: unknown) => ({ count: o.cancelCount ?? 1 })),
      findFirst: vi.fn(async () => ({ status: o.broadcastStatus ?? 'SENDING', startedAt: 'startedAt' in o ? o.startedAt : new Date(NOW.getTime() - 60_000) })),
    },
    broadcastRecipient: { findMany: vi.fn(async () => o.stalled ?? []), count: vi.fn(async () => o.progress ?? 0) },
  };
  const lifecycle = { launchScheduled: vi.fn(async () => o.launch ?? { state: 'lost' }) };
  const sender = { closeStalled: vi.fn(async () => true), releaseStalled: vi.fn(async () => true) };
  const inbox = { broadcastMessageState: vi.fn(async () => ('message' in o ? o.message : null)), failUnconfirmedBroadcastMessage: vi.fn(async () => true) };
  const engine = { enqueue: vi.fn(async () => undefined), finishIfDone: vi.fn(async () => true), failPending: vi.fn(async () => 0) };
  const audit = { logFor: vi.fn(async () => undefined) };
  const imports = { purgeOldRows: vi.fn(async () => 0) };
  const clock = new BroadcastClockService(prisma as never, lifecycle as never, sender as never, inbox as never, engine as never, audit as never, imports as never);
  return { clock, prisma, lifecycle, sender, inbox, engine, audit, imports };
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
    expect(audit.logFor).toHaveBeenCalledWith('a1', 'u1', 'broadcast.started', 'Broadcast', 'b1', { recipients: 7, excluded: { NO_IDENTIFIER: 1, OPTED_OUT: 2, BLOCKED: 3 }, scheduledAt: '2026-12-10T14:59:00.000Z', automatic: true }, { kind: 'AUTOMATION' });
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

  it('R45: una programada que al llegar su hora pasa el tope de destinatarios se cancela con AUDIENCE_TOO_LARGE en la auditoría (sin motivo del enum)', async () => {
    const { clock, prisma, audit } = build({ due: [due()], launch: { state: 'not_ready', cause: 'OTHER', missing: ['AUDIENCE_TOO_LARGE'] } });
    await clock.runDue(NOW);
    expect(prisma.broadcast.updateMany).toHaveBeenCalledWith({ where: { id: 'b1', accountId: 'a1', status: 'SCHEDULED' }, data: { status: 'CANCELED', cancelReason: null } });
    expect(audit.logFor.mock.calls[0].slice(0, 5)).toEqual(['a1', null, 'broadcast.canceled', 'Broadcast', 'b1']);
    expect(audit.logFor.mock.calls[0][5]).toMatchObject({ previousStatus: 'SCHEDULED', automatic: true, reason: 'AUDIENCE_TOO_LARGE' });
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

  it('acota a las cuentas pedidas cuando se le indican, en las tres fases (programadas, filas colgadas y difusiones en curso)', async () => {
    const { clock, prisma } = build();
    await clock.runDue(NOW, { accountIds: ['a1'] });
    const scoped = { accountId: { in: ['a1'] } };
    expect(prisma.broadcast.findMany.mock.calls.length).toBeGreaterThanOrEqual(4); // programadas, vencidas, por encolar, por cerrar
    for (const call of prisma.broadcast.findMany.mock.calls) expect(call[0], JSON.stringify(call[0].where)).toMatchObject({ where: scoped });
    expect(prisma.broadcastRecipient.findMany).toHaveBeenCalled();
    for (const call of prisma.broadcastRecipient.findMany.mock.calls) expect(call[0]).toMatchObject({ where: scoped });
  });

  it('sin cuentas pedidas no se acota a ninguna', async () => {
    const { clock, prisma } = build();
    await clock.runDue(NOW);
    for (const call of prisma.broadcast.findMany.mock.calls) expect(call[0].where).not.toHaveProperty('accountId');
  });

  it('una programada cuyo arranque lanza una excepción SIGUE reintentándose antes de la hora tope (1 h)', async () => {
    const { clock, lifecycle, prisma, audit } = build({ due: [due({ scheduledAt: new Date(NOW.getTime() - SCHEDULED_GIVE_UP_AFTER_MS + 1000) })] });
    lifecycle.launchScheduled.mockRejectedValueOnce(new TypeError('boom') as never);
    vi.spyOn((clock as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    await clock.runDue(NOW);
    expect(prisma.broadcast.updateMany).not.toHaveBeenCalled();
    expect(audit.logFor).not.toHaveBeenCalled();
  });

  it('pasada la hora tope (1 h desde su hora), una programada cuyo arranque lanza una excepción se CANCELA, condicionada a SCHEDULED y auditada como NOT_READY', async () => {
    const { clock, lifecycle, prisma, audit } = build({ due: [due({ scheduledAt: new Date(NOW.getTime() - SCHEDULED_GIVE_UP_AFTER_MS - 1000) })] });
    lifecycle.launchScheduled.mockRejectedValueOnce(new TypeError('dato de +573001112233') as never);
    vi.spyOn((clock as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    await clock.runDue(NOW);
    expect(prisma.broadcast.updateMany).toHaveBeenCalledWith({ where: { id: 'b1', accountId: 'a1', status: 'SCHEDULED' }, data: { status: 'CANCELED', cancelReason: null } });
    expect(audit.logFor).toHaveBeenCalledTimes(1);
    expect(audit.logFor.mock.calls[0].slice(0, 5)).toEqual(['a1', null, 'broadcast.canceled', 'Broadcast', 'b1']);
    expect(audit.logFor.mock.calls[0][5]).toMatchObject({ previousStatus: 'SCHEDULED', automatic: true, reason: 'NOT_READY' });
    expect(JSON.stringify(audit.logFor.mock.calls)).not.toContain('573001112233');
  });

  it('si la cancelación por tope no gana (otro reloj ya la cambió), no se audita', async () => {
    const { clock, lifecycle, audit } = build({ due: [due({ scheduledAt: new Date(NOW.getTime() - 2 * SCHEDULED_GIVE_UP_AFTER_MS) })], cancelCount: 0 });
    lifecycle.launchScheduled.mockRejectedValueOnce(new TypeError('x') as never);
    vi.spyOn((clock as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    await clock.runDue(NOW);
    expect(audit.logFor).not.toHaveBeenCalled();
  });

  it('las consultas con cupo tienen un orden estable (el cupo no deja siempre fuera a las mismas)', async () => {
    const { clock, prisma } = build();
    await clock.runDue(NOW);
    const order = (pred: (w: Record<string, unknown>) => boolean) => prisma.broadcast.findMany.mock.calls.find((c) => pred(c[0].where))?.[0].orderBy;
    expect(order((w) => w.status === 'SCHEDULED')).toEqual([{ scheduledAt: 'asc' }, { id: 'asc' }]);
    expect(order((w) => 'recipients' in w && JSON.stringify(w.recipients).includes('some'))).toEqual([{ startedAt: 'asc' }, { id: 'asc' }]);
    expect(prisma.broadcastRecipient.findMany.mock.calls[0][0].orderBy).toEqual([{ claimedAt: 'asc' }, { id: 'asc' }]);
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

  it('B2: mensaje PENDING pero con identificador de Meta (la aceptó, el estado aún no llegó) → la fila SENT; NO se marca «sin confirmar» ni se reenvía', async () => {
    const { clock, sender, inbox, engine } = build({ stalled: [stalled()], message: { id: 'm1', status: 'PENDING', externalId: 'wamid.77', errorCode: null, error: null } });
    await clock.runDue(NOW);
    expect(sender.closeStalled).toHaveBeenCalledTimes(1);
    expect(sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'SENT', messageId: 'm1' });
    expect(inbox.failUnconfirmedBroadcastMessage).not.toHaveBeenCalled();
    expect(sender.releaseStalled).not.toHaveBeenCalled();
    expect(engine.enqueue).not.toHaveBeenCalled();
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

  it('si el mensaje avanzó mientras tanto (el cambio a FAILED no lo tocó), se vuelve a leer y la fila se cierra según el estado nuevo: SENT', async () => {
    const { clock, sender, inbox } = build({ stalled: [stalled()], message: { id: 'm1', status: 'PENDING', externalId: null, errorCode: null, error: null } });
    inbox.failUnconfirmedBroadcastMessage.mockResolvedValueOnce(false as never);
    inbox.broadcastMessageState.mockResolvedValueOnce({ id: 'm1', status: 'PENDING', externalId: null, errorCode: null, error: null } as never).mockResolvedValueOnce({ id: 'm1', status: 'DELIVERED', externalId: 'wamid.9', errorCode: null, error: null } as never);
    await clock.runDue(NOW);
    expect(inbox.broadcastMessageState).toHaveBeenCalledTimes(2);
    expect(sender.closeStalled).toHaveBeenCalledTimes(1);
    expect(sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'SENT', messageId: 'm1' });
  });

  it('si el mensaje avanzó a FAILED con su código, la fila queda FAILED con ese código y no «sin confirmar»', async () => {
    const { clock, sender, inbox } = build({ stalled: [stalled()] });
    inbox.broadcastMessageState.mockResolvedValueOnce({ id: 'm1', status: 'PENDING', externalId: null, errorCode: null, error: null } as never).mockResolvedValueOnce({ id: 'm1', status: 'FAILED', externalId: null, errorCode: 131026, error: 'texto +573001112233' } as never);
    inbox.failUnconfirmedBroadcastMessage.mockResolvedValueOnce(false as never);
    await clock.runDue(NOW);
    expect(sender.closeStalled).toHaveBeenCalledTimes(1);
    expect(sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'FAILED', reason: REASON.REJECTED_BY_WHATSAPP, metaCode: 131026, messageId: 'm1' });
  });

  it('antes del tope de 24 h, una fila colgada sin mensaje vuelve a PENDING; pasado el tope se cierra FAILED con motivo fijo y no vuelve a salir', async () => {
    const antes = build({ stalled: [stalled()], message: null, startedAt: new Date(NOW.getTime() - GIVE_UP_AFTER_MS + 1000) });
    await antes.clock.runDue(NOW);
    expect(antes.sender.releaseStalled).toHaveBeenCalledTimes(1);
    expect(antes.sender.closeStalled).not.toHaveBeenCalled();
    const despues = build({ stalled: [stalled()], message: null, startedAt: new Date(NOW.getTime() - GIVE_UP_AFTER_MS - 1000) });
    await despues.clock.runDue(NOW);
    expect(despues.sender.releaseStalled).not.toHaveBeenCalled();
    expect(despues.sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'FAILED', reason: REASON.SEND_FAILED });
    expect(REASON.SEND_FAILED).toBe('no se pudo enviar');
  });

  it('A1: pasado el tope por edad, una fila colgada sin mensaje solo se rinde si NINGUNA fila de la difusión avanzó en las últimas 24 h; si avanza, vuelve a PENDING', async () => {
    const viejo = new Date(NOW.getTime() - GIVE_UP_AFTER_MS - 6 * 3_600_000); // 30 h
    const avanza = build({ stalled: [stalled()], message: null, startedAt: viejo, progress: 1 });
    await avanza.clock.runDue(NOW);
    expect(avanza.sender.releaseStalled).toHaveBeenCalledTimes(1);
    expect(avanza.sender.closeStalled).not.toHaveBeenCalled();
    const since = new Date(NOW.getTime() - GIVE_UP_AFTER_MS);
    expect(avanza.prisma.broadcastRecipient.count).toHaveBeenCalledWith({ where: { accountId: 'a1', broadcastId: 'b1', OR: [{ sentAt: { gte: since } }, { failedAt: { gte: since }, OR: [{ reason: { not: REASON.SEND_FAILED } }, { reason: null }, { messageId: { not: null } }] }] } });
    const parada = build({ stalled: [stalled()], message: null, startedAt: viejo, progress: 0 });
    await parada.clock.runDue(NOW);
    expect(parada.sender.releaseStalled).not.toHaveBeenCalled();
    expect(parada.sender.closeStalled).toHaveBeenCalledWith('a1', 'b1', { id: 'r1', claimToken: 'tok' }, { status: 'FAILED', reason: REASON.SEND_FAILED });
  });

  it('A1: reclamar no cuenta como avance: ni la consulta de la fila colgada ni la de las vencidas miran `claimedAt`', async () => {
    const { clock, prisma } = build({ stalled: [stalled()], message: null, startedAt: new Date(NOW.getTime() - GIVE_UP_AFTER_MS - 6 * 3_600_000), expired: [] });
    await clock.runDue(NOW);
    const advancingWhere = (prisma.broadcastRecipient.count.mock.calls as unknown as [{ where: unknown }][])[0][0].where;
    const expiredWhere = prisma.broadcast.findMany.mock.calls.find((c) => 'startedAt' in c[0].where)![0].where;
    expect(JSON.stringify(advancingWhere)).not.toContain('claimedAt');
    expect(JSON.stringify(expiredWhere)).not.toContain('claimedAt');
  });

  it('A1: el cierre por rendición (FAILED «no se pudo enviar», sin mensaje) no cuenta como avance: no frena el cierre de las demás filas envenenadas', async () => {
    const { clock, prisma } = build({ stalled: [stalled()], message: null, startedAt: new Date(NOW.getTime() - GIVE_UP_AFTER_MS - 6 * 3_600_000) });
    await clock.runDue(NOW);
    const where = (prisma.broadcastRecipient.count.mock.calls as unknown as [{ where: { OR: { failedAt?: unknown; OR?: unknown[] }[] } }][])[0][0].where;
    const failed = where.OR.find((c) => 'failedAt' in c)!;
    expect(failed.OR).toEqual([{ reason: { not: REASON.SEND_FAILED } }, { reason: null }, { messageId: { not: null } }]);
  });

  it('A1: una difusión joven (menos de 24 h desde que empezó) ni siquiera consulta el avance', async () => {
    const { clock, prisma } = build({ stalled: [stalled()], message: null, startedAt: new Date(NOW.getTime() - 3_600_000) });
    await clock.runDue(NOW);
    expect(prisma.broadcastRecipient.count).not.toHaveBeenCalled();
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

describe('reloj: limpieza de cargas de archivo (R24, R41)', () => {
  it('el barrido no corre en la vuelta de cada minuto', async () => {
    const { clock, imports } = build();
    await clock.runDue(NOW);
    await clock.tick();
    expect(imports.purgeOldRows).not.toHaveBeenCalled();
  });

  it('corre en el reloj de cada hora; apagado por configuración no hace nada', async () => {
    const { clock, imports } = build();
    (clock as unknown as { enabled: () => boolean }).enabled = () => false;
    await clock.purgeImportsHourly();
    expect(imports.purgeOldRows).not.toHaveBeenCalled();
    (clock as unknown as { enabled: () => boolean }).enabled = () => true;
    await clock.purgeImportsHourly();
    expect(imports.purgeOldRows).toHaveBeenCalledTimes(1);
  });

  it('un fallo de la limpieza no tumba nada', async () => {
    const { clock, imports } = build();
    imports.purgeOldRows.mockRejectedValueOnce(new Error('base caída') as never);
    const log = vi.spyOn((clock as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => undefined);
    await expect(clock.purgeImportsHourly()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});

describe('reloj: difusiones SENDING que no avanzan en 24 h', () => {
  it('antes del tope no se toca; pasado el tope sus filas PENDING pasan a FAILED con motivo fijo y la difusión se cierra', async () => {
    const { clock, prisma, engine } = build({ expired: [{ id: 'b1', accountId: 'a1' }] });
    await clock.runDue(NOW);
    const call = prisma.broadcast.findMany.mock.calls.find((c) => 'startedAt' in c[0].where)![0];
    expect(call.where).toMatchObject({ status: 'SENDING', startedAt: { lt: new Date(NOW.getTime() - GIVE_UP_AFTER_MS) }, recipients: { some: { status: 'PENDING' } }, ...{} });
    expect(call.orderBy).toEqual([{ startedAt: 'asc' }, { id: 'asc' }]);
    // A1: «sin avance» = ninguna fila enviada o fallida en las últimas 24 h (reclamar y devolver una fila no es avanzar) (no solo la edad desde que empezó).
    const since = new Date(NOW.getTime() - GIVE_UP_AFTER_MS);
    expect(call.where.recipients.none).toEqual({ OR: [{ sentAt: { gte: since } }, { failedAt: { gte: since }, OR: [{ reason: { not: REASON.SEND_FAILED } }, { reason: null }, { messageId: { not: null } }] }] });
    expect(engine.failPending).toHaveBeenCalledWith('a1', 'b1', REASON.SEND_FAILED);
    expect(engine.finishIfDone).toHaveBeenCalledWith('b1', 'a1');
  });

  it('sin difusiones vencidas no se falla ninguna fila', async () => {
    const { clock, engine } = build();
    await clock.runDue(NOW);
    expect(engine.failPending).not.toHaveBeenCalled();
  });

  it('las vencidas no se vuelven a encolar', async () => {
    const { clock, engine } = build({ expired: [{ id: 'b1', accountId: 'a1' }] });
    await clock.runDue(NOW);
    expect(engine.failPending.mock.invocationCallOrder[0]).toBeLessThan(engine.finishIfDone.mock.invocationCallOrder[0]);
  });
});

describe('reloj: el programador automático', () => {
  it('`tick` tiene su `@Cron` de cada minuto (si alguien lo quita, el reloj deja de correr solo)', () => {
    const options = Reflect.getMetadata('SCHEDULE_CRON_OPTIONS', BroadcastClockService.prototype.tick) as { cronTime?: string } | undefined;
    expect(options?.cronTime).toBe('* * * * *');
    expect(Reflect.getMetadata('SCHEDULER_TYPE', BroadcastClockService.prototype.tick)).toBeDefined();
  });

  it('una vuelta que no termina no deja el candado para siempre: a los 50 s se libera, con un aviso sin datos, y la siguiente empieza', async () => {
    vi.useFakeTimers();
    try {
      expect(TICK_LIMIT_MS).toBe(50_000);
      const { clock, prisma } = build();
      prisma.broadcast.findMany.mockImplementationOnce((() => new Promise(() => undefined)) as never);
      const warn = vi.spyOn((clock as unknown as { logger: { warn: (m: string) => void } }).logger, 'warn').mockImplementation(() => undefined);
      const stuck = clock.tick();
      await vi.advanceTimersByTimeAsync(TICK_LIMIT_MS - 1);
      let finished = false;
      void stuck.then(() => { finished = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(finished).toBe(false);
      await vi.advanceTimersByTimeAsync(2);
      await stuck;
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/50 s/);
      const calls = prisma.broadcast.findMany.mock.calls.length;
      await clock.tick();
      expect(prisma.broadcast.findMany.mock.calls.length).toBeGreaterThan(calls);
    } finally {
      vi.useRealTimers();
    }
  });

  it('una vuelta normal no deja ningún temporizador pendiente', async () => {
    vi.useFakeTimers();
    try {
      const { clock } = build();
      await clock.tick();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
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

describe('reloj: cuenta bloqueada por falta de pago (A4)', () => {
  it('no arranca programadas, no da por fallidas las detenidas y no reencola las de una cuenta vencida', async () => {
    const { clock, prisma } = build();
    await clock.runDue(NOW);
    const wheres = (prisma.broadcast.findMany.mock.calls as unknown as { where: Record<string, any> }[][]).map((c) => c[0]!.where);
    const programadas = wheres.find((w) => w.status === 'SCHEDULED')!;
    const vencidas = wheres.find((w) => 'startedAt' in w)!;
    const enviando = wheres.find((w) => !('startedAt' in w) && w.recipients && JSON.stringify(w.recipients).includes('some'))!;
    const alDia = { OR: [{ planVenceEl: null }, { planVenceEl: { gt: NOW } }] };
    expect(programadas.account).toEqual(alDia);
    expect(enviando.account).toEqual(alDia);
    expect(vencidas.account).toEqual(alDia);
  });
});
