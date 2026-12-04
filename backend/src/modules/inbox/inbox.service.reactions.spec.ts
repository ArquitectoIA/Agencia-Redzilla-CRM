import { describe, expect, it, vi } from 'vitest';
import { InboxService } from './inbox.service.js';
import type { InboundMessage } from '../channels/channel-adapter.js';

function setup(target: { id: string; conversationId: string } | null = { id: 'm1', conversationId: 'c1' }) {
  const message = { findUnique: vi.fn().mockResolvedValue(target), create: vi.fn() };
  const messageReaction = {
    upsert: vi.fn().mockResolvedValue({}),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    findMany: vi.fn().mockResolvedValue([{ emoji: '👍', actor: 'CONTACT' }]),
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const service = new InboxService({ message, messageReaction } as never, realtime as never, {} as never, {} as never, {} as never, {} as never);
  return { service, message, messageReaction, realtime };
}
const base: InboundMessage = {
  accountId: 'acc-1',
  channelId: 'ch-1',
  externalMessageId: 'wamid.R',
  from: { identifiers: [{ type: 'PHONE', value: '57300' }] },
  type: 'TEXT',
  timestamp: '2026-12-02T10:00:00.000Z',
};

describe('Reacciones del cliente', () => {
  it('guarda la reacción sobre el mensaje de esa cuenta, avisa en tiempo real y no crea un mensaje nuevo', async () => {
    const { service, message, messageReaction, realtime } = setup();
    const result = await service.ingestInbound({ ...base, reaction: { targetExternalId: 'wamid.OBJ', emoji: '👍' } }, 'p1');
    expect(result).toBeNull();
    expect(message.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId_externalId: { accountId: 'acc-1', externalId: 'wamid.OBJ' } } }));
    expect(messageReaction.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { messageId_actor: { messageId: 'm1', actor: 'CONTACT' } },
        create: { accountId: 'acc-1', messageId: 'm1', actor: 'CONTACT', emoji: '👍' },
        update: { emoji: '👍' },
      }),
    );
    expect(message.create).not.toHaveBeenCalled();
    expect(realtime.toAccount).toHaveBeenCalledWith('acc-1', 'message.reaction', { conversationId: 'c1', messageId: 'm1', reactions: [{ emoji: '👍', actor: 'CONTACT' }] });
  });

  it('quitar la reacción la borra', async () => {
    const { service, messageReaction } = setup();
    await service.ingestInbound({ ...base, reaction: { targetExternalId: 'wamid.OBJ', emoji: null } }, 'p1');
    expect(messageReaction.deleteMany).toHaveBeenCalledWith({ where: { messageId: 'm1', actor: 'CONTACT' } });
    expect(messageReaction.upsert).not.toHaveBeenCalled();
  });

  it('si el mensaje reaccionado no es de esta cuenta o no existe, no hace nada', async () => {
    const { service, messageReaction, realtime } = setup(null);
    expect(await service.ingestInbound({ ...base, reaction: { targetExternalId: 'wamid.AJENO', emoji: '❤️' } }, 'p1')).toBeNull();
    expect(messageReaction.upsert).not.toHaveBeenCalled();
    expect(realtime.toAccount).not.toHaveBeenCalled();
  });
});
