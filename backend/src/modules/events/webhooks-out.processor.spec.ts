import { WebhooksOutProcessor } from './webhooks-out.processor.js';

const base = { eventId: 'e1', accountId: 'acc-1', type: 'contact.created', occurredAt: '2026-12-05T10:00:00.000Z', payload: {} };

function setup(sub: object | null, result = { ok: true, blocked: false, statusCode: 200, error: null as string | null, durationMs: 5 }) {
  const prisma = { account: { findUnique: vi.fn(async () => ({ planVenceEl: null })) }, webhookSubscription: { findFirst: vi.fn(async () => sub), findMany: vi.fn(async () => [{ id: 'w1' }, { id: 'w2' }]) } };
  const delivery = { deliver: vi.fn(async () => result) };
  const queue = { addBulk: vi.fn(async () => []) };
  return { processor: new WebhooksOutProcessor(prisma as never, delivery as never, queue as never), prisma, delivery, queue };
}
const job = (data: object) => ({ data }) as never;

describe('WebhooksOutProcessor', () => {
  it('entrega solo al webhook del trabajo y de la cuenta del evento', async () => {
    const { processor, prisma, delivery } = setup({ id: 'w1', accountId: 'acc-1' });
    await processor.process(job({ ...base, subscriptionId: 'w1' }));
    expect(prisma.webhookSubscription.findFirst).toHaveBeenCalledWith({ where: { id: 'w1', accountId: 'acc-1', isActive: true } });
    expect(delivery.deliver).toHaveBeenCalledTimes(1);
  });

  it('si falla lanza error para que se reintente solo ese webhook', async () => {
    const { processor } = setup({ id: 'w1', accountId: 'acc-1' }, { ok: false, blocked: false, statusCode: 500, error: 'El destino respondió con el código 500', durationMs: 5 });
    await expect(processor.process(job({ ...base, subscriptionId: 'w1' }))).rejects.toThrow(/w1/);
  });

  it('una dirección bloqueada no se reintenta (nunca va a servir)', async () => {
    const { processor } = setup({ id: 'w1', accountId: 'acc-1' }, { ok: false, blocked: true, statusCode: null, error: 'bloqueada', durationMs: 1 });
    await expect(processor.process(job({ ...base, subscriptionId: 'w1' }))).resolves.toBeUndefined();
  });

  it('si el webhook se borró o se apagó mientras esperaba, no hace nada', async () => {
    const { processor, delivery } = setup(null);
    await processor.process(job({ ...base, subscriptionId: 'w1' }));
    expect(delivery.deliver).not.toHaveBeenCalled();
  });

  it('un trabajo viejo, sin webhook, se reparte uno por webhook', async () => {
    const { processor, queue, delivery } = setup(null);
    await processor.process(job(base));
    const jobs = (queue.addBulk.mock.calls[0] as unknown as [{ data: { subscriptionId: string } }[]])[0];
    expect(jobs.map((j) => j.data.subscriptionId)).toEqual(['w1', 'w2']);
    expect(delivery.deliver).not.toHaveBeenCalled();
  });
});
