import { createHmac } from 'node:crypto';
import { Logger, UnauthorizedException } from '@nestjs/common';

const envState = vi.hoisted(() => ({
  values: { NODE_ENV: 'test', META_APP_SECRET: 'app-secret-de-prueba', ALLOW_UNSIGNED_WEBHOOKS: false, WHATSAPP_VERIFY_TOKEN: 'verify' } as Record<string, string | boolean>,
}));
vi.mock('../../config/env.js', () => ({ env: () => envState.values }));

import { WebhooksController } from './webhooks.controller.js';
import { avisosDeMeta } from './avisos-de-meta.js';

const secret = 'app-secret-de-prueba';
const firma = (key: string, raw: Buffer) => `sha256=${createHmac('sha256', key).update(raw).digest('hex')}`;

/** B2 · Los avisos de la app del teléfono entran por el mismo webhook firmado y van a la cola de entrada, uno por mensaje. */
const cuerpo = (field: string, value: Record<string, unknown>, phoneNumberId = 'pn1') => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'waba1', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { phone_number_id: phoneNumberId }, ...value } }] }],
});
const eco = cuerpo('smb_message_echoes', { message_echoes: [{ from: '573000000000', to: '573001112233', to_user_id: 'CO.1', id: 'wamid.eco1', timestamp: '1764600000', type: 'text', text: { body: 'hola' } }] });
const historial = cuerpo('history', {
  history: [{ metadata: { phase: 0, chunk_order: 1, progress: 55 }, threads: [{ id: '573001112233', context: { wa_id: '573001112233' }, messages: [{ from: '573001112233', id: 'wamid.h1', timestamp: '1760000000', type: 'text', text: { body: 'hola' } }] }] }],
});

function setup(mapa: [string, { accountId: string; channelId: string }][] = [['pn1', { accountId: 'acc1', channelId: 'ch1' }]]) {
  const addBulk = vi.fn().mockResolvedValue([]);
  const channels = { mapByExternalIds: vi.fn().mockResolvedValue(new Map(mapa)) };
  const controller = new WebhooksController({ addBulk } as never, channels as never, {} as never, { addBulk: vi.fn() } as never);
  const call = (body: unknown, header?: string) => {
    const raw = Buffer.from(JSON.stringify(body));
    return controller.receive({ rawBody: raw, headers: { 'x-hub-signature-256': header === 'firmar' ? firma(secret, raw) : header } } as never, body as never);
  };
  return { call, addBulk };
}
const trabajos = (addBulk: ReturnType<typeof vi.fn>) => (addBulk.mock.calls.flatMap((c) => c[0]) as { name: string; data: { kind: string; message?: { externalMessageId: string; accountId: string }; aviso?: { tipo: string } }; opts: { jobId?: string; attempts: number } }[]);

describe('WebhooksController.receive: coexistencia', () => {
  beforeEach(() => {
    envState.values = { NODE_ENV: 'test', META_APP_SECRET: secret, ALLOW_UNSIGNED_WEBHOOKS: false, WHATSAPP_VERIFY_TOKEN: 'verify' };
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('un eco con firma válida se encola como mensaje del teléfono, con id propio y estable (Meta reenvía y no se repite)', async () => {
    const { call, addBulk } = setup();
    await expect(call(eco, 'firmar')).resolves.toMatchObject({ received: 1 });
    const [t] = trabajos(addBulk);
    expect(t).toMatchObject({ name: 'phone', data: { kind: 'phone', message: { externalMessageId: 'wamid.eco1', accountId: 'acc1' } } });
    expect(t!.opts.jobId).toBe('eco-wamid.eco1');
    expect(t!.opts.jobId).not.toContain(':');
    expect(t!.opts.attempts).toBeGreaterThan(1); // los reintentos son lo que espera el eco si Redzy aún guarda su envío
  });

  it('el historial encola un trabajo por mensaje y otro con el avance, con ids estables', async () => {
    const { call, addBulk } = setup();
    await call(historial, 'firmar');
    const ts = trabajos(addBulk);
    expect(ts.map((t) => t.data.kind).sort()).toEqual(['history', 'phone']);
    expect(ts.find((t) => t.data.kind === 'phone')!.opts.jobId).toBe('hist-wamid.h1');
    expect(ts.find((t) => t.data.kind === 'history')!.data.aviso).toMatchObject({ tipo: 'avance' });
  });

  it('sin firma, o con una firma mala, se rechaza y no encola nada', async () => {
    const { call, addBulk } = setup();
    await expect(call(eco, undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(call(eco, 'sha256=00')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(addBulk).not.toHaveBeenCalled();
  });

  it('un número que no es de ninguna cuenta no encola nada (nunca llega a otra cuenta)', async () => {
    const { call, addBulk } = setup([]);
    await call(eco, 'firmar');
    expect(trabajos(addBulk)).toEqual([]);
  });

  it('el aviso de cada número va a SU cuenta y a su canal, no a otra', async () => {
    const { call, addBulk } = setup([['pn1', { accountId: 'acc1', channelId: 'ch1' }], ['pn2', { accountId: 'acc2', channelId: 'ch2' }]]);
    await call(cuerpo('smb_message_echoes', { message_echoes: [{ to: '573009998877', id: 'wamid.otro', timestamp: '1764600000', type: 'text', text: { body: 'x' } }] }, 'pn2'), 'firmar');
    expect(trabajos(addBulk)[0]!.data.message).toMatchObject({ accountId: 'acc2', channelId: 'ch2' });
  });

  it('los campos de la coexistencia son conocidos: no se registran como «otro tipo»', () => {
    expect(avisosDeMeta(eco as never, () => true)).toEqual([]);
    expect(avisosDeMeta(historial as never, () => true)).toEqual([]);
  });
});
