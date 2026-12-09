import { describe, expect, it, vi } from 'vitest';
import { InboxService } from './inbox.service.js';

/** `deliver` con un archivo: se sube al canal, se guarda su id, se envía con él y queda visible en la conversación. */
function setup(opts: { uploadError?: Error; sendError?: Error } = {}) {
  const uploadMedia = vi.fn(async (..._a: unknown[]) => {
    if (opts.uploadError) throw opts.uploadError;
    return 'MEDIA-META-1';
  });
  const send = vi.fn(async (..._a: unknown[]) => {
    if (opts.sendError) throw opts.sendError;
    return { externalId: 'wamid.sent' };
  });
  const prisma = {
    conversation: {
      findFirstOrThrow: vi.fn().mockResolvedValue({ id: 'c1', channel: { id: 'ch1', type: 'WHATSAPP' }, person: { blockedAt: null, identifiers: [{ type: 'PHONE', value: '57300', retiredAt: null, createdAt: new Date() }] } }),
      update: vi.fn().mockResolvedValue({}),
    },
    message: {
      create: vi.fn().mockResolvedValue({ id: 'm1' }),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
    },
    messageAttachment: { update: vi.fn().mockResolvedValue({}) },
  };
  const realtime = { toAccount: vi.fn() };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, { prisma, channels: { adapter: () => ({ recipientIdentifier: ['PHONE'] }), send, uploadMedia }, realtime });
  return { service, prisma, send, uploadMedia, realtime };
}

const DATA = Uint8Array.from([1, 2, 3]);
const media = { storageRef: 'acc/abc', mimeType: 'image/png', fileName: 'foto.png', sizeBytes: 3, data: DATA };
const entregar = (service: InboxService, extra: Record<string, unknown> = {}) => service.deliver('acc', 'c1', { senderType: 'USER', type: 'IMAGE', media, ...extra } as never);
const ADJUNTO_VISIBLE = { attachment: { select: { id: true, kind: true, mimeType: true, fileName: true } } };

describe('Entregar un mensaje con archivo', () => {
  it('crea el mensaje con su adjunto ya guardado y se lo muestra al cliente sin el id interno de Meta', async () => {
    const { service, prisma } = setup();
    await entregar(service, { body: 'Mira' });
    const args = prisma.message.create.mock.calls[0][0];
    expect(args.data.type).toBe('IMAGE');
    expect(args.data.body).toBe('Mira');
    expect(args.data.attachment).toEqual({ create: { accountId: 'acc', kind: 'IMAGE', mimeType: 'image/png', fileName: 'foto.png', sizeBytes: 3, storageRef: 'acc/abc', status: 'READY' } });
    expect(args.include).toEqual(ADJUNTO_VISIBLE);
  });

  it('sube el archivo al canal, guarda el id que devuelve y lo envía con ese id', async () => {
    const { service, prisma, send, uploadMedia } = setup();
    await entregar(service, { body: 'Mira' });
    expect(uploadMedia).toHaveBeenCalledWith({ id: 'ch1', type: 'WHATSAPP' }, { data: DATA, mimeType: 'image/png', fileName: 'foto.png' });
    expect(prisma.messageAttachment.update).toHaveBeenCalledWith({ where: { messageId: 'm1' }, data: { providerMediaId: 'MEDIA-META-1' } });
    expect(send).toHaveBeenCalledWith(
      expect.anything(),
      { recipient: '57300', recipientType: 'PHONE' },
      expect.objectContaining({ type: 'IMAGE', body: 'Mira', media: { providerMediaId: 'MEDIA-META-1', fileName: 'foto.png' } }),
    );
  });

  it('el mensaje enviado vuelve con su adjunto, tanto al marcarlo enviado como al marcarlo fallido', async () => {
    const { service, prisma } = setup();
    await entregar(service);
    expect(prisma.message.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'SENT', externalId: 'wamid.sent' }, include: ADJUNTO_VISIBLE }));
    const fallido = setup({ sendError: new Error('Meta dijo no') });
    await entregar(fallido.service);
    expect(fallido.prisma.message.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }), include: ADJUNTO_VISIBLE }));
  });

  it('la fila de la lista dice «Imagen» cuando no hay texto, y el texto cuando lo hay', async () => {
    const sinTexto = setup();
    await entregar(sinTexto.service);
    expect(sinTexto.prisma.conversation.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lastMessagePreview: 'Imagen' }) }));
    const conTexto = setup();
    await entregar(conTexto.service, { body: 'Mira esto' });
    expect(conTexto.prisma.conversation.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lastMessagePreview: 'Mira esto' }) }));
  });

  it('si WhatsApp rechaza la subida, el mensaje queda no enviado con el motivo y no se manda nada', async () => {
    const { service, prisma, send } = setup({ uploadError: new Error('Formato no admitido') });
    const r = await entregar(service);
    expect(r).toMatchObject({ status: 'FAILED', error: 'Formato no admitido' });
    expect(prisma.messageAttachment.update).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('un mensaje de texto sigue igual: sin adjunto y sin subir nada', async () => {
    const { service, prisma, uploadMedia } = setup();
    await service.deliver('acc', 'c1', { senderType: 'USER', type: 'TEXT', body: 'hola' });
    const args = prisma.message.create.mock.calls[0][0];
    expect(args.data.attachment).toBeUndefined();
    expect(args.include).toBeUndefined();
    expect(uploadMedia).not.toHaveBeenCalled();
  });
});
