import { EventsService } from './events.service.js';

function setup(subs = 0) {
  const at = new Date('2026-12-05T10:00:00Z');
  const prisma = {
    domainEvent: { createManyAndReturn: vi.fn(async ({ data }: { data: { accountId: string; type: string; payload: unknown }[] }) => data.map((d, i) => ({ id: `e${i}`, occurredAt: at, ...d }))) },
    webhookSubscription: { findMany: vi.fn(async () => Array.from({ length: subs }, (_, i) => ({ id: `w${i}` }))) },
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
    expect(prisma.webhookSubscription.findMany).toHaveBeenCalledTimes(1);
    expect(emitter.emit).toHaveBeenCalledTimes(3);
    expect(out.map((e) => e.payload)).toEqual([{ personId: 'a' }, { personId: 'b' }, { personId: 'c' }]);
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('con webhooks suscritos encola un trabajo por evento y por webhook, en un solo paso', async () => {
    const { service, queue } = setup(2);
    await service.publishMany('acc-1', 'contact.created', [{ personId: 'a' }, { personId: 'b' }]);
    expect(queue.addBulk).toHaveBeenCalledTimes(1);
    expect((queue.addBulk.mock.calls[0] as unknown as [unknown[]])[0]).toHaveLength(4);
  });

  it('sin eventos no toca nada', async () => {
    const { service, prisma } = setup(1);
    expect(await service.publishMany('acc-1', 'contact.created', [])).toEqual([]);
    expect(prisma.domainEvent.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('guarda cada evento con su cuenta, su tipo y su contenido, y lo emite con el nombre «domain.<tipo>» y el mismo sobre que devuelve', async () => {
    const { service, prisma, emitter } = setup(0);
    const out = await service.publishMany('acc-1', 'contact.created', [{ personId: 'a' }, { personId: 'b' }]);
    expect(prisma.domainEvent.createManyAndReturn).toHaveBeenCalledWith({
      data: [
        { accountId: 'acc-1', type: 'contact.created', payload: { personId: 'a' } },
        { accountId: 'acc-1', type: 'contact.created', payload: { personId: 'b' } },
      ],
      select: { id: true, occurredAt: true },
    });
    expect(out).toEqual([
      { eventId: 'e0', accountId: 'acc-1', type: 'contact.created', occurredAt: '2026-12-05T10:00:00.000Z', payload: { personId: 'a' } },
      { eventId: 'e1', accountId: 'acc-1', type: 'contact.created', occurredAt: '2026-12-05T10:00:00.000Z', payload: { personId: 'b' } },
    ]);
    expect(emitter.emit.mock.calls).toEqual([
      ['domain.contact.created', out[0]],
      ['domain.contact.created', out[1]],
    ]);
  });

  it('busca los webhooks de ESTA cuenta, activos y suscritos a ese tipo (ni de otras cuentas, ni apagados, ni de otros eventos)', async () => {
    const { service, prisma } = setup(0);
    await service.publishMany('acc-9', 'contact.created', [{ personId: 'a' }]);
    expect(prisma.webhookSubscription.findMany).toHaveBeenCalledWith({ where: { accountId: 'acc-9', isActive: true, events: { has: 'contact.created' } }, select: { id: true } });
  });

  it('cada evento y webhook se encola como «deliver» con el sobre, su webhook y 5 intentos con espera exponencial de 5 s', async () => {
    const { service, queue } = setup(2);
    const out = await service.publishMany('acc-1', 'contact.created', [{ personId: 'a' }, { personId: 'b' }]);
    expect(queue.addBulk).toHaveBeenCalledWith(
      out.flatMap((envelope) => ['w0', 'w1'].map((subscriptionId) => ({ name: 'deliver', data: { ...envelope, subscriptionId }, opts: { attempts: 5, backoff: { type: 'exponential', delay: 5000 } } }))),
    );
  });

  it('con webhooks suscritos igual emite dentro del monolito, y el orden de los sobres es el de los datos', async () => {
    const { service, emitter } = setup(3);
    const out = await service.publishMany('acc-1', 'contact.created', [{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(out.map((e) => e.payload)).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(emitter.emit).toHaveBeenCalledTimes(3);
  });
});
