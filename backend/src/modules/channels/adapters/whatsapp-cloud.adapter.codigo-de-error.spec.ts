import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** El código numérico de Meta viaja con el error de envío y con el aviso de estado fallido, para guardarlo en `Message.errorCode`. */
describe('WhatsApp: código de error de Meta', () => {
  afterEach(() => vi.unstubAllGlobals());
  const adapter = new WhatsAppCloudAdapter({ decrypt: () => JSON.stringify({ accessToken: 'TOKEN-SECRETO' }) } as never);
  const canal = { externalId: 'PN1', credentials: 'x' } as never;
  const enviar = () => adapter.send(canal, { recipient: '573001234567' }, { type: 'TEXT', body: 'hola' }).catch((e: Error & { code?: number }) => e);

  it('el envío rechazado lleva el código de Meta en el error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Invalid parameter', code: 131026 } }), { status: 400 })));
    const err = (await enviar()) as Error & { code?: number };
    expect(err.code).toBe(131026);
    expect(err.message).toBe('Invalid parameter (código 131026)');
  });

  it('sin código en la respuesta, el error no trae código', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    expect(((await enviar()) as Error & { code?: number }).code).toBeUndefined();
  });

  it('el aviso de estado fallido trae el código', () => {
    const channel = { accountId: 'acc1', channelId: 'ch1' };
    const { statuses } = WhatsAppCloudAdapter.parseWebhook(
      { entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, statuses: [{ id: 'wamid.1', status: 'failed', errors: [{ code: 131049, title: 'Healthy ecosystem' }] }] } }] }] } as never,
      () => channel,
    );
    expect(statuses[0]).toMatchObject({ status: 'FAILED', errorCode: 131049 });
  });

  it.each([3_000_000_000, 2 ** 31, 1.5, '131026', Number.NaN])('un código fuera del entero de 32 bits (%s) en el envío se trata como sin código', async (codigo) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Invalid parameter', code: codigo } }), { status: 400 })));
    expect(((await enviar()) as Error & { code?: number }).code).toBeUndefined();
  });

  it.each([3_000_000_000, 2 ** 31, 1.5, '131049'])('un código fuera del entero de 32 bits (%s) en el aviso de estado se trata como sin código', (codigo) => {
    const channel = { accountId: 'acc1', channelId: 'ch1' };
    const { statuses } = WhatsAppCloudAdapter.parseWebhook(
      { entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, statuses: [{ id: 'wamid.1', status: 'failed', errors: [{ code: codigo, title: 'x' }] }] } }] }] } as never,
      () => channel,
    );
    expect(statuses[0]?.errorCode).toBeUndefined();
    expect(statuses[0]).toMatchObject({ status: 'FAILED' });
  });

  it('un estado que no falló no trae código', () => {
    const channel = { accountId: 'acc1', channelId: 'ch1' };
    const { statuses } = WhatsAppCloudAdapter.parseWebhook(
      { entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, statuses: [{ id: 'wamid.1', status: 'delivered' }] } }] }] } as never,
      () => channel,
    );
    expect(statuses[0]?.errorCode).toBeUndefined();
  });
});
