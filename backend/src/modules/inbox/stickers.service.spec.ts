import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { StickersService } from './stickers.service.js';

/** Stickers de la cuenta: WebP que el equipo sube para enviarlos desde el selector de emojis. */
const FECHA = new Date('2026-12-04T10:00:00Z');
const WEBP = (() => {
  const d = new Uint8Array(64);
  d.set([0x52, 0x49, 0x46, 0x46], 0);
  d.set([0x57, 0x45, 0x42, 0x50], 8);
  d.set([0x56, 0x50, 0x38, 0x20], 12);
  d.set([0x9d, 0x01, 0x2a], 23); // marca de inicio del cuadro
  d.set([0x00, 0x02, 0x00, 0x02], 26); // 512×512
  return d;
})();

type Rol = 'OWNER' | 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER';

function setup(opts: { fila?: unknown; otras?: number } = {}) {
  const prisma = {
    messageAttachment: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(opts.fila === undefined ? { id: 's1', storageRef: 'acc-1/abc', messageId: null } : opts.fila),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'nuevo', createdAt: FECHA, ...data })),
      delete: vi.fn().mockResolvedValue({}),
      count: vi.fn().mockResolvedValue(opts.otras ?? 0),
    },
  };
  const storage = { remove: vi.fn().mockResolvedValue(undefined), read: vi.fn().mockResolvedValue(WEBP) };
  const inbox = { reservarEspacioYGuardar: vi.fn().mockResolvedValue('acc-1/abc'), liberarEspacio: vi.fn() };
  const service = new StickersService(prisma as never, storage as never, inbox as never);
  const run = <T>(fn: () => Promise<T>, role: Rol = 'ADVISOR') => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, prisma, storage, inbox, run };
}

describe('Listar los stickers', () => {
  it('trae solo imágenes WebP de la cuenta sin mensaje (los stickers), los más nuevos primero, sin la referencia del disco', async () => {
    const { service, prisma, run } = setup();
    await run(() => service.list());
    const arg = prisma.messageAttachment.findMany.mock.calls[0][0];
    expect(arg.where).toEqual({ accountId: 'acc-1', messageId: null, storageRef: { not: null }, status: 'READY', kind: 'IMAGE', mimeType: 'image/webp' });
    expect(arg.orderBy).toEqual({ createdAt: 'desc' });
    expect(arg.select).toEqual({ id: true, fileName: true, sizeBytes: true, createdAt: true });
  });
});

describe('Subir un sticker', () => {
  it('lo comprueba, lo guarda con el control de espacio y suelta lo reservado', async () => {
    const { service, prisma, inbox, run } = setup();
    const r = await run(() => service.upload({ data: WEBP, mimeType: 'image/webp', fileName: 'gato.webp' }));
    expect(inbox.reservarEspacioYGuardar).toHaveBeenCalledWith('acc-1', WEBP);
    expect(prisma.messageAttachment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { accountId: 'acc-1', kind: 'IMAGE', mimeType: 'image/webp', fileName: 'gato.webp', sizeBytes: WEBP.byteLength, storageRef: 'acc-1/abc', status: 'READY' } }),
    );
    expect(r).toMatchObject({ id: 'nuevo', fileName: 'gato.webp' });
    expect(inbox.liberarEspacio).toHaveBeenCalledWith('acc-1', WEBP.byteLength);
  });

  it('el observador no sube nada', async () => {
    const { service, inbox, run } = setup();
    await expect(run(() => service.upload({ data: WEBP, mimeType: 'image/webp' }), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(inbox.reservarEspacioYGuardar).not.toHaveBeenCalled();
  });

  it('un archivo que no es WebP se rechaza antes de guardar, diciendo que debe ser .webp', async () => {
    const { service, inbox, run } = setup();
    await expect(run(() => service.upload({ data: WEBP, mimeType: 'image/png' }))).rejects.toThrow(/WebP/);
    await expect(run(() => service.upload({ data: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]), mimeType: 'image/webp' }))).rejects.toBeInstanceOf(BadRequestException);
    expect(inbox.reservarEspacioYGuardar).not.toHaveBeenCalled();
  });

  it('si falla al registrarlo, el archivo guardado no se queda huérfano', async () => {
    const { service, prisma, storage, inbox, run } = setup();
    prisma.messageAttachment.create.mockRejectedValue(new Error('base caída'));
    await expect(run(() => service.upload({ data: WEBP, mimeType: 'image/webp' }))).rejects.toThrow('base caída');
    expect(storage.remove).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
    expect(inbox.liberarEspacio).toHaveBeenCalledWith('acc-1', WEBP.byteLength);
  });

  it('si no cabe en el espacio de la cuenta, sale el aviso tal cual y no queda nada', async () => {
    const { service, prisma, inbox, run } = setup();
    inbox.reservarEspacioYGuardar.mockRejectedValue(new BadRequestException('La cuenta llegó al límite'));
    await expect(run(() => service.upload({ data: WEBP, mimeType: 'image/webp' }))).rejects.toThrow('La cuenta llegó al límite');
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });
});

