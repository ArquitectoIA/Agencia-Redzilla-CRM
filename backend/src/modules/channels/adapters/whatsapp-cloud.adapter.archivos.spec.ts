import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_ARCHIVO_BYTES, WhatsAppCloudAdapter, type WhatsAppWebhook } from './whatsapp-cloud.adapter.js';

const channel = { accountId: 'acc1', channelId: 'ch1' };

function conUnMensaje(msg: Record<string, unknown>): WhatsAppWebhook {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'PN1' },
              contacts: [{ wa_id: '573001234567', profile: { name: 'Ana' } }],
              messages: [{ id: 'wamid.X', from: '573001234567', timestamp: '1764600000', ...msg } as never],
            },
          },
        ],
      },
    ],
  };
}
const traducir = (msg: Record<string, unknown>) => WhatsAppCloudAdapter.parseWebhook(conUnMensaje(msg), (id) => (id === 'PN1' ? channel : undefined)).messages;

describe('WhatsApp: archivos que llegan', () => {
  it('una imagen guarda el id del archivo en Meta y su tipo, y conserva el texto', () => {
    const [m] = traducir({ type: 'image', image: { id: 'MEDIA-1', mime_type: 'image/jpeg', caption: 'Foto del local' } });
    expect(m.type).toBe('IMAGE');
    expect(m.body).toBe('Foto del local');
    expect(m.media).toEqual({ kind: 'IMAGE', providerMediaId: 'MEDIA-1', mimeType: 'image/jpeg' });
  });

  it('un sticker es una imagen marcada como sticker', () => {
    const [m] = traducir({ type: 'sticker', sticker: { id: 'MEDIA-2', mime_type: 'image/webp' } });
    expect(m.media).toEqual({ kind: 'IMAGE', providerMediaId: 'MEDIA-2', mimeType: 'image/webp' });
    expect(m.payload).toEqual({ kind: 'sticker' });
  });

  it('una nota de voz se distingue de un archivo de audio por la marca voice de Meta', () => {
    expect(traducir({ type: 'audio', audio: { id: 'A1', mime_type: 'audio/ogg; codecs=opus', voice: true } })[0].payload).toEqual({ kind: 'audio', voice: true });
    expect(traducir({ type: 'audio', audio: { id: 'A2', mime_type: 'audio/mpeg' } })[0].payload).toEqual({ kind: 'audio', voice: false });
  });

  it('audio, video y documento también guardan su id (documento con su nombre)', () => {
    expect(traducir({ type: 'audio', audio: { id: 'A1', mime_type: 'audio/ogg; codecs=opus' } })[0].media).toMatchObject({ kind: 'AUDIO', providerMediaId: 'A1' });
    expect(traducir({ type: 'video', video: { id: 'V1', mime_type: 'video/mp4' } })[0].media).toMatchObject({ kind: 'VIDEO', providerMediaId: 'V1' });
    expect(traducir({ type: 'document', document: { id: 'D1', mime_type: 'application/pdf', filename: 'contrato.pdf' } })[0].media).toEqual({
      kind: 'DOCUMENT',
      providerMediaId: 'D1',
      mimeType: 'application/pdf',
      fileName: 'contrato.pdf',
    });
  });

  it('el texto que acompaña a un video o a un documento se conserva', () => {
    expect(traducir({ type: 'video', video: { id: 'V1', mime_type: 'video/mp4', caption: 'El local' } })[0].body).toBe('El local');
    expect(traducir({ type: 'document', document: { id: 'D1', mime_type: 'application/pdf', filename: 'a.pdf', caption: 'Mi cédula' } })[0].body).toBe('Mi cédula');
  });

  it('un mensaje de texto no trae archivo', () => {
    expect(traducir({ type: 'text', text: { body: 'Hola' } })[0].media).toBeUndefined();
  });
});

