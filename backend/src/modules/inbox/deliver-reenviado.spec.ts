import { describe, expect, it, vi } from 'vitest';
import { InboxService } from './inbox.service.js';

/** `deliver` de un mensaje reenviado: se guarda con la marca `forwarded` (solo la ve el equipo) y el cliente lo recibe como cualquier mensaje. */
function setup() {
  const send = vi.fn(async (..._a: unknown[]) => ({ externalId: 'wamid.sent' }));
  const prisma = {
    conversation: {
      findFirstOrThrow: vi.fn().mockResolvedValue({ id: 'c1', channel: { id: 'ch1', type: 'WHATSAPP' }, person: { blockedAt: null, identifiers: [{ type: 'PHONE', value: '57300', retiredAt: null, createdAt: new Date() }] } }),
      update: vi.fn().mockResolvedValue({}),
    },
    message: {
      create: vi.fn().mockResolvedValue({ id: 'm1' }),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
    },
    messageAttachment: { update: vi.fn().mockResolvedValue({}) },
  };
  const service = Object.create(InboxService.prototype) as InboxService;
  Object.assign(service, { prisma, channels: { adapter: () => ({ recipientIdentifier: ['PHONE'] }), send, uploadMedia: vi.fn().mockResolvedValue('MEDIA-1') }, realtime: { toAccount: vi.fn() } });
  return { service, prisma, send };
}

const entregar = (service: InboxService, extra: Record<string, unknown> = {}) => service.deliver('acc', 'c1', { senderType: 'USER', type: 'TEXT', body: 'Hola', ...extra } as never);
const payloadGuardado = (prisma: ReturnType<typeof setup>['prisma']) => prisma.message.create.mock.calls[0]?.[0].data.payload;

describe('Entregar un mensaje reenviado', () => {
  it('se guarda con la marca de reenviado y sale por el canal como un mensaje normal', async () => {
    const { service, prisma, send } = setup();
    await entregar(service, { forwarded: true });
    expect(payloadGuardado(prisma)).toEqual({ forwarded: true });
    expect(send).toHaveBeenCalledWith(expect.anything(), { recipient: '57300', recipientType: 'PHONE' }, expect.objectContaining({ type: 'TEXT', body: 'Hola' }));
    // Nada de la marca viaja al cliente.
    expect(JSON.stringify(send.mock.calls[0])).not.toContain('forwarded');
  });

  it('un sticker reenviado conserva que es sticker y suma la marca', async () => {
    const { service, prisma, send } = setup();
    await entregar(service, { forwarded: true, sticker: true, type: 'IMAGE', body: undefined, media: { storageRef: 'acc/s', mimeType: 'image/webp', fileName: 's.webp', sizeBytes: 3, data: Uint8Array.from([1, 2, 3]) } });
    expect(payloadGuardado(prisma)).toEqual({ kind: 'sticker', forwarded: true });
    expect(send).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ type: 'STICKER' }));
  });

  it('un mensaje normal no lleva la marca', async () => {
    const { service, prisma } = setup();
    await entregar(service);
    expect(payloadGuardado(prisma)).toBeUndefined();
  });
});