describe('Borrar un sticker', () => {
  it.each(['OWNER', 'ADMIN', 'MANAGER'] as Rol[])('%s puede: sale de la lista y el archivo se borra si ningún mensaje lo usa', async (rol) => {
    const { service, prisma, storage, run } = setup();
    await expect(run(() => service.remove('s1'), rol)).resolves.toEqual({ ok: true });
    expect(prisma.messageAttachment.delete).toHaveBeenCalledWith({ where: { id: 's1' } });
    expect(storage.remove).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
  });

  it.each(['ADVISOR', 'VIEWER'] as Rol[])('%s no puede', async (rol) => {
    const { service, prisma, run } = setup();
    await expect(run(() => service.remove('s1'), rol)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.messageAttachment.delete).not.toHaveBeenCalled();
  });

  it('si un mensaje ya enviado usa el mismo archivo, el archivo del disco se queda', async () => {
    const { service, storage, run } = setup({ otras: 1 });
    await run(() => service.remove('s1'), 'MANAGER');
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('solo se borran stickers de esta cuenta: uno ajeno o que no es sticker da «no existe»', async () => {
    const { service, prisma, run } = setup({ fila: null });
    await expect(run(() => service.remove('x'), 'MANAGER')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.messageAttachment.findFirst).toHaveBeenCalledWith({ where: { id: 'x', accountId: 'acc-1', messageId: null, kind: 'IMAGE', mimeType: 'image/webp' } });
  });
});

describe('Miniatura de un sticker', () => {
  it('lee el archivo del disco de la cuenta y lo entrega como WebP', async () => {
    const { service, storage, run } = setup();
    await expect(run(() => service.file('s1'))).resolves.toEqual({ data: WEBP, mimeType: 'image/webp' });
    expect(storage.read).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
  });

  it('uno ajeno o inexistente da «no existe» y no lee nada', async () => {
    const { service, storage, run } = setup({ fila: null });
    await expect(run(() => service.file('x'))).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.read).not.toHaveBeenCalled();
  });
});

describe('Añadir a mis stickers el de un mensaje del chat', () => {
  function conMensaje(opts: { mensaje?: unknown; yaGuardado?: unknown } = {}) {
    const base = setup();
    const message = { findFirst: vi.fn().mockResolvedValue(opts.mensaje === undefined ? { id: 'msg-12345678', type: 'IMAGE', payload: { kind: 'sticker' } } : opts.mensaje) };
    base.prisma.messageAttachment.findFirst.mockResolvedValue(opts.yaGuardado ?? null);
    const inbox = { ...base.inbox, getMedia: vi.fn().mockResolvedValue({ data: WEBP, mimeType: 'image/webp' }) };
    const service = new StickersService({ ...base.prisma, message } as never, base.storage as never, inbox as never);
    const run = <T>(fn: () => Promise<T>, role: Rol = 'ADVISOR') => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
    return { service, prisma: base.prisma, inbox, run };
  }

  it('guarda el sticker del mensaje con un nombre propio de ese mensaje', async () => {
    const { service, prisma, inbox, run } = conMensaje();
    const r = await run(() => service.addFromMessage('c1', 'msg-12345678'));
    expect(inbox.getMedia).toHaveBeenCalledWith('c1', 'msg-12345678');
    expect(prisma.messageAttachment.create.mock.calls[0][0].data).toMatchObject({ accountId: 'acc-1', kind: 'IMAGE', mimeType: 'image/webp', fileName: 'sticker-12345678.webp' });
    expect(r.yaEstaba).toBe(false);
  });

  it('si ya estaba guardado no lo repite', async () => {
    const { service, prisma, inbox, run } = conMensaje({ yaGuardado: { id: 's9', fileName: 'sticker-12345678.webp', sizeBytes: 64, createdAt: FECHA } });
    const r = await run(() => service.addFromMessage('c1', 'msg-12345678'));
    expect(r.yaEstaba).toBe(true);
    expect(inbox.getMedia).not.toHaveBeenCalled();
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('un mensaje que no es un sticker no se guarda', async () => {
    const { service, run } = conMensaje({ mensaje: { id: 'm', type: 'IMAGE', payload: null } });
    await expect(run(() => service.addFromMessage('c1', 'm'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el observador no puede guardar stickers', async () => {
    const { service, run } = conMensaje();
    await expect(run(() => service.addFromMessage('c1', 'msg-12345678'), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
