import { Readable } from 'node:stream';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { LibraryController } from './library.controller.js';
import { UploadGate } from './upload-gate.js';

/** Punto de entrada para subir un archivo a la biblioteca: valida las cabeceras antes de leer el cuerpo. */
const PNG = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3];

function setup(contentLength?: number) {
  const upload = vi.fn().mockResolvedValue({ id: 'f1' });
  const remove = vi.fn().mockResolvedValue({ ok: true });
  const list = vi.fn().mockResolvedValue([]);
  const controller = new LibraryController({ upload, remove, list } as never, { subidas: new UploadGate() } as never);
  const req = Object.assign(Readable.from([Buffer.from(PNG)]), { headers: contentLength === undefined ? {} : { 'content-length': String(contentLength) } });
  const subir = (mime: string | undefined, nombre?: string) => controller.upload(req as never, mime, nombre);
  return { subir, upload, remove, list, controller };
}

describe('Subir a la biblioteca', () => {
  it('entrega al servicio el cuerpo, el tipo y el nombre ya decodificado', async () => {
    const { subir, upload } = setup();
    await subir('image/png', encodeURIComponent('catálogo 2026.png'));
    expect(upload).toHaveBeenCalledWith({ data: Uint8Array.from(PNG), mimeType: 'image/png', fileName: 'catálogo 2026.png' });
  });

  it('sin tipo o con un tipo que WhatsApp no acepta, se rechaza antes de leer nada', async () => {
    for (const mime of [undefined, 'text/html', 'audio/webm']) {
      const { subir, upload } = setup();
      await expect(subir(mime)).rejects.toBeInstanceOf(BadRequestException);
      expect(upload).not.toHaveBeenCalled();
    }
  });

  it('si el tamaño anunciado pasa del límite de su clase, se corta sin leer el cuerpo', async () => {
    const { subir, upload } = setup(5 * 1024 * 1024 + 1);
    await expect(subir('image/png')).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(upload).not.toHaveBeenCalled();
  });

  it('un nombre mal codificado se rechaza', async () => {
    const { subir } = setup();
    await expect(subir('image/png', '%E0%A4%A')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Lista y borrado', () => {
  it('lista lo que da el servicio', async () => {
    const { controller, list } = setup();
    list.mockResolvedValue([{ id: 'f1' }]);
    await expect(controller.list()).resolves.toEqual([{ id: 'f1' }]);
  });

  it('borrar pasa el identificador al servicio', async () => {
    const { controller, remove } = setup();
    await expect(controller.remove('f1')).resolves.toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith('f1');
  });
});
