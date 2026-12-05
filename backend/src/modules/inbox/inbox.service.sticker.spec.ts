import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** Enviar un sticker de la cuenta: sin volver a subirlo, sin texto, marcado como sticker. */
const WEBP = (() => {
  const d = new Uint8Array(64);
  d.set([0x52, 0x49, 0x46, 0x46], 0);
  d.set([0x57, 0x45, 0x42, 0x50], 8);
  d.set([0x56, 0x50, 0x38, 0x20], 12);
  return d;
})();
const FILA = { id: 's1', accountId: 'acc-1', messageId: null, kind: 'IMAGE', mimeType: 'image/webp', fileName: 'gato.webp', sizeBytes: WEBP.byteLength, storageRef: 'acc-1/abc', status: 'READY' };

function setup(opts: { windowOpen?: boolean; canSend?: boolean; yaEnviado?: unknown; fila?: unknown } = {}) {
  const prisma = {
    message: { findFirst: vi.fn().mockResolvedValue(opts.yaEnviado ?? null) },
    messageAttachment: { findFirst: vi.fn().mockResolvedValue(opts.fila === undefined ? FILA : opts.fila), create: vi.fn() },
    conversation: { update: vi.fn().mockResolvedValue({}) },
    conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
    membership: { findFirst: vi.fn().mockResolvedValue({ createdAt: new Date() }) },
  };
  const storage = { save: vi.fn(), remove: vi.fn(), read: vi.fn().mockResolvedValue(WEBP) };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, { publish: vi.fn() } as never, {} as never, {} as never, storage as never);
  vi.spyOn(service, 'get').mockResolvedValue({
    send: { canSend: opts.canSend ?? true, reason: opts.canSend === false ? 'CHANNEL_DISCONNECTED' : null },
    window: { isOpen: opts.windowOpen ?? true },
    awaitingSince: null,
    slaDueAt: null,
    firstResponseAt: null,
    aiState: 'PAUSED',
    assigneeId: 'u1',
  } as never);
  const deliver = vi.spyOn(service, 'deliver').mockResolvedValue({ id: 'new1', status: 'SENT' } as never);
  const run = <T>(fn: () => Promise<T>, role: 'ADVISOR' | 'VIEWER' = 'ADVISOR') => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, prisma, storage, deliver, run };
}

describe('Enviar un sticker', () => {
  it('lo lee del disco y lo entrega marcado como sticker, sin texto y sin guardar otra copia', async () => {
    const { service, prisma, storage, deliver, run } = setup();
    await run(() => service.sendSticker('c1', 's1', { clientId: 'cli-12345' }));
    expect(prisma.messageAttachment.findFirst).toHaveBeenCalledWith({ where: { id: 's1', accountId: 'acc-1', messageId: null, kind: 'IMAGE', mimeType: 'image/webp', storageRef: { not: null }, status: 'READY' } });
    expect(storage.read).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
    expect(storage.save).not.toHaveBeenCalled();
    expect(deliver).toHaveBeenCalledWith(
      'acc-1',
      'c1',
      expect.objectContaining({
        senderType: 'USER',
        senderUserId: 'u1',
        type: 'IMAGE',
        sticker: true,
        clientId: 'cli-12345',
        media: { storageRef: 'acc-1/abc', mimeType: 'image/webp', fileName: 'gato.webp', sizeBytes: WEBP.byteLength, data: WEBP },
      }),
    );
    expect(deliver.mock.calls[0][2]).not.toHaveProperty('body');
    // Un sticker no entra a la biblioteca de documentos.
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('el observador no envía', async () => {
    const { service, deliver, run } = setup();
    await expect(run(() => service.sendSticker('c1', 's1', {}), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('fuera de la ventana de 24 h, o con el canal sin conexión, no se envía ni se lee el archivo', async () => {
    const cerrada = setup({ windowOpen: false });
    await expect(cerrada.run(() => cerrada.service.sendSticker('c1', 's1', {}))).rejects.toMatchObject({ response: expect.objectContaining({ code: 'WINDOW_CLOSED' }) });
    const sinCanal = setup({ canSend: false });
    await expect(sinCanal.run(() => sinCanal.service.sendSticker('c1', 's1', {}))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(cerrada.storage.read).not.toHaveBeenCalled();
    expect(sinCanal.storage.read).not.toHaveBeenCalled();
  });

  it('un sticker que no existe, es de otra cuenta o no es un sticker da «no existe»', async () => {
    const { service, deliver, run } = setup({ fila: null });
    await expect(run(() => service.sendSticker('c1', 'otro', {}))).rejects.toBeInstanceOf(NotFoundException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('repetir el mismo identificador de envío devuelve el mensaje que ya se mandó', async () => {
    const ya = { id: 'viejo', status: 'SENT' };
    const { service, deliver, run } = setup({ yaEnviado: ya });
    await expect(run(() => service.sendSticker('c1', 's1', { clientId: 'cli-12345' }))).resolves.toBe(ya);
    expect(deliver).not.toHaveBeenCalled();
  });
});
