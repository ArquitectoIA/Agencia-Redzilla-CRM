import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InboxController, libraryMessageSchema, sendSchema, stickerMessageSchema, templateSendSchema } from './inbox.controller.js';
import { UploadGate } from './upload-gate.js';

/** El prefijo `bc:` es de las difusiones: ninguna entrada del chat puede traer un `clientId` que lo use. */
describe('clientId reservado para difusiones', () => {
  const valido = 'cli-12345678';
  const reservado = 'bc:abcdefgh';

  it.each([
    ['texto', sendSchema, { type: 'TEXT', body: 'hola' }],
    ['nota', sendSchema, { type: 'NOTE', body: 'hola' }],
    ['plantilla', sendSchema, { type: 'TEMPLATE', templateId: 't1' }],
    ['archivo de la biblioteca', libraryMessageSchema, { fileId: 'f1' }],
    ['sticker', stickerMessageSchema, { stickerId: 's1' }],
    ['plantilla con archivo', templateSendSchema, { templateId: 't1' }],
  ] as const)('%s: rechaza un clientId con prefijo bc: y acepta uno normal', (_nombre, schema, base) => {
    expect(schema.safeParse({ ...base, clientId: reservado }).success).toBe(false);
    expect(schema.safeParse({ ...base, clientId: 'BC:abcdefgh' }).success).toBe(true);
    expect(schema.safeParse({ ...base, clientId: valido }).success).toBe(true);
    expect(schema.safeParse({ ...base }).success).toBe(true);
  });

  it('el envío de un archivo por cabecera X-Client-Id también lo rechaza, antes de leer nada', async () => {
    const sendAttachment = vi.fn();
    const controller = new InboxController({ sendAttachment, subidas: new UploadGate() } as never);
    const req = { headers: {} } as never;
    await expect(controller.attach('c1', req, 'image/png', undefined, undefined, reservado)).rejects.toBeInstanceOf(BadRequestException);
    expect(sendAttachment).not.toHaveBeenCalled();
  });
});
