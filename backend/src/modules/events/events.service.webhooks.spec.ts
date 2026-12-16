import { EventsService } from './events.service.js';

function setup(subs: string[]) {
  const prisma = {
    domainEvent: { create: vi.fn(async ({ data }: { data: object }) => ({ id: 'e1', occurredAt: new Date('2026-12-05T10:00:00Z'), ...data })) },
    webhookSubscription: { findMany: vi.fn(async () => subs.map((id) => ({ id }))) },
  };
  const queue = { add: vi.fn(), addBulk: vi.fn(async () => []) };
  return { service: new EventsService(prisma as never, { emit: vi.fn() } as never, queue as never), prisma, queue };
}

describe('EventsService.publish: un trabajo por webhook (E3)', () => {
  it('cada webhook suscrito recibe su propio trabajo, así un fallo no repite el evento en los demás', async () => {
    const { service, queue } = setup(['w1', 'w2']);
    await service.publish('acc-1', 'message.received', { conversationId: 'c1' });
    const jobs = (queue.addBulk.mock.calls[0] as unknown as [{ name: string; data: { subscriptionId: string; eventId: string }; opts: { attempts: number } }[]])[0];
    expect(jobs.map((j) => j.data.subscriptionId)).toEqual(['w1', 'w2']);
    expect(new Set(jobs.map((j) => j.data.eventId))).toEqual(new Set(['e1']));
    expect(jobs.every((j) => j.opts.attempts === 5)).toBe(true);
  });

  it('solo busca los webhooks activos de esa cuenta que piden ese evento', async () => {
    const { service, prisma } = setup([]);
    await service.publish('acc-1', 'contact.created', {});
    expect(prisma.webhookSubscription.findMany).toHaveBeenCalledWith({ where: { accountId: 'acc-1', isActive: true, events: { has: 'contact.created' } }, select: { id: true } });
  });

  it('sin webhooks no encola nada', async () => {
    const { service, queue } = setup([]);
    await service.publish('acc-1', 'contact.created', {});
    expect(queue.addBulk).not.toHaveBeenCalled();
  });
});
