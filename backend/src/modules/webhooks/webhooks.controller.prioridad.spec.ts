vi.mock('../../config/env.js', () => ({ env: () => ({ NODE_ENV: 'test', META_APP_SECRET: '', ALLOW_UNSIGNED_WEBHOOKS: true, WHATSAPP_VERIFY_TOKEN: 'v' }) }));

import { WebhooksController } from './webhooks.controller.js';

/**
 * Una difusión de miles de personas trae miles de estados por la misma cola que el chat. Los estados van con prioridad
 * menor (en BullMQ, mayor número = más tarde): con estados en espera, un mensaje entrante se procesa primero.
 */
describe('WebhooksController.receive: los estados esperan detrás de los mensajes', () => {
  const body = {
    entry: [
      {
        id: 'waba1',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'pn1' },
              contacts: [{ wa_id: '573001112233' }],
              messages: [{ id: 'wamid.in', from: '573001112233', timestamp: '1764600000', type: 'text', text: { body: 'hola' } }],
              statuses: [{ id: 'wamid.out', status: 'delivered' }],
            },
          },
        ],
      },
    ],
  };

  it('el estado se encola con prioridad menor y el mensaje entrante sin prioridad', async () => {
    const addBulk = vi.fn().mockResolvedValue([]);
    const channels = { mapByExternalIds: vi.fn().mockResolvedValue(new Map([['pn1', { accountId: 'acc1', channelId: 'ch1' }]])) };
    const controller = new WebhooksController({ addBulk } as never, channels as never, {} as never);
    await controller.receive({ rawBody: Buffer.from('{}'), headers: {} } as never, body as never);
    const jobs = addBulk.mock.calls[0]![0] as { name: string; opts: { priority?: number } }[];
    const mensaje = jobs.find((j) => j.name === 'message')!;
    const estado = jobs.find((j) => j.name === 'status')!;
    expect(mensaje.opts.priority ?? 0).toBe(0);
    expect(estado.opts.priority).toBeGreaterThan(0);
  });
});
