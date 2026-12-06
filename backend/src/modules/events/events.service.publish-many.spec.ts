import { EventsService } from './events.service.js';

function setup(subs = 0) {
  const at = new Date('2026-12-05T10:00:00Z');
  const prisma = {
    domainEvent: { createManyAndReturn: vi.fn(async ({ data }: { data: { accountId: string; type: string; payload: unknown }[] }) => data.map((d, i) => ({ id: `e${i}`, occurredAt: at, ...d }))) },
    webhookSubscription: { count: vi.fn(async () => subs) },
  };
  const emitter = { emit: vi.fn() };
  const queue = { add: vi.fn(), addBulk: vi.fn(async () => []) };
  return { service: new EventsService(prisma as never, emitter as never, queue as never), prisma, emitter, queue };
}

describe('EventsService.publishMany', () => {
  it('guarda todos los eventos de una vez, emite cada uno y mira los webhooks una sola vez', async () => {
    const { service, prisma, emitter, queue } = setup(0);
    const out = await service.publishMany('acc-1', 'contact.created', [{ personId: 'a' }, { personId: 'b' }, { personId: 'c' }]);
    expect(prisma.domainEvent.createManyAndReturn).toHaveBeenCalledTimes(1);
    expect(prisma.webhookSubscription.count).toHaveBeenCalledTimes(1);
    expect(emitter.emit).toHaveBeenCalledTimes(3);
    expect(out.map((e) => e.payload)).toEqual([{ personId: 'a' }, { personId: 'b' }, { personId: 'c' }]);
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('con webhooks suscritos los encola todos en un solo paso', async () => {
    const { service, queue } = setup(1);
    await service.publishMany('acc-1', 'contact.created', [{ personId: 'a' }, { personId: 'b' }]);
    expect(queue.addBulk).toHaveBeenCalledTimes(1);
    expect((queue.addBulk.mock.calls[0] as unknown as [unknown[]])[0]).toHaveLength(2);
  });

  it('sin eventos no toca nada', async () => {
    const { service, prisma } = setup(1);
    expect(await service.publishMany('acc-1', 'contact.created', [])).toEqual([]);
    expect(prisma.domainEvent.createManyAndReturn).not.toHaveBeenCalled();
  });
});
