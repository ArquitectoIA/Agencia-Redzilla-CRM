import { describe, expect, it, vi } from 'vitest';
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InboxService } from './inbox.service.js';
import type { InboundMessage } from '../channels/channel-adapter.js';

/** Imágenes y stickers recibidos: se guarda el id del archivo en Meta y se sirve a quien tiene acceso a la conversación. */
const base: InboundMessage = {
  accountId: 'acc-1',
  channelId: 'ch-1',
  externalMessageId: 'wamid.IMG',
  from: { identifiers: [{ type: 'PHONE', value: '57300' }] },
  type: 'IMAGE',
  timestamp: '2026-12-03T10:00:00.000Z',
};

describe('Recibir un archivo', () => {
  function ingerir() {
    const create = vi.fn().mockResolvedValue({ id: 'm1', type: 'IMAGE' });
    const prisma = {
      person: { findUnique: vi.fn().mockResolvedValue({ blockedAt: null }) },
      message: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create },
      conversation: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c1', status: 'OPEN', assigneeId: null, awaitingSince: null, referral: null }),
        update: vi.fn().mockResolvedValue({ id: 'c1' }),
      },
    };
    const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, { publish: vi.fn() } as never, { touch: vi.fn() } as never, {} as never, {} as never);
    return { service, create };
  }

  it('crea el adjunto junto con el mensaje, con el id del archivo en Meta pendiente de descargar', async () => {
    const { service, create } = ingerir();
    await service.ingestInbound({ ...base, media: { kind: 'IMAGE', providerMediaId: 'MEDIA-1', mimeType: 'image/jpeg' } }, 'p1');
    const args = create.mock.calls[0][0];
    expect(args.data.attachment).toEqual({
      create: { accountId: 'acc-1', kind: 'IMAGE', mimeType: 'image/jpeg', fileName: undefined, providerMediaId: 'MEDIA-1', status: 'PENDING' },
    });
    // Al cliente no se le manda el id de Meta: solo lo necesario para pedir el archivo a nuestro servidor.
    expect(args.include).toEqual({ attachment: { select: { id: true, kind: true, mimeType: true, fileName: true } } });
  });

  it('un mensaje sin archivo no crea adjunto', async () => {
    const { service, create } = ingerir();
    await service.ingestInbound({ ...base, type: 'TEXT', body: 'Hola' }, 'p1');
    expect(create.mock.calls[0][0].data.attachment).toBeUndefined();
  });
});

describe('Entregar el archivo de un mensaje', () => {
  const ADJUNTO = { kind: 'IMAGE', mimeType: 'image/jpeg', providerMediaId: 'MEDIA-1' };
  function setup(opts: { mensaje?: Record<string, unknown> | null; fetchMedia?: () => Promise<{ data: Uint8Array; mimeType: string }> } = {}) {
    const mensaje = opts.mensaje === undefined ? { id: 'm1', conversationId: 'c1', attachment: ADJUNTO } : opts.mensaje;
    const prisma = {
      message: { findFirst: vi.fn().mockResolvedValue(mensaje) },
      conversation: { findFirstOrThrow: vi.fn().mockResolvedValue({ id: 'c1', channel: { id: 'ch1', type: 'WHATSAPP' } }) },
    };
    const fetchMedia = vi.fn(opts.fetchMedia ?? (async () => ({ data: new Uint8Array([1, 2]), mimeType: 'image/jpeg' })));
    const channels = { adapter: () => ({ fetchMedia }) };
    const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, channels as never, {} as never, {} as never);
    // Quien no puede ver la conversación no llega aquí: get() ya lo rechaza.
    const get = vi.spyOn(service, 'get').mockResolvedValue({ id: 'c1' } as never);
    return { service, fetchMedia, get, prisma };
  }
  const como = <T>(fn: () => Promise<T>) => import('../../common/context/tenant-context.js').then(({ TenantContext }) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn));

  it('pide el archivo al canal por su id y lo devuelve con su tipo', async () => {
    const { service, fetchMedia, get } = setup();
    const r = await como(() => service.getMedia('c1', 'm1'));
    expect(get).toHaveBeenCalledWith('c1');
    expect(fetchMedia).toHaveBeenCalledWith({ id: 'ch1', type: 'WHATSAPP' }, 'MEDIA-1');
    expect(r.mimeType).toBe('image/jpeg');
    expect([...r.data]).toEqual([1, 2]);
  });

  it('sin mensaje en esa conversación o sin archivo: no encontrado', async () => {
    const a = setup({ mensaje: null });
    await expect(como(() => a.service.getMedia('c1', 'mX'))).rejects.toBeInstanceOf(NotFoundException);
    const b = setup({ mensaje: { id: 'm1', attachment: null } });
    await expect(como(() => b.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(NotFoundException);
    const c = setup({ mensaje: { id: 'm1', attachment: { ...ADJUNTO, providerMediaId: null } } });
    await expect(como(() => c.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('se sirven imágenes, audios y videos, cada uno solo con un tipo seguro de su clase', async () => {
    const audio = setup({
      mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'AUDIO', mimeType: 'audio/ogg; codecs=opus' } },
      fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType: 'audio/ogg; codecs=opus' }),
    });
    expect((await como(() => audio.service.getMedia('c1', 'm1'))).mimeType).toBe('audio/ogg');
    const video = setup({
      mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'VIDEO', mimeType: 'video/mp4' } },
      fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType: 'video/mp4' }),
    });
    expect((await como(() => video.service.getMedia('c1', 'm1'))).mimeType).toBe('video/mp4');
  });

  it('un tipo que no corresponde a su clase o que el navegador podría ejecutar se rechaza', async () => {
    const html = setup({ fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType: 'text/html' }) });
    await expect(como(() => html.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    const svg = setup({ fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType: 'image/svg+xml' }) });
    await expect(como(() => svg.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    // Un audio que llega como imagen (o al revés) no es lo que se anunció.
    const cruzado = setup({
      mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'AUDIO', mimeType: 'audio/ogg' } },
      fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType: 'image/png' }),
    });
    await expect(como(() => cruzado.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('un documento común (PDF, Word, Excel, texto…) se sirve con su tipo base', async () => {
    const pdf = setup({
      mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'DOCUMENT', mimeType: 'application/pdf' } },
      fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType: 'application/pdf' }),
    });
    await expect(como(() => pdf.service.getMedia('c1', 'm1'))).resolves.toMatchObject({ mimeType: 'application/pdf' });
  });

  it('un documento que el navegador podría ejecutar (html, svg, js, exe) se rechaza', async () => {
    for (const mimeType of ['text/html', 'image/svg+xml', 'application/javascript', 'application/x-msdownload', 'application/xhtml+xml']) {
      const doc = setup({
        mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'DOCUMENT', mimeType: 'application/pdf' } },
        fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType }),
      });
      await expect(como(() => doc.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    }
  });

  it('si el canal ya no tiene el archivo, se dice con claridad', async () => {
    const { service } = setup({ fetchMedia: async () => Promise.reject(new Error('El archivo ya no está disponible en WhatsApp')) });
    await expect(como(() => service.getMedia('c1', 'm1'))).rejects.toMatchObject({ message: 'El archivo ya no está disponible en WhatsApp' });
    await expect(como(() => service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(NotFoundException);
  });
});
