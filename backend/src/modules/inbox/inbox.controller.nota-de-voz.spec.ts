import { Readable } from 'node:stream';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InboxController } from './inbox.controller.js';
import { UploadGate } from './upload-gate.js';

/** Punto de entrada de una grabación: la cabecera X-Voice-Note la marca como nota de voz. */
const WEBM = [0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3];

function setup(contentLength?: number) {
  const sendAttachment = vi.fn().mockResolvedValue({ id: 'm1' });
  const controller = new InboxController({ sendAttachment, subidas: new UploadGate() } as never);
  const req = Object.assign(Readable.from([Buffer.from(WEBM)]), { headers: contentLength === undefined ? {} : { 'content-length': String(contentLength) } });
  const attach = (mime: string | undefined, notaDeVoz: string | undefined, pie?: string) => controller.attach('c1', req as never, mime, undefined, pie, 'cli-12345', notaDeVoz);
  return { attach, sendAttachment };
}

describe('POST de una nota de voz', () => {
  it('con la marca, acepta el WebM del navegador (con su códec) y lo entrega al servicio como nota de voz', async () => {
    const { attach, sendAttachment } = setup();
    await attach('audio/webm;codecs=opus', '1');
    expect(sendAttachment).toHaveBeenCalledWith('c1', expect.objectContaining({ data: Uint8Array.from(WEBM), mimeType: 'audio/webm;codecs=opus', notaDeVoz: true, clientId: 'cli-12345' }));
  });

  it('sin la marca, un WebM sigue sin aceptarse: no hay forma de colar ese tipo por el envío normal', async () => {
    const { attach, sendAttachment } = setup();
    await expect(attach('audio/webm', undefined)).rejects.toBeInstanceOf(BadRequestException);
    expect(sendAttachment).not.toHaveBeenCalled();
  });

  it('con la marca solo se aceptan grabaciones de audio: una imagen o un PDF se rechazan antes de leer nada', async () => {
    for (const mime of ['image/png', 'application/pdf', 'audio/mpeg', undefined]) {
      const { attach, sendAttachment } = setup();
      await expect(attach(mime, '1')).rejects.toBeInstanceOf(BadRequestException);
      expect(sendAttachment).not.toHaveBeenCalled();
    }
  });

  it('la marca solo vale con «1»: cualquier otro valor se trata como envío normal', async () => {
    const { attach, sendAttachment } = setup();
    await attach('audio/ogg', '0');
    expect(sendAttachment).toHaveBeenCalled();
    expect(sendAttachment.mock.calls[0][1].notaDeVoz).toBeFalsy();
  });

  it('si el tamaño anunciado pasa de 16 MB se corta sin leer el cuerpo', async () => {
    const { attach, sendAttachment } = setup(16 * 1024 * 1024 + 1);
    await expect(attach('audio/webm', '1')).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(sendAttachment).not.toHaveBeenCalled();
  });

  it('una nota de voz no lleva texto de pie: se ignora aunque llegue', async () => {
    const { attach, sendAttachment } = setup();
    await attach('audio/webm', '1', encodeURIComponent('no debe ir'));
    expect(sendAttachment.mock.calls[0][1].caption).toBeUndefined();
  });
});
