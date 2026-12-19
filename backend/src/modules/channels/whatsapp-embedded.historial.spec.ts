import { describe, expect, it, vi } from 'vitest';
import { pedirHistorial } from './whatsapp-embedded.js';

/** B2 · Meta entrega el historial del teléfono solo si se lo pide una vez, dentro de las 24 h de conectar. */
describe('pedirHistorial', () => {
  const respuesta = (status: number, cuerpo: unknown) => vi.fn(async () => new Response(JSON.stringify(cuerpo), { status }));

  it('pide el historial con el token en la cabecera (nunca en la dirección) y devuelve el identificador de la petición', async () => {
    const fetchFn = respuesta(200, { messaging_product: 'whatsapp', request_id: 'req-1' });
    const r = await pedirHistorial({ phoneNumberId: '111', accessToken: 'TOKEN-SECRETO-LARGO', version: 'v23.0' }, fetchFn as never);
    expect(r).toEqual({ ok: true, requestId: 'req-1' });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v23.0/111/smb_app_data');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ messaging_product: 'whatsapp', sync_type: 'history' });
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer TOKEN-SECRETO-LARGO');
    expect(url).not.toContain('TOKEN');
  });

  it('si Meta lo rechaza no lanza: devuelve el motivo, sin el token', async () => {
    const fetchFn = respuesta(400, { error: { message: 'Mensaje con TOKEN-SECRETO-LARGO dentro', code: 100 } });
    const r = await pedirHistorial({ phoneNumberId: '111', accessToken: 'TOKEN-SECRETO-LARGO', version: 'v23.0' }, fetchFn as never);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('TOKEN-SECRETO-LARGO');
  });

  it('si no se puede hablar con Meta tampoco lanza', async () => {
    const r = await pedirHistorial({ phoneNumberId: '111', accessToken: 'TOKEN-SECRETO-LARGO', version: 'v23.0' }, (async () => {
      throw new Error('red caída');
    }) as never);
    expect(r).toMatchObject({ ok: false });
  });
});
