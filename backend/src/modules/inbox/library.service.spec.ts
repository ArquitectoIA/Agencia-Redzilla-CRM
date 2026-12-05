import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { LibraryService } from './library.service.js';

/** P1-6 etapa 3: biblioteca de archivos de la cuenta, para reusarlos sin volver a subirlos. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3, 4]);
const FECHA = new Date('2026-12-04T10:00:00Z');

type Rol = 'OWNER' | 'ADMIN' | 'MANAGER' | 'ADVISOR' | 'VIEWER';

function setup(opts: { fila?: unknown; otrasConElMismoArchivo?: number } = {}) {
  const prisma = {
    messageAttachment: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(opts.fila === undefined ? { id: 'f1', accountId: 'acc-1', storageRef: 'acc-1/abc', messageId: null } : opts.fila),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'nuevo', createdAt: FECHA, ...data })),
      delete: vi.fn().mockResolvedValue({}),
      count: vi.fn().mockResolvedValue(opts.otrasConElMismoArchivo ?? 0),
    },
  };
  const storage = { remove: vi.fn().mockResolvedValue(undefined) };
  const inbox = { reservarEspacioYGuardar: vi.fn().mockResolvedValue('acc-1/abc'), liberarEspacio: vi.fn() };
  const service = new LibraryService(prisma as never, storage as never, inbox as never);
  const run = <T>(fn: () => Promise<T>, role: Rol = 'ADVISOR') => TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, prisma, storage, inbox, run };
}

describe('Listar la biblioteca', () => {
  it('trae solo los archivos de la cuenta que no están pegados a un mensaje, los más nuevos primero, y solo lo que la pantalla necesita', async () => {
    const { service, prisma, run } = setup();
    prisma.messageAttachment.findMany.mockResolvedValue([{ id: 'f1', kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'precios.pdf', sizeBytes: 12, createdAt: FECHA }]);
    const r = await run(() => service.list());
    expect(r).toEqual([{ id: 'f1', kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'precios.pdf', sizeBytes: 12, createdAt: FECHA }]);
    expect(prisma.messageAttachment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1', messageId: null, storageRef: { not: null }, status: 'READY', mimeType: { not: 'image/webp' } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    );
    const select = prisma.messageAttachment.findMany.mock.calls[0][0].select;
    expect(select).toEqual({ id: true, kind: true, mimeType: true, fileName: true, sizeBytes: true, createdAt: true });
  });
});

describe('Subir un archivo a la biblioteca', () => {
  it('lo comprueba, lo guarda con el control de espacio y queda en la lista, sin enviarse a nadie', async () => {
    const { service, prisma, inbox, run } = setup();
    const r = await run(() => service.upload({ data: PDF, mimeType: 'application/pdf', fileName: 'catálogo.pdf' }));
    expect(inbox.reservarEspacioYGuardar).toHaveBeenCalledWith('acc-1', PDF);
    expect(prisma.messageAttachment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { accountId: 'acc-1', kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'catálogo.pdf', sizeBytes: PDF.byteLength, storageRef: 'acc-1/abc', status: 'READY' } }),
    );
    expect(r).toMatchObject({ id: 'nuevo', kind: 'DOCUMENT', fileName: 'catálogo.pdf', sizeBytes: PDF.byteLength });
    // El espacio reservado se suelta: ya cuenta en la base.
    expect(inbox.liberarEspacio).toHaveBeenCalledWith('acc-1', PDF.byteLength);
  });

  it('una foto también se guarda (la biblioteca es de cualquier archivo que WhatsApp acepte)', async () => {
    const { service, prisma, inbox, run } = setup();
    const r = await run(() => service.upload({ data: PNG, mimeType: 'image/png', fileName: 'foto.png' }));
    expect(inbox.reservarEspacioYGuardar).toHaveBeenCalledWith('acc-1', PNG);
    expect(prisma.messageAttachment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ kind: 'IMAGE', mimeType: 'image/png', fileName: 'foto.png' }) }));
    expect(r).toMatchObject({ kind: 'IMAGE' });
  });

  it('el observador no sube nada y no se guarda nada', async () => {
    const { service, inbox, run } = setup();
    await expect(run(() => service.upload({ data: PDF, mimeType: 'application/pdf' }), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(inbox.reservarEspacioYGuardar).not.toHaveBeenCalled();
  });

  it('un tipo o contenido no permitido se rechaza antes de guardar', async () => {
    const { service, inbox, run } = setup();
    await expect(run(() => service.upload({ data: PNG, mimeType: 'text/html' }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(run(() => service.upload({ data: PNG, mimeType: 'application/pdf' }))).rejects.toBeInstanceOf(BadRequestException);
    expect(inbox.reservarEspacioYGuardar).not.toHaveBeenCalled();
  });

  it('si no cabe en el espacio de la cuenta, el aviso del control de espacio sale tal cual y no queda nada', async () => {
    const { service, prisma, inbox, run } = setup();
    inbox.reservarEspacioYGuardar.mockRejectedValue(new BadRequestException('La cuenta llegó al límite'));
    await expect(run(() => service.upload({ data: PDF, mimeType: 'application/pdf' }))).rejects.toThrow('La cuenta llegó al límite');
    expect(prisma.messageAttachment.create).not.toHaveBeenCalled();
  });

  it('si falla al registrarlo en la base, el archivo guardado no se queda huérfano y se suelta el espacio', async () => {
    const { service, prisma, storage, inbox, run } = setup();
    prisma.messageAttachment.create.mockRejectedValue(new Error('base caída'));
    await expect(run(() => service.upload({ data: PDF, mimeType: 'application/pdf' }))).rejects.toThrow('base caída');
    expect(storage.remove).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
    expect(inbox.liberarEspacio).toHaveBeenCalledWith('acc-1', PDF.byteLength);
  });
});

describe('Borrar un archivo de la biblioteca', () => {
  it.each(['OWNER', 'ADMIN', 'MANAGER'] as Rol[])('%s puede: sale de la lista y el archivo se borra del disco si ningún mensaje lo usa', async (rol) => {
    const { service, prisma, storage, run } = setup();
    await expect(run(() => service.remove('f1'), rol)).resolves.toEqual({ ok: true });
    expect(prisma.messageAttachment.delete).toHaveBeenCalledWith({ where: { id: 'f1' } });
    expect(storage.remove).toHaveBeenCalledWith('acc-1', 'acc-1/abc');
  });

  it.each(['ADVISOR', 'VIEWER'] as Rol[])('%s no puede y no se borra nada', async (rol) => {
    const { service, prisma, storage, run } = setup();
    await expect(run(() => service.remove('f1'), rol)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.messageAttachment.delete).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('si un mensaje ya enviado usa ese mismo archivo, la fila sale de la lista pero el archivo del disco se queda (el mensaje lo sigue mostrando)', async () => {
    const { service, prisma, storage, run } = setup({ otrasConElMismoArchivo: 1 });
    await run(() => service.remove('f1'), 'MANAGER');
    expect(prisma.messageAttachment.delete).toHaveBeenCalledWith({ where: { id: 'f1' } });
    expect(prisma.messageAttachment.count).toHaveBeenCalledWith({ where: { accountId: 'acc-1', storageRef: 'acc-1/abc', id: { not: 'f1' } } });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('solo se borran archivos de la biblioteca de esta cuenta: uno ajeno o uno de un mensaje da «no existe»', async () => {
    const { service, prisma, storage, run } = setup({ fila: null });
    await expect(run(() => service.remove('de-otra-cuenta'), 'MANAGER')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.messageAttachment.findFirst).toHaveBeenCalledWith({ where: { id: 'de-otra-cuenta', accountId: 'acc-1', messageId: null } });
    expect(prisma.messageAttachment.delete).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });
});

describe('Miniatura de la biblioteca', () => {
  it('solo sirve imágenes de esta cuenta sin mensaje (ni stickers) y las lee del disco de la cuenta', async () => {
    const { service, prisma, storage, run } = setup({ fila: { id: 'f1', storageRef: 'acc-1/abc', mimeType: 'image/png' } });
    (storage as Record<string, unknown>).read = vi.fn().mockResolvedValue(PNG);
    const r = await run(() => service.file('f1'));
    expect(r).toEqual({ data: PNG, mimeType: 'image/png' });
    expect(prisma.messageAttachment.findFirst).toHaveBeenCalledWith({
      where: { id: 'f1', accountId: 'acc-1', messageId: null, kind: 'IMAGE', mimeType: { not: 'image/webp' }, storageRef: { not: null }, status: 'READY' },
    });
  });

  it('un archivo que no es imagen, ajeno o que ya no existe da «no existe»', async () => {
    const { service, run } = setup({ fila: null });
    await expect(run(() => service.file('x'))).rejects.toBeInstanceOf(NotFoundException);
  });
});
