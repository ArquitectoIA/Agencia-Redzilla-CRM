import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** Contestar, rechazar y colgar una llamada en Meta (plan llamadas-fase-1-entrantes, T011). */
const crypto = { decrypt: () => JSON.stringify({ accessToken: 'TOKEN-SECRETO' }) };
const canal = { externalId: '1234', credentials: 'x' } as never;

function responder(status: number, json: unknown) {
  const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(json), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const cuerpo = (f: ReturnType<typeof responder>) => JSON.parse(((f.mock.calls[0] as [string, RequestInit])[1].body as string));

afterEach(() => vi.unstubAllGlobals());

describe('WhatsApp: acciones sobre una llamada', () => {
  const adapter = () => new WhatsAppCloudAdapter(crypto as never);
  const sdp = 'v=0\r\no=- 7 7 IN IP4 0.0.0.0\r\n';

  it('pre_accept manda la respuesta de audio a /calls con el token del canal', async () => {
    const f = responder(200, { messaging_product: 'whatsapp', success: true });
    await adapter().responderLlamada(canal, 'wacid.A1', sdp);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/1234/calls');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer TOKEN-SECRETO');
    expect(cuerpo(f)).toEqual({ messaging_product: 'whatsapp', call_id: 'wacid.A1', action: 'pre_accept', session: { sdp_type: 'answer', sdp } });
  });

  it('accept lleva EXACTAMENTE el mismo audio (SDP) que pre_accept', async () => {
    const f = responder(200, { success: true });
    await adapter().confirmarLlamada(canal, 'wacid.A1', sdp);
    expect(cuerpo(f)).toEqual({ messaging_product: 'whatsapp', call_id: 'wacid.A1', action: 'accept', session: { sdp_type: 'answer', sdp } });
  });

  it('reject y terminate solo llevan el id de la llamada', async () => {
    const f1 = responder(200, { success: true });
    await adapter().rechazarLlamada(canal, 'wacid.A1');
    expect(cuerpo(f1)).toEqual({ messaging_product: 'whatsapp', call_id: 'wacid.A1', action: 'reject' });
    const f2 = responder(200, { success: true });
    await adapter().terminarLlamada(canal, 'wacid.A1');
    expect(cuerpo(f2)).toEqual({ messaging_product: 'whatsapp', call_id: 'wacid.A1', action: 'terminate' });
  });

  it('si Meta dice que no, el error sale en español, sin el token y sin el SDP', async () => {
    responder(400, { error: { code: 138006, message: 'No call permission TOKEN-SECRETO', error_data: { details: 'sdp ' + sdp } } });
    const error = await adapter().responderLlamada(canal, 'wacid.A1', sdp).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('WhatsApp');
    expect((error as Error).message).not.toContain('TOKEN-SECRETO');
    expect((error as Error).message).not.toContain('o=- 7 7');
  });

  it('un token vencido se dice claro y un canal sin token no llama a Meta', async () => {
    responder(401, { error: { code: 190, message: 'token' } });
    await expect(adapter().rechazarLlamada(canal, 'wacid.A1')).rejects.toThrow('token de acceso');
    const f = responder(200, { success: true });
    await expect(adapter().terminarLlamada({ externalId: '1234', credentials: null } as never, 'wacid.A1')).rejects.toThrow('no tiene token');
    expect(f).not.toHaveBeenCalled();
  });

  it('un error de «ya aceptada» NO se toma por llamada terminada (un reintento legítimo no debe cerrar una llamada viva)', async () => {
    responder(400, { error: { code: 138000, message: 'Call already accepted' } });
    const error = await adapter().confirmarLlamada(canal, 'wacid.A1', sdp).catch((e: Error) => e);
    expect((error as Error & { llamadaTerminada?: boolean }).llamadaTerminada).toBeUndefined();
  });

  it('si la llamada ya no existe en Meta se avisa para cerrarla sin ruido', async () => {
    responder(400, { error: { code: 138001, message: 'Call not found' } });
    const error = await adapter().terminarLlamada(canal, 'wacid.A1').catch((e: Error) => e);
    expect((error as Error & { llamadaTerminada?: boolean }).llamadaTerminada).toBe(true);
  });
});
