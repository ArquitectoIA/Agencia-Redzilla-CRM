import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/**
 * Cuando WhatsApp rechaza un envío, el motivo corto («Media upload error») no dice qué falló: la explicación viene en otros campos
 * (`error_user_msg`, `error_data.details`) y el código en `code` y `error_subcode`. Todo eso queda en el mensaje fallido.
 */
describe('WhatsApp: motivo completo cuando rechaza un envío', () => {
  afterEach(() => vi.unstubAllGlobals());
  const adapter = new WhatsAppCloudAdapter({ decrypt: () => JSON.stringify({ accessToken: 'TOKEN-SECRETO' }) } as never);
  const canal = { externalId: 'PN1', credentials: 'x' } as never;
  const enviar = () => adapter.send(canal, { recipient: '573001234567' }, { type: 'AUDIO', media: { providerMediaId: 'M1' } }).catch((e: Error) => e);
  const responder = (error: object, status = 400) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error }), { status })));

  it('trae el motivo corto, la explicación de Meta y el código', async () => {
    responder({ message: 'Media upload error', code: 131053, error_subcode: 2494, error_user_msg: 'No se pudo procesar el audio', error_data: { details: 'Audio file is not Ogg Opus' } });
    const err = await enviar();
    expect((err as Error).message).toBe('Media upload error · No se pudo procesar el audio · Audio file is not Ogg Opus (código 131053/2494)');
  });

  it('no repite un campo igual a otro y deja el texto en una línea', async () => {
    responder({ message: 'Media   upload\nerror', code: 131053, error_user_title: 'Media upload error', error_data: { details: 'Media upload error' } });
    expect(((await enviar()) as Error).message).toBe('Media upload error (código 131053)');
  });

  it('si solo viene el motivo corto, sigue saliendo con su código', async () => {
    responder({ message: 'Invalid parameter', code: 100 });
    expect(((await enviar()) as Error).message).toBe('Invalid parameter (código 100)');
  });

  it('sin cuerpo de error dice qué respondió WhatsApp', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    expect(((await enviar()) as Error).message).toBe('WhatsApp respondió 502');
  });

  it('nunca filtra el token, venga en el campo que venga', async () => {
    responder({ message: 'Bad TOKEN-SECRETO', code: 100, error_user_msg: 'otra TOKEN-SECRETO', error_data: { details: 'y TOKEN-SECRETO' } });
    const texto = ((await enviar()) as Error).message;
    expect(texto).not.toContain('TOKEN-SECRETO');
    expect(texto).toContain('***');
  });

  it('acota el texto para que quepa en el mensaje fallido', async () => {
    responder({ message: 'x'.repeat(2000), code: 100 });
    expect(((await enviar()) as Error).message.length).toBeLessThanOrEqual(500);
  });
});
