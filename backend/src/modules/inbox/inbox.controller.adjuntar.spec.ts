import { Readable } from 'node:stream';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { InboxController } from './inbox.controller.js';
import { UploadGate } from './upload-gate.js';

/** El punto de entrada para enviar un archivo: valida las cabeceras antes de leer el cuerpo. */
function setup(contentLength?: number, cuerpo: number[] = [0x89, 0x50, 0x4e, 0x47]) {
  const sendAttachment = vi.fn().mockResolvedValue({ id: 'm1' });
  const inbox = { sendAttachment, subidas: new UploadGate() };
  const controller = new InboxController(inbox as never);
  const req = Object.assign(Readable.from([Buffer.from(cuerpo)]), { headers: contentLength === undefined ? {} : { 'content-length': String(contentLength) } });
  const attach = (over: { mime?: string; nombre?: string; pie?: string; cli?: string } = {}) =>
    controller.attach('c1', req as never, 'mime' in over ? over.mime : 'image/png', over.nombre, over.pie, over.cli);
  return { attach, sendAttachment };
}

describe('POST de un archivo a la conversación', () => {
  it('entrega al servicio el cuerpo, el tipo, el nombre y el pie ya decodificados', async () => {
    const { attach, sendAttachment } = setup();
    await attach({ nombre: encodeURIComponent('catálogo 2026.png'), pie: encodeURIComponent('Mira ñandú'), cli: 'cli-12345' });
    expect(sendAttachment).toHaveBeenCalledWith('c1', { data: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), mimeType: 'image/png', fileName: 'catálogo 2026.png', caption: 'Mira ñandú', clientId: 'cli-12345' });
  });

  it('sin tipo, o con un tipo no permitido, se rechaza antes de leer nada', async () => {
    const a = setup();
    await expect(a.attach({ mime: undefined })).rejects.toBeInstanceOf(BadRequestException);
    const b = setup();
    await expect(b.attach({ mime: 'text/html' })).rejects.toBeInstanceOf(BadRequestException);
    expect(a.sendAttachment).not.toHaveBeenCalled();
    expect(b.sendAttachment).not.toHaveBeenCalled();
  });

  it('si el tamaño que anuncia ya pasa del límite de su clase, se corta sin leer el cuerpo', async () => {
    const { attach, sendAttachment } = setup(5 * 1024 * 1024 + 1);
    await expect(attach()).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(sendAttachment).not.toHaveBeenCalled();
  });

  it('justo el tamaño del límite pasa', async () => {
    const { attach, sendAttachment } = setup(5 * 1024 * 1024);
    await attach();
    expect(sendAttachment).toHaveBeenCalled();
  });

  it('un texto de pie de más de 1024 letras se rechaza, y uno de justo 1024 pasa', async () => {
    const largo = setup();
    await expect(largo.attach({ pie: 'a'.repeat(1025) })).rejects.toBeInstanceOf(BadRequestException);
    expect(largo.sendAttachment).not.toHaveBeenCalled();
    const justo = setup();
    await justo.attach({ pie: 'a'.repeat(1024) });
    expect(justo.sendAttachment).toHaveBeenCalled();
  });

  it('un identificador de envío demasiado corto o largo se rechaza', async () => {
    for (const cli of ['corto', 'x'.repeat(65)]) {
      const s = setup();
      await expect(s.attach({ cli })).rejects.toBeInstanceOf(BadRequestException);
    }
    const ok = setup();
    await ok.attach({ cli: 'x'.repeat(8) });
    expect(ok.sendAttachment).toHaveBeenCalled();
  });

  it('un nombre o un pie mal codificados se rechazan con aviso, no con un error del servidor', async () => {
    const a = setup();
    await expect(a.attach({ nombre: '%E0%A4%A' })).rejects.toBeInstanceOf(BadRequestException);
    const b = setup();
    await expect(b.attach({ pie: '%' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('pasa por el tope de subidas a la vez', async () => {
    const s = setup();
    const limit = vi.spyOn(UploadGate.prototype, 'limit');
    await s.attach();
    expect(limit).toHaveBeenCalledTimes(1);
    limit.mockRestore();
  });
});
