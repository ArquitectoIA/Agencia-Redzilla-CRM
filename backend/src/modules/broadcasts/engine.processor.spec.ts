import { BroadcastEngineProcessor } from './engine.processor.js';
import { BroadcastEngineService } from './engine.service.js';

const job = (data: unknown) => ({ data }) as never;

describe('procesador de la cola de difusiones', () => {
  const run = vi.fn();
  const processor = new BroadcastEngineProcessor({ run } as never);
  beforeEach(() => run.mockReset());

  it('un trabajo sin datos válidos se descarta sin tocar el motor ni la base', async () => {
    for (const bad of [{}, null, undefined, { broadcastId: 'b' }, { accountId: 'a' }, { broadcastId: '', accountId: 'a' }, { broadcastId: 'b', accountId: '  ' }, { broadcastId: 1, accountId: 'a' }]) {
      await expect(processor.process(job(bad))).resolves.toBeUndefined();
    }
    expect(run).not.toHaveBeenCalled();
  });

  it('un trabajo válido corre el motor con los dos identificadores', async () => {
    await processor.process(job({ broadcastId: 'b1', accountId: 'a1' }));
    expect(run).toHaveBeenCalledWith('b1', 'a1');
  });

  it('un error inesperado se relanza sin su texto (solo el nombre) para que no llegue a Redis', async () => {
    const failing = new BroadcastEngineProcessor({ run: () => Promise.reject(new TypeError('dato de +573001112233')) } as never);
    const err = await failing.process(job({ broadcastId: 'b1', accountId: 'a1' })).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('TypeError');
    expect((err as Error).cause).toBeUndefined();
  });
});

describe('motor: run exige los dos identificadores', () => {
  it('con identificadores vacíos no consulta la base', async () => {
    const prisma = { broadcast: { findFirst: vi.fn() } };
    const engine = new BroadcastEngineService(prisma as never, {} as never, {} as never, {} as never, { claimSize: 1, sendConcurrency: 1, sendsPerSecond: 1 });
    expect(await engine.run('', 'a')).toEqual({ state: 'skipped', claimed: 0, finished: false });
    expect(await engine.run('b', '')).toEqual({ state: 'skipped', claimed: 0, finished: false });
    expect(prisma.broadcast.findFirst).not.toHaveBeenCalled();
  });
});
