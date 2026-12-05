import { ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

const convertir = vi.hoisted(() => vi.fn());
vi.mock('./audio-converter.js', () => ({ aNotaDeVoz: convertir }));

/** P1-6 etapa 3: enviar un archivo de la biblioteca sin volver a subirlo, y que lo que se envía quede en la biblioteca. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3, 4]);
const FILA = { id: 'f1', accountId: 'acc-1', messageId: null, kind: 'IMAGE', mimeType: 'image/png', fileName: 'catálogo.png', sizeBytes: PNG.byteLength, storageRef: 'acc-1/abc', status: 'READY' };

function setup(opts: { windowOpen?: boolean; canSend?: boolean; yaEnviado?: unknown; fila?: unknown } = {}) {
  const prisma = {
    message: { findFirst: vi.fn().mockResolvedValue(opts.yaEnviado ?? null) },
    messageAttachment: {
      groupBy: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(opts.fila === undefined ? FILA : opts.fila),
      create: vi.fn().mockResolvedValue({}),
    },
    conversation: { update: vi.fn().mockResolvedValue({}) },
    conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
    membership: { findFirst: vi.fn().mockResolvedValue({ createdAt: new Date() }) },
  };
  const storage = { save: vi.fn().mockResolvedValue('acc-1/nuevo'), remove: vi.fn().mockResolvedValue(undefined), read: vi.fn().mockResolvedValue(PNG) };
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

beforeEach(() => convertir.mockReset());

describe('Enviar un archivo de la biblioteca', () => {
  it('lo lee del disco y lo envía con su texto de pie, sin guardar otra copia ni contar espacio nuevo', async () => {
    const { service, prisma, storage, deliver, run } = setup();
    await run(() => service.sendFromLibrary('c1', 'f1', { caption: '  Mira  ', clientId: 'cli-12345' }));
    expect(prisma.messageAttachment.findFirst).toHaveBeenCalledWith({ where: { id: 'f1', accountId: 'acc-1', messageId: null, storageRef: { not: null }, status: 'READY', mimeType: { not: 'image/webp' } } });
    expect(storage.read).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
    expect(storage.save).not.toHaveBeenCalled();
    expect(deliver).toHaveBeenCalledWith(
      'acc-1',
      'c1',
      expect.objectContaining({
        senderType: 'USER',
        senderUserId: 'u1',
        type: 'IMAGE',
        body: 'Mira',
        clientId: 'cli-12345',
        media: { storageRef: 'acc-1/abc', mimeType: 'image/png', fileName: 'catálogo.png', sizeBytes: PNG.byteLength, data: PNG },
      }),
    );
    // Ya está en la biblioteca: no se vuelve a agregar.
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('un audio de la biblioteca se envía sin texto de pie', async () => {
    const { service, deliver, run } = setup({ fila: { ...FILA, kind: 'AUDIO', mimeType: 'audio/ogg', fileName: 'saludo.ogg' } });
    await run(() => service.sendFromLibrary('c1', 'f1', { caption: 'esto no va' }));
    expect(deliver).toHaveBeenCalledWith('acc-1', 'c1', expect.objectContaining({ type: 'AUDIO', body: undefined }));
  });

  it('el observador no envía', async () => {
    const { service, deliver, run } = setup();
    await expect(run(() => service.sendFromLibrary('c1', 'f1', {}), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('fuera de la ventana de 24 h, o con el canal sin conexión, no se envía ni se lee el archivo', async () => {
    const cerrada = setup({ windowOpen: false });
    await expect(cerrada.run(() => cerrada.service.sendFromLibrary('c1', 'f1', {}))).rejects.toMatchObject({ response: expect.objectContaining({ code: 'WINDOW_CLOSED' }) });
    const sinCanal = setup({ canSend: false });
    await expect(sinCanal.run(() => sinCanal.service.sendFromLibrary('c1', 'f1', {}))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(cerrada.storage.read).not.toHaveBeenCalled();
    expect(sinCanal.storage.read).not.toHaveBeenCalled();
  });

  it('un archivo que no existe, que es de otra cuenta o que ya salió de la biblioteca da «no existe»', async () => {
    const { service, deliver, run } = setup({ fila: null });
    await expect(run(() => service.sendFromLibrary('c1', 'otro', {}))).rejects.toBeInstanceOf(NotFoundException);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('repetir el mismo identificador de envío devuelve el mensaje que ya se mandó, sin mandarlo dos veces', async () => {
    const ya = { id: 'viejo', status: 'SENT' };
    const { service, deliver, run } = setup({ yaEnviado: ya });
    await expect(run(() => service.sendFromLibrary('c1', 'f1', { clientId: 'cli-12345' }))).resolves.toBe(ya);
    expect(deliver).not.toHaveBeenCalled();
  });

  it('si el archivo del disco ya no está, el aviso sale tal cual y no se crea ningún mensaje', async () => {
    const { service, storage, deliver, run } = setup();
    storage.read.mockRejectedValue(new NotFoundException('El archivo no existe'));
    await expect(run(() => service.sendFromLibrary('c1', 'f1', {}))).rejects.toBeInstanceOf(NotFoundException);
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe('Lo que se envía queda en la biblioteca', () => {
  it('un documento subido desde el equipo se agrega a la biblioteca compartiendo el mismo archivo del disco', async () => {
    const { service, prisma, run } = setup();
    await run(() => service.sendAttachment('c1', { data: PDF, mimeType: 'application/pdf', fileName: 'precios.pdf' }));
    expect(prisma.messageAttachment.create).toHaveBeenCalledWith({
      data: { accountId: 'acc-1', kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'precios.pdf', sizeBytes: PDF.byteLength, storageRef: 'acc-1/nuevo', status: 'READY' },
    });
  });

  it('una foto no se agrega: la biblioteca es solo de documentos', async () => {
    const { service, prisma, run } = setup();
    await run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png', fileName: 'foto.png' }));
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('un audio adjuntado tampoco se agrega', async () => {
    const { service, prisma, run } = setup();
    await run(() => service.sendAttachment('c1', { data: Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]), mimeType: 'audio/mpeg', fileName: 'a.mp3' }));
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('una nota de voz no se agrega: es de un solo uso', async () => {
    const { service, prisma, run } = setup();
    convertir.mockResolvedValue(Uint8Array.from([0x4f, 0x67, 0x67, 0x53, 1]));
    await run(() => service.sendAttachment('c1', { data: Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2]), mimeType: 'audio/webm', notaDeVoz: true }));
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('si el envío falló, no se agrega todavía (el reintento no deja repetidos)', async () => {
    const { service, prisma, deliver, run } = setup();
    deliver.mockResolvedValue({ id: 'new1', status: 'FAILED' } as never);
    await run(() => service.sendAttachment('c1', { data: PDF, mimeType: 'application/pdf' }));
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('si no se puede agregar a la biblioteca, el envío igual sale bien', async () => {
    const { service, prisma, run } = setup();
    prisma.messageAttachment.create.mockRejectedValue(new Error('base caída'));
    await expect(run(() => service.sendAttachment('c1', { data: PDF, mimeType: 'application/pdf' }))).resolves.toMatchObject({ id: 'new1' });
  });

  it('repetir el mismo identificador de envío no agrega otra copia a la biblioteca', async () => {
    const { service, prisma, run } = setup({ yaEnviado: { id: 'viejo', status: 'SENT' } });
    await run(() => service.sendAttachment('c1', { data: PDF, mimeType: 'application/pdf', clientId: 'cli-12345' }));
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });
});

describe('El espacio de la cuenta cuenta cada archivo una sola vez', () => {
  it('suma por archivo guardado, no por fila: el mensaje y su copia en la biblioteca comparten el mismo archivo', async () => {
    const { service, prisma, run } = setup();
    await run(() => service.sendAttachment('c1', { data: PNG, mimeType: 'image/png' }));
    expect(prisma.messageAttachment.groupBy).toHaveBeenCalledWith({ by: ['storageRef'], where: { accountId: 'acc-1', storageRef: { not: null } }, _max: { sizeBytes: true } });
  });
});
