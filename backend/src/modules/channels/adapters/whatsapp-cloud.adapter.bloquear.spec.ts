import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** Bloquear en WhatsApp (API «Block Users» de Meta): qué se manda y cómo se explican las negativas. */
const crypto = { decrypt: () => JSON.stringify({ accessToken: 'TOKEN-SECRETO' }) };
const canal = { externalId: '1234', credentials: 'x' } as never;

function responder(status: number, json: unknown) {
  const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(json), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('WhatsApp: bloquear contacto', () => {
  const adapter = () => new WhatsAppCloudAdapter(crypto as never);

  it('bloquear manda POST a block_users con el número', async () => {
    const f = responder(200, { block_users: { added_users: [{ input: '57300', wa_id: '57300' }] } });
    await adapter().blockContact(canal, '57300', true);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/1234/block_users');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ messaging_product: 'whatsapp', block_users: [{ user: '57300' }] });
  });

  it('desbloquear usa DELETE', async () => {
    const f = responder(200, { block_users: { removed_users: [{ input: '57300' }] } });
    await adapter().blockContact(canal, '57300', false);
    expect((f.mock.calls[0] as [string, RequestInit])[1].method).toBe('DELETE');
  });

  it('si Meta rechaza al número explica la regla de las 24 h y no filtra el token', async () => {
    responder(200, { block_users: { failed_users: [{ errors: [{ message: 'Cannot block TOKEN-SECRETO user' }] }] } });
    const error = await adapter().blockContact(canal, '57300', true).catch((e: Error) => e);
    expect((error as Error).message).toContain('24 h');
    expect((error as Error).message).not.toContain('TOKEN-SECRETO');
  });

  it('un token vencido se dice claro', async () => {
    responder(401, { error: { code: 190, message: 'token' } });
    await expect(adapter().blockContact(canal, '57300', true)).rejects.toThrow('token de acceso');
  });

  it('sin conexión con Meta no se cuelga: avisa', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('red'))));
    await expect(adapter().blockContact(canal, '57300', true)).rejects.toThrow('No se pudo contactar a WhatsApp');
  });
});
