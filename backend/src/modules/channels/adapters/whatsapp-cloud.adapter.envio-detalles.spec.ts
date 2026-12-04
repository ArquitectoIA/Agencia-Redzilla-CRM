import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

/** Detalles del envío de archivos que las pruebas generales no fijan. */
const para = '573001234567';

describe('WhatsApp: detalles del archivo que se envía', () => {
  it('el nombre del archivo solo va en los documentos', () => {
    for (const type of ['IMAGE', 'VIDEO', 'AUDIO'] as const) {
      const payload = WhatsAppCloudAdapter.buildPayload(para, { type, media: { providerMediaId: 'M', fileName: 'x.bin' } });
      expect(payload[type.toLowerCase()]).not.toHaveProperty('filename');
    }
  });

  it('un audio también puede citar un mensaje', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'AUDIO', media: { providerMediaId: 'M' }, replyToExternalId: 'wamid.Z' })).toMatchObject({ context: { message_id: 'wamid.Z' } });
  });

  it('un texto de solo espacios no se manda como pie', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'IMAGE', media: { providerMediaId: 'M' }, body: '   ' }).image).toEqual({ id: 'M' });
  });

  it('un archivo sin su id de Meta se envía como texto y no como archivo vacío', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'IMAGE', body: 'hola' }).type).toBe('text');
  });
});

describe('WhatsApp: motivo de rechazo al subir', () => {
  afterEach(() => vi.unstubAllGlobals());
  const adapter = new WhatsAppCloudAdapter({ decrypt: () => JSON.stringify({ accessToken: 'TOKEN-SECRETO' }) } as never);
  const canal = { externalId: 'PN1', credentials: 'x' } as never;

  it('el texto de Meta llega entero: solo se limpian los espacios, no las letras', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Unsupported   media\ntype: file size', code: 131053 } }), { status: 400 })));
    const err = await adapter.uploadMedia(canal, { data: Uint8Array.from([1]), mimeType: 'image/png', fileName: 'a.png' }).catch((e: Error) => e);
    // El texto de Meta llega con los espacios limpios y sin perder letras (la subida compartida lo antecede y añade el código).
    expect((err as Error).message).toBe('WhatsApp no recibió el archivo: Unsupported media type: file size (código 131053)');
  });
});
