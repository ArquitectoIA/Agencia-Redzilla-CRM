import { BroadcastEngineService } from './engine.service.js';

/** A2: el motor avisa en vivo (`counters.notify`) cuando cierra filas pendientes y cuando el recuento al terminar falla. */
const OPTIONS = { claimSize: 5, sendConcurrency: 2, sendsPerSecond: 1000 };

function build(o: { moved?: number; locked?: number; finished?: number; recountFails?: boolean } = {}) {
  const tx = {
    broadcast: { updateMany: vi.fn(async () => ({ count: o.locked ?? 1 })) },
    broadcastRecipient: { updateMany: vi.fn(async () => ({ count: o.moved ?? 3 })) },
  };
  const prisma = {
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    $executeRaw: vi.fn(async () => o.finished ?? 1),
  };
  const counters = { notify: vi.fn(), recount: vi.fn(async () => { if (o.recountFails) throw new Error('la base se cayó'); }) };
  const engine = new BroadcastEngineService(prisma as never, {} as never, {} as never, {} as never, OPTIONS, counters as never);
  vi.spyOn((engine as unknown as { logger: { error: () => void } }).logger, 'error').mockImplementation(() => undefined);
  return { engine, counters };
}

describe('motor: aviso en vivo (A2)', () => {
  it('failPending avisa cuando pasó filas a FAILED', async () => {
    const { engine, counters } = build();
    await expect(engine.failPending('a1', 'b1', 'no se pudo enviar')).resolves.toBe(3);
    expect(counters.notify).toHaveBeenCalledWith('a1', 'b1');
  });

  it('failPending no avisa si no cambió nada (difusión ya no SENDING o sin pendientes)', async () => {
    const sin = build({ moved: 0 });
    await sin.engine.failPending('a1', 'b1', 'x');
    const noEnCurso = build({ locked: 0 });
    await noEnCurso.engine.failPending('a1', 'b1', 'x');
    expect(sin.counters.notify).not.toHaveBeenCalled();
    expect(noEnCurso.counters.notify).not.toHaveBeenCalled();
  });

  it('si el recuento al terminar falla, avisa igual (la difusión ya está FINISHED)', async () => {
    const { engine, counters } = build({ recountFails: true });
    await expect(engine.finishIfDone('b1', 'a1')).resolves.toBe(true);
    expect(counters.notify).toHaveBeenCalledWith('a1', 'b1');
  });

  it('si el recuento sale bien, el aviso lo da el propio recuento (no se duplica)', async () => {
    const { engine, counters } = build();
    await engine.finishIfDone('b1', 'a1');
    expect(counters.recount).toHaveBeenCalledWith('a1', 'b1');
    expect(counters.notify).not.toHaveBeenCalled();
  });
});
