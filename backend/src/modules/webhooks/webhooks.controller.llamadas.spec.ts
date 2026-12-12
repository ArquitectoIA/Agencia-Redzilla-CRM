import { createHmac } from 'node:crypto';
import { Logger, UnauthorizedException } from '@nestjs/common';

const envState = vi.hoisted(() => ({
  values: { NODE_ENV: 'test', META_APP_SECRET: 'app-secret-de-prueba', ALLOW_UNSIGNED_WEBHOOKS: false, WHATSAPP_VERIFY_TOKEN: 'verify' } as Record<string, string | boolean>,
}));
vi.mock('../../config/env.js', () => ({ env: () => envState.values }));

import { WebhooksController } from './webhooks.controller.js';

const secret = 'app-secret-de-prueba';
const firma = (key: string, raw: Buffer) => `sha256=${createHmac('sha256', key).update(raw).digest('hex')}`;

const body = {
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'waba1',
      changes: [
        {
          field: 'calls',
          value: {
            metadata: { phone_number_id: 'pn1' },
            contacts: [{ wa_id: '573001112233', profile: { name: 'Ana' } }],
            calls: [{ id: 'wacid.A1', from: '573001112233', event: 'connect', timestamp: '1764600000', direction: 'USER_INITIATED', session: { sdp_type: 'offer', sdp: 'v=0' } }],
          },
        },
      ],
    },
  ],
};
const raw = Buffer.from(JSON.stringify(body));

function setup() {
  const addBulk = vi.fn().mockResolvedValue([]);
  const addCalls = vi.fn().mockResolvedValue([]);
  const channels = { mapByExternalIds: vi.fn().mockResolvedValue(new Map([['pn1', { accountId: 'acc1', channelId: 'ch1' }]])) };
  const controller = new WebhooksController({ addBulk } as never, channels as never, {} as never, { addBulk: addCalls } as never);
  const call = (header?: string) => controller.receive({ rawBody: raw, headers: header === undefined ? {} : { 'x-hub-signature-256': header } } as never, body as never);
  return { call, addBulk, addCalls };
}

describe('WebhooksController.receive: llamadas que entran', () => {
  beforeEach(() => {
    envState.values = { NODE_ENV: 'test', META_APP_SECRET: secret, ALLOW_UNSIGNED_WEBHOOKS: false, WHATSAPP_VERIFY_TOKEN: 'verify' };
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('con firma válida encola el aviso de llamada con un id propio y estable', async () => {
    const { call, addCalls } = setup();
    await expect(call(firma(secret, raw))).resolves.toEqual({ received: 1 });
    expect(addCalls).toHaveBeenCalledTimes(1);
    const [trabajos] = addCalls.mock.calls[0] as [{ name: string; data: { event: { tipo: string; callId: string; accountId: string } }; opts: { jobId: string } }[]];
    expect(trabajos).toHaveLength(1);
    expect(trabajos[0]!.name).toBe('call');
    expect(trabajos[0]!.data.event).toMatchObject({ tipo: 'connect', callId: 'wacid.A1', accountId: 'acc1' });
    expect(trabajos[0]!.opts.jobId).toBe('call_wacid.A1_connect');
    expect(trabajos[0]!.opts.jobId).not.toContain(':');
  });

  it('el mismo aviso repetido por Meta produce el mismo id de trabajo (la cola no lo duplica)', async () => {
    const { call, addCalls } = setup();
    await call(firma(secret, raw));
    await call(firma(secret, raw));
    const ids = addCalls.mock.calls.map((c) => (c[0] as { opts: { jobId: string } }[])[0]!.opts.jobId);
    expect(ids).toEqual(['call_wacid.A1_connect', 'call_wacid.A1_connect']);
  });

  it('con firma errónea responde no autorizado y no encola nada', async () => {
    const { call, addCalls, addBulk } = setup();
    await expect(call(firma('otro-secreto', raw))).rejects.toBeInstanceOf(UnauthorizedException);
    expect(addCalls).not.toHaveBeenCalled();
    expect(addBulk).not.toHaveBeenCalled();
  });

  it('un cuerpo sin llamadas no toca la cola de llamadas', async () => {
    const { addCalls } = setup();
    const sinLlamadas = { object: 'whatsapp_business_account', entry: [{ id: 'waba1', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'pn1' }, messages: [] } }] }] };
    const rawSin = Buffer.from(JSON.stringify(sinLlamadas));
    const channels = { mapByExternalIds: vi.fn().mockResolvedValue(new Map([['pn1', { accountId: 'acc1', channelId: 'ch1' }]])) };
    const controller = new WebhooksController({ addBulk: vi.fn().mockResolvedValue([]) } as never, channels as never, {} as never, { addBulk: addCalls } as never);
    await controller.receive({ rawBody: rawSin, headers: { 'x-hub-signature-256': firma(secret, rawSin) } } as never, sinLlamadas as never);
    expect(addCalls).not.toHaveBeenCalled();
  });
});
