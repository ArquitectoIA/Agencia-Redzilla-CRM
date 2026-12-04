import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService, MAX_ALMACENADO_POR_CUENTA } from './inbox.service.js';

/** P1-6 etapa 1: enviar imágenes, videos, audios y documentos desde la bandeja; el archivo queda guardado en la cuenta. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function setup(opts: { canSend?: boolean; windowOpen?: boolean; usado?: number; yaEnviado?: unknown; adjuntoCreado?: boolean } = {}) {
  const prisma = {
    message: { findFirst: vi.fn().mockResolvedValue(opts.yaEnviado ?? null) },
    messageAttachment: { create: vi.fn().mockResolvedValue({}), groupBy: vi.fn().mockResolvedValue([{ _max: { sizeBytes: opts.usado ?? 0 } }]), findFirst: vi.fn().mockResolvedValue(opts.adjuntoCreado ? { id: 'att' } : null) },
    conversation: { update: vi.fn().mockResolvedValue({}) },
    conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
    membership: { findFirst: vi.fn().mockResolvedValue({ createdAt: new Date() }) },
  };
  const storage = { save: vi.fn().mockResolvedValue('acc-1/abc'), remove: vi.fn().mockResolvedValue(undefined), read: vi.fn() };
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

describe('Enviar un archivo desde la bandeja', () => {
  it('guarda el archivo en la cuenta y lo manda con su texto como pie', async () => {
    const { service, storage, deliver, run } = setup();
    await run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png', fileName: 'foto.png', caption: '  Mira  ', clientId: 'cli-12345' }));
    expect(storage.save).toHaveBeenCalledWith('acc-1', PNG);
    expect(deliver).toHaveBeenCalledWith(
      'acc-1',
      'c1',
      expect.objectContaining({
        senderType: 'USER',
        senderUserId: 'u1',
        type: 'IMAGE',
        body: 'Mira',
        clientId: 'cli-12345',
        media: { storageRef: 'acc-1/abc', mimeType: 'image/png', fileName: 'foto.png', sizeBytes: PNG.byteLength, data: PNG },
      }),
    );
  });

  it('el observador no puede enviar archivos y no se guarda nada', async () => {
    const { service, storage, deliver, run } = setup();
    await expect(run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.save).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });

  it('fuera de la ventana de 24 h no se envía ni se guarda', async () => {
    const { service, storage, run } = setup({ windowOpen: false });
    await expect(run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }))).rejects.toMatchObject({ response: expect.objectContaining({ code: 'WINDOW_CLOSED' }) });
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('si el canal no deja enviar, se explica y no se guarda', async () => {
    const { service, storage, run } = setup({ canSend: false });
    await expect(run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('un tipo no permitido o un contenido que no corresponde se rechaza antes de guardar', async () => {
    const { service, storage, run } = setup();
    await expect(run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'text/html' }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'application/pdf' }))).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('si la cuenta llegó a su tope de espacio, avisa y no guarda', async () => {
    const { service, storage, run } = setup({ usado: MAX_ALMACENADO_POR_CUENTA - 5 });
    await expect(run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }))).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('justo con espacio para el archivo todavía lo guarda', async () => {
    const { service, storage, run } = setup({ usado: MAX_ALMACENADO_POR_CUENTA - PNG.byteLength });
    await run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }));
    expect(storage.save).toHaveBeenCalledTimes(1);
  });

  it('repetir el mismo envío devuelve el mensaje que ya existe, sin guardar otra copia', async () => {
    const { service, storage, deliver, run } = setup({ yaEnviado: { id: 'viejo' } });
    const r = await run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png', clientId: 'cli-12345' }));
    expect(r).toEqual({ id: 'viejo' });
    expect(storage.save).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });

  it('si el envío no se pudo crear, el archivo guardado se borra para no dejar basura', async () => {
    const { service, storage, deliver, run } = setup();
    deliver.mockRejectedValueOnce(new Error('base caída'));
    await expect(run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }))).rejects.toThrow('base caída');
    expect(storage.remove).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
  });

  it('un envío que WhatsApp rechazó se queda guardado (se puede reintentar) y cuenta como respuesta', async () => {
    const { service, storage, deliver, prisma, run } = setup();
    deliver.mockResolvedValueOnce({ id: 'f1', status: 'FAILED' } as never);
    await run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }));
    expect(storage.remove).not.toHaveBeenCalled();
    expect(prisma.conversation.update).toHaveBeenCalled();
  });
});

describe('Servir el archivo que se envió', () => {
  function conArchivo(adjunto: Record<string, unknown>) {
    const prisma = {
      message: { findFirst: vi.fn().mockResolvedValue({ id: 'm1', conversationId: 'c1', attachment: adjunto }) },
      conversation: { findFirstOrThrow: vi.fn() },
    };
    const storage = { read: vi.fn().mockResolvedValue(Uint8Array.from([7, 7])) };
    const fetchMedia = vi.fn();
    const service = new InboxService(prisma as never, { toAccount: vi.fn() } as never, {} as never, { adapter: () => ({ fetchMedia }) } as never, {} as never, storage as never);
    vi.spyOn(service, 'get').mockResolvedValue({ id: 'c1' } as never);
    const run = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role: 'ADVISOR', isPlatformAdmin: false }, fn);
    return { service, storage, fetchMedia, run };
  }

  it('un archivo enviado por el equipo sale del disco de la cuenta, sin pedirlo a WhatsApp', async () => {
    const { service, storage, fetchMedia, run } = conArchivo({ kind: 'IMAGE', mimeType: 'image/png', storageRef: 'acc-1/abc', providerMediaId: 'M1' });
    const r = await run(() => service.getMedia('c1', 'm1'));
    expect(storage.read).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
    expect(fetchMedia).not.toHaveBeenCalled();
    expect(r).toEqual({ data: Uint8Array.from([7, 7]), mimeType: 'image/png' });
  });

  it('un tipo que no es seguro para abrir no se sirve aunque esté en disco', async () => {
    const { service, run } = conArchivo({ kind: 'IMAGE', mimeType: 'text/html', storageRef: 'acc-1/abc' });
    await expect(run(() => service.getMedia('c1', 'm1'))).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});
