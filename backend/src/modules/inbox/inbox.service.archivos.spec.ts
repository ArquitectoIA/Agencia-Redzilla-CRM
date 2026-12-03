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
      message: { findUnique: vi.fn().mockResolvedValue(null), create },
      conversation: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c1', status: 'OPEN', assigneeId: null, awaitingSince: null, referral: null }),
        update: vi.fn().mockResolvedValue({ id: 'c1' }),
      },
    };
    const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, { publish: vi.fn() } as never, { touch: vi.fn() } as never);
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
    const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, {} as never, channels as never);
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

  it('por ahora solo se sirven imágenes (y stickers) con un tipo de imagen seguro', async () => {
    const audio = setup({ mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'AUDIO', mimeType: 'audio/ogg' } } });
    await expect(como(() => audio.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(audio.fetchMedia).not.toHaveBeenCalled();
    const raro = setup({ fetchMedia: async () => ({ data: new Uint8Array([1]), mimeType: 'text/html' }) });
    await expect(como(() => raro.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('un video (o GIF) se sirve solo si es mp4 o 3gpp; un video con otro tipo se rechaza', async () => {
    const ok = setup({ mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'VIDEO', mimeType: 'video/mp4' } }, fetchMedia: async () => ({ data: new Uint8Array([9]), mimeType: 'video/mp4; codecs=avc1' }) });
    expect((await como(() => ok.service.getMedia('c1', 'm1'))).mimeType).toBe('video/mp4');
    const raro = setup({ mensaje: { id: 'm1', attachment: { ...ADJUNTO, kind: 'VIDEO', mimeType: 'video/x-flv' } }, fetchMedia: async () => ({ data: new Uint8Array([9]), mimeType: 'text/html' }) });
    await expect(como(() => raro.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    const imagenConTipoDeVideo = setup({ fetchMedia: async () => ({ data: new Uint8Array([9]), mimeType: 'video/mp4' }) });
    await expect(como(() => imagenConTipoDeVideo.service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('si el canal ya no tiene el archivo, se dice con claridad', async () => {
    const { service } = setup({ fetchMedia: async () => Promise.reject(new Error('El archivo ya no está disponible en WhatsApp')) });
    await expect(como(() => service.getMedia('c1', 'm1'))).rejects.toMatchObject({ message: 'El archivo ya no está disponible en WhatsApp' });
    await expect(como(() => service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(NotFoundException);
  });
});