describe('WhatsApp: pedir un archivo a Meta', () => {
  afterEach(() => vi.unstubAllGlobals());
  const canal = { externalId: 'PN1', credentials: 'cifrado' } as never;
  const crypto = { decrypt: () => JSON.stringify({ accessToken: 'TOKEN' }) } as never;

  it('pide el enlace con el id y luego descarga el archivo con el mismo token', async () => {
    const fetchSim = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/archivo', mime_type: 'image/jpeg' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    vi.stubGlobal('fetch', fetchSim);
    const resultado = await new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'MEDIA-1');
    expect(fetchSim.mock.calls[0][0]).toMatch(/graph\.facebook\.com\/.+\/MEDIA-1$/);
    expect(fetchSim.mock.calls[0][1].headers.authorization).toBe('Bearer TOKEN');
    expect(fetchSim.mock.calls[1][0]).toBe('https://lookaside.fbsbx.com/archivo');
    expect(fetchSim.mock.calls[1][1].headers.authorization).toBe('Bearer TOKEN');
    expect(resultado.mimeType).toBe('image/jpeg');
    expect([...resultado.data]).toEqual([1, 2, 3]);
  });

  it('si Meta ya no tiene el archivo, falla con un mensaje claro', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'Media not found' } }), { status: 404 })));
    await expect(new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'MEDIA-X')).rejects.toThrow(/no está disponible/i);
  });

  it('un archivo más grande que el tope se rechaza antes de leerlo entero', async () => {
    const fetchSim = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/grande', mime_type: 'video/mp4' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200, headers: { 'content-length': String(MAX_ARCHIVO_BYTES + 1) } }));
    vi.stubGlobal('fetch', fetchSim);
    await expect(new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'MEDIA-G')).rejects.toThrow(/demasiado grande/i);
  });

  it('un video de 60 MB (más de lo que antes se aceptaba) se descarga y se entrega', async () => {
    const sesenta = String(60 * 1024 * 1024);
    const fetchSim = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/video', mime_type: 'video/mp4' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-length': sesenta } }));
    vi.stubGlobal('fetch', fetchSim);
    const r = await new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'MEDIA-V');
    expect(r.mimeType).toBe('video/mp4');
    expect([...r.data]).toEqual([1, 2, 3]);
  });

  it('el tope es 100 MB, lo máximo que Meta entrega: justo en el tope pasa, un byte más no', async () => {
    const con = (bytes: number) =>
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/v', mime_type: 'video/mp4' }), { status: 200 }))
        .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200, headers: { 'content-length': String(bytes) } }));
    const tope = 100 * 1024 * 1024;
    vi.stubGlobal('fetch', con(tope));
    await expect(new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'M1')).resolves.toBeDefined();
    vi.stubGlobal('fetch', con(tope + 1));
    await expect(new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'M2')).rejects.toThrow(/demasiado grande/i);
  });

  it('sin tamaño declarado, deja de leer en cuanto pasa del tope en vez de bajarlo entero', async () => {
    const MB = 1024 * 1024;
    const trozo = new Uint8Array(MB);
    let leidos = 0;
    // Un cuerpo «infinito» sin content-length: si se leyera entero, la prueba nunca terminaría.
    const cuerpo = new ReadableStream<Uint8Array>({
      pull(controller) {
        leidos += 1;
        controller.enqueue(trozo);
      },
    });
    const fetchSim = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/v', mime_type: 'video/mp4' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(cuerpo, { status: 200 }));
    vi.stubGlobal('fetch', fetchSim);
    await expect(new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'MEDIA-INF')).rejects.toThrow(/demasiado grande/i);
    expect(leidos).toBeLessThan(110);
  });

  it('un archivo que llega en varios trozos se entrega completo y en orden', async () => {
    const partes = [new Uint8Array([1, 2]), new Uint8Array([3]), new Uint8Array([4, 5, 6])];
    const cuerpo = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const p of partes) controller.enqueue(p);
        controller.close();
      },
    });
    const fetchSim = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/v', mime_type: 'video/mp4' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(cuerpo, { status: 200 }));
    vi.stubGlobal('fetch', fetchSim);
    const r = await new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'MEDIA-TROZOS');
    expect([...r.data]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('no descarga archivos de un enlace que no sea de Meta', async () => {
    const fetchSim = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ url: 'http://127.0.0.1:5432/secreto', mime_type: 'image/png' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSim);
    await expect(new WhatsAppCloudAdapter(crypto).fetchMedia(canal, 'MEDIA-Z')).rejects.toThrow();
    expect(fetchSim).toHaveBeenCalledTimes(1);
  });
});
