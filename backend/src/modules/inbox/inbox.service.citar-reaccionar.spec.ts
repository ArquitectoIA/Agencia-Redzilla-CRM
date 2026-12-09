import { describe, expect, it, vi } from 'vitest';
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { InboxService } from './inbox.service.js';

/** P1-5: responder citando un mensaje y reaccionar a un mensaje desde la bandeja. */
const OBJETIVO = { id: 'm1', conversationId: 'c1', accountId: 'acc-1', type: 'TEXT', body: 'Quiero el plan Pro, ¿cuánto vale?', direction: 'INBOUND', externalId: 'wamid.OBJ' };

function setup(opts: { objetivo?: Record<string, unknown> | null; canReact?: boolean; canSend?: boolean; windowOpen?: boolean } = {}) {
  const objetivo = opts.objetivo === undefined ? OBJETIVO : opts.objetivo;
  const prisma = {
    message: { findFirst: vi.fn().mockResolvedValue(objetivo) },
    messageReaction: {
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue([{ emoji: '👍', actor: 'USER' }]),
    },
    conversation: {
      findFirstOrThrow: vi.fn().mockResolvedValue({
        id: 'c1',
        channel: { id: 'ch1', type: 'WHATSAPP' },
        person: { identifiers: [{ type: 'PHONE', value: '57300', retiredAt: null }] },
      }),
    },
  };
  const realtime = { toAccount: vi.fn(), toUser: vi.fn() };
  const channels = {
    adapter: () => ({ recipientIdentifier: ['PHONE'], canReact: opts.canReact ?? true }),
    send: vi.fn().mockResolvedValue({ externalId: 'wamid.R' }),
  };
  const service = new InboxService(prisma as never, realtime as never, {} as never, channels as never, {} as never, {} as never);
  vi.spyOn(service, 'get').mockResolvedValue({
    send: { canSend: opts.canSend ?? true, reason: opts.canSend === false ? 'CHANNEL_DISCONNECTED' : null },
    window: { isOpen: opts.windowOpen ?? true },
  } as never);
  const run = <T>(fn: () => Promise<T>, role: 'ADVISOR' | 'VIEWER' = 'ADVISOR') =>
    TenantContext.run({ userId: 'u1', accountId: 'acc-1', role, isPlatformAdmin: false }, fn);
  return { service, prisma, realtime, channels, run };
}

describe('Reaccionar a un mensaje', () => {
  it('lo manda a WhatsApp, lo guarda como reacción del equipo y avisa en tiempo real', async () => {
    const { service, prisma, realtime, channels, run } = setup();
    const reactions = await run(() => service.reactToMessage('c1', 'm1', '👍'));
    expect(channels.send).toHaveBeenCalledWith(expect.anything(), { recipient: '57300', recipientType: 'PHONE' }, { type: 'REACTION', reaction: { targetExternalId: 'wamid.OBJ', emoji: '👍' } });
    expect(prisma.messageReaction.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { messageId_actor: { messageId: 'm1', actor: 'USER' } }, create: { accountId: 'acc-1', messageId: 'm1', actor: 'USER', emoji: '👍' } }),
    );
    expect(realtime.toAccount).toHaveBeenCalledWith('acc-1', 'message.reaction', { conversationId: 'c1', messageId: 'm1', reactions: [{ emoji: '👍', actor: 'USER' }] });
    expect(reactions).toEqual([{ emoji: '👍', actor: 'USER' }]);
  });

  it('quitar la reacción manda el emoji vacío y la borra', async () => {
    const { service, prisma, channels, run } = setup();
    await run(() => service.reactToMessage('c1', 'm1', null));
    expect(channels.send).toHaveBeenCalledWith(expect.anything(), expect.anything(), { type: 'REACTION', reaction: { targetExternalId: 'wamid.OBJ', emoji: null } });
    expect(prisma.messageReaction.deleteMany).toHaveBeenCalledWith({ where: { messageId: 'm1', actor: 'USER' } });
    expect(prisma.messageReaction.upsert).not.toHaveBeenCalled();
  });

  it('no deja si es observador, si no se puede enviar, si cerró la ventana o si el canal no reacciona', async () => {
    const observador = setup();
    await expect(observador.run(() => observador.service.reactToMessage('c1', 'm1', '👍'), 'VIEWER')).rejects.toThrow();
    const sinEnvio = setup({ canSend: false });
    await expect(sinEnvio.run(() => sinEnvio.service.reactToMessage('c1', 'm1', '👍'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    const cerrada = setup({ windowOpen: false });
    await expect(cerrada.run(() => cerrada.service.reactToMessage('c1', 'm1', '👍'))).rejects.toMatchObject({ response: expect.objectContaining({ code: 'WINDOW_CLOSED' }) });
    const sinSoporte = setup({ canReact: false });
    await expect(sinSoporte.run(() => sinSoporte.service.reactToMessage('c1', 'm1', '👍'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    for (const s of [observador, sinEnvio, cerrada, sinSoporte]) expect(s.channels.send).not.toHaveBeenCalled();
  });

  it('un mensaje que no es de esa conversación, una nota o uno sin id del canal no se puede reaccionar', async () => {
    const ajeno = setup({ objetivo: null });
    await expect(ajeno.run(() => ajeno.service.reactToMessage('c1', 'mX', '👍'))).rejects.toBeInstanceOf(NotFoundException);
    const nota = setup({ objetivo: { ...OBJETIVO, type: 'NOTE', externalId: null } });
    await expect(nota.run(() => nota.service.reactToMessage('c1', 'm1', '👍'))).rejects.toBeInstanceOf(UnprocessableEntityException);
    const sinId = setup({ objetivo: { ...OBJETIVO, externalId: null } });
    await expect(sinId.run(() => sinId.service.reactToMessage('c1', 'm1', '👍'))).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('Responder citando un mensaje', () => {
  function conCita() {
    const s = setup();
    const deliver = vi.spyOn(s.service, 'deliver').mockResolvedValue({ id: 'new1' } as never);
    Object.assign(s.prisma, {
      conversation: { update: vi.fn().mockResolvedValue({}) },
      conversationUserState: { upsert: vi.fn().mockResolvedValue({}) },
      membership: { findFirst: vi.fn().mockResolvedValue({ createdAt: new Date() }) },
    });
    Object.assign(s.service, { events: { publish: vi.fn() } });
    vi.spyOn(s.service, 'get').mockResolvedValue({ send: { canSend: true, reason: null }, window: { isOpen: true }, awaitingSince: null, slaDueAt: null, firstResponseAt: null, aiState: 'PAUSED', assigneeId: 'u1' } as never);
    return { ...s, deliver };
  }

  it('manda al envío el mensaje citado: su id, el del canal y un resumen', async () => {
    const { service, deliver, run } = conCita();
    await run(() => service.sendFromUser('c1', { type: 'TEXT', body: 'Vale $120.000', replyToMessageId: 'm1' }));
    expect(deliver).toHaveBeenCalledWith(
      'acc-1',
      'c1',
      expect.objectContaining({ replyTo: { id: 'm1', externalId: 'wamid.OBJ', preview: 'Quiero el plan Pro, ¿cuánto vale?', fromContact: true } }),
    );
  });

  it('citar un mensaje de otra conversación se rechaza', async () => {
    const { service, prisma, run } = conCita();
    (prisma.message.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(run(() => service.sendFromUser('c1', { type: 'TEXT', body: 'Hola', replyToMessageId: 'mAjeno' }))).rejects.toBeInstanceOf(NotFoundException);
  });
});
