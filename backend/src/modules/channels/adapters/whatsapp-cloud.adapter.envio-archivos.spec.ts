import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppCloudAdapter } from './whatsapp-cloud.adapter.js';

describe('WhatsApp: armar el envío de un archivo', () => {
  const para = '573001234567';

  it('una imagen lleva su id en Meta y el texto como pie', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'IMAGE', media: { providerMediaId: 'M1' }, body: 'Mira' })).toEqual({
      messaging_product: 'whatsapp',
      to: para,
      type: 'image',
      image: { id: 'M1', caption: 'Mira' },
    });
  });

  it('una imagen sin texto no lleva pie', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'IMAGE', media: { providerMediaId: 'M1' } }).image).toEqual({ id: 'M1' });
  });

  it('un video lleva su pie', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'VIDEO', media: { providerMediaId: 'M2' }, body: 'Local' })).toMatchObject({ type: 'video', video: { id: 'M2', caption: 'Local' } });
  });

  it('un documento lleva su nombre y su pie', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'DOCUMENT', media: { providerMediaId: 'M3', fileName: 'catálogo.pdf' }, body: 'Catálogo' })).toMatchObject({
      type: 'document',
      document: { id: 'M3', filename: 'catálogo.pdf', caption: 'Catálogo' },
    });
  });

  it('un audio no lleva pie (WhatsApp no lo admite) aunque haya texto', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'AUDIO', media: { providerMediaId: 'M4' }, body: 'ignorado' }).audio).toEqual({ id: 'M4' });
  });

  it('un sticker sale como mensaje de tipo sticker con su id, sin texto de pie', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'STICKER', media: { providerMediaId: 'S1' }, body: 'ignorado' })).toEqual({
      messaging_product: 'whatsapp',
      to: para,
      type: 'sticker',
      sticker: { id: 'S1' },
    });
  });

  it('un sticker sin archivo subido no se arma como sticker (cae a texto, nunca a un sticker vacío)', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'STICKER', body: 'hola' }).type).toBe('text');
  });

  it('un archivo puede citar un mensaje', () => {
    expect(WhatsAppCloudAdapter.buildPayload(para, { type: 'IMAGE', media: { providerMediaId: 'M1' }, replyToExternalId: 'wamid.Z' })).toMatchObject({ context: { message_id: 'wamid.Z' } });
  });
});

describe('WhatsApp: subir un archivo a Meta', () => {
  afterEach(() => vi.unstubAllGlobals());
  const crypto = { decrypt: () => JSON.stringify({ accessToken: 'TOKEN-SECRETO' }) };
  const adapter = new WhatsAppCloudAdapter(crypto as never);
  const canal = { externalId: 'PN1', credentials: 'x' } as never;

  it('sube el archivo al número del canal con el token y devuelve el id que da Meta', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'MEDIA-9' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const id = await adapter.uploadMedia(canal, { data: Uint8Array.from([1, 2, 3]), mimeType: 'image/png', fileName: 'a.png' });
    expect(id).toBe('MEDIA-9');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/PN1\/media$/);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer TOKEN-SECRETO');
    const form = init.body as FormData;
    expect(form.get('messaging_product')).toBe('whatsapp');
    expect(form.get('type')).toBe('image/png');
    expect((form.get('file') as File).size).toBe(3);
  });

  it('un CSV se entrega a Meta como hoja de cálculo (Meta no admite text/csv y lo mandaría como .txt) y conserva su nombre .csv', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'MEDIA-CSV' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await adapter.uploadMedia(canal, { data: Uint8Array.from([97, 44, 98]), mimeType: 'text/csv', fileName: 'clientes.csv' });
    const form = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData;
    expect(form.get('type')).toBe('application/vnd.ms-excel');
    const archivo = form.get('file') as File;
    expect(archivo.type).toBe('application/vnd.ms-excel');
    expect(archivo.name).toBe('clientes.csv');
  });

  it('los demás tipos se entregan tal cual', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'M' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await adapter.uploadMedia(canal, { data: Uint8Array.from([1]), mimeType: 'text/plain', fileName: 'a.txt' });
    expect(((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData).get('type')).toBe('text/plain');
  });

  it('si Meta lo rechaza, el error sale en claro y sin el token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Bad TOKEN-SECRETO file', code: 100 } }), { status: 400 })));
    const err = await adapter.uploadMedia(canal, { data: Uint8Array.from([1]), mimeType: 'image/png', fileName: 'a.png' }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('Bad');
    expect((err as Error).message).not.toContain('TOKEN-SECRETO');
  });

  it('si no se llega a Meta, avisa que no respondió y no filtra el token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('boom TOKEN-SECRETO'))));
    const err = await adapter.uploadMedia(canal, { data: Uint8Array.from([1]), mimeType: 'image/png', fileName: 'a.png' }).catch((e: Error) => e);
    expect((err as Error).message).toContain('Meta no respondió');
    expect((err as Error).message).not.toContain('TOKEN-SECRETO');
  });
});
