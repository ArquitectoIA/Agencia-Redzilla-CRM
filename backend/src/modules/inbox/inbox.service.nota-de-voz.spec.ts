import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService, MAX_ALMACENADO_POR_CUENTA } from './inbox.service.js';

const convertir = vi.hoisted(() => vi.fn());
vi.mock('./audio-converter.js', () => ({ aNotaDeVoz: convertir }));

/** P1-6 etapa 2: una grabación del navegador se convierte y se envía como nota de voz de WhatsApp. */
const WEBM = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6]);
const OGG = Uint8Array.from([0x4f, 0x67, 0x67, 0x53, 9, 9, 9]);

function setup(opts: { windowOpen?: boolean; usado?: number } = {}) {
  const prisma = {
    message: { findFirst: vi.fn().mockResolvedValue(null) },
    messageAttachment: { create: vi.fn().mockResolvedValue({}), groupBy: vi.fn().mockResolvedValue([{ _max: { sizeBytes: opts.usado ?? 0 } }]), findFirst: vi.fn().mockResolvedValue(null) },
    conversation: { update: vi.fn().mockResolvedValue({}) },
    conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
    membership: { findFirst: vi.fn().mockResolvedValue({ createdAt: new Date() }) },
  };
  const storage = { save: vi.fn().mockResolvedValue('acc-1/abc'), remove: vi.fn().mockResolvedValue(undefined), read: vi.fn() };
  const service = new InboxService(prisma as never, { toAccount: vi.fn(), toUser: vi.fn() } as never, { publish: vi.fn() } as never, {} as never, {} as never, storage as never);
  vi.spyOn(service, 'get').mockResolvedValue({
    send: { canSend: true, reason: null },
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

beforeEach(() => {
  convertir.mockReset();
  convertir.mockResolvedValue(OGG);
});

describe('Enviar una nota de voz', () => {
  it('convierte la grabación, guarda y envía el OGG como audio, sin texto de pie', async () => {
    const { service, storage, deliver, run } = setup();
    await run(() => service.sendAttachment('c1', { data: WEBM, mimeType: 'audio/webm;codecs=opus', fileName: 'lo-que-sea.webm', caption: 'esto no debe ir', clientId: 'cli-12345', notaDeVoz: true }));
    expect(convertir).toHaveBeenCalledWith(WEBM);
    expect(storage.save).toHaveBeenCalledWith('acc-1', OGG);
    expect(deliver).toHaveBeenCalledWith(
      'acc-1',
      'c1',
      expect.objectContaining({
        type: 'AUDIO',
        body: undefined,
        clientId: 'cli-12345',
        media: { storageRef: 'acc-1/abc', mimeType: 'audio/ogg', fileName: 'nota-de-voz.ogg', sizeBytes: OGG.byteLength, data: OGG },
      }),
    );
  });

  it('el espacio de la cuenta se cuenta con lo ya convertido (7 bytes), no con lo que se subió (10 bytes)', async () => {
    // Quedan 8 bytes libres: el WebM subido (10) no cabría, pero la nota de voz guardada (7) sí.
    const cabe = setup({ usado: MAX_ALMACENADO_POR_CUENTA - 8 });
    await cabe.run(() => cabe.service.sendAttachment('c1', { data: WEBM, mimeType: 'audio/webm', notaDeVoz: true }));
    expect(cabe.deliver).toHaveBeenCalled();
    // Quedan 5: ni la nota de voz cabe.
    const nocabe = setup({ usado: MAX_ALMACENADO_POR_CUENTA - 5 });
    await expect(nocabe.run(() => nocabe.service.sendAttachment('c1', { data: WEBM, mimeType: 'audio/webm', notaDeVoz: true }))).rejects.toThrow();
    expect(nocabe.deliver).not.toHaveBeenCalled();
  });

  it('el observador no graba: no se convierte nada', async () => {
    const { service, run } = setup();
    await expect(run(() => service.sendAttachment('c1', { data: WEBM, mimeType: 'audio/webm', notaDeVoz: true }), 'VIEWER')).rejects.toBeInstanceOf(ForbiddenException);
    expect(convertir).not.toHaveBeenCalled();
  });

  it('con la ventana de 24 h cerrada no se gasta una conversión', async () => {
    const { service, storage, run } = setup({ windowOpen: false });
    await expect(run(() => service.sendAttachment('c1', { data: WEBM, mimeType: 'audio/webm', notaDeVoz: true }))).rejects.toMatchObject({ response: expect.objectContaining({ code: 'WINDOW_CLOSED' }) });
    expect(convertir).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('una grabación que no es de audio, o con contenido ajeno, se rechaza antes de convertir', async () => {
    const { service, run } = setup();
    await expect(run(() => service.sendAttachment('c1', { data: WEBM, mimeType: 'image/png', notaDeVoz: true }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(run(() => service.sendAttachment('c1', { data: Uint8Array.from([0x4d, 0x5a, 0x90, 0]), mimeType: 'audio/webm', notaDeVoz: true }))).rejects.toBeInstanceOf(BadRequestException);
    expect(convertir).not.toHaveBeenCalled();
  });

  it('si la conversión falla, no se guarda nada ni se crea el mensaje', async () => {
    const { service, storage, deliver, run } = setup();
    convertir.mockRejectedValue(new ServiceUnavailableException('sin ffmpeg'));
    await expect(run(() => service.sendAttachment('c1', { data: WEBM, mimeType: 'audio/webm', notaDeVoz: true }))).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(storage.save).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });

  it('un envío normal (sin la marca de nota de voz) nunca pasa por la conversión', async () => {
    const { service, run } = setup();
    await run(() => service.sendAttachment('c1', { data: OGG, mimeType: 'audio/ogg', fileName: 'tono.ogg' }));
    expect(convertir).not.toHaveBeenCalled();
  });

  it('un WebM sin la marca de nota de voz se rechaza: ese tipo no se envía tal cual', async () => {
    const { service, run } = setup();
    await expect(run(() => service.sendAttachment('c1', { data: WEBM, mimeType: 'audio/webm' }))).rejects.toBeInstanceOf(BadRequestException);
  });
});
