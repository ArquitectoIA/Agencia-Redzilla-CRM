import { Injectable, NotImplementedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ChannelConnection, ChannelType, IdentifierType } from '../../../generated/prisma/client.js';
import { RealtimeService } from '../../../infrastructure/realtime/realtime.service.js';
import type { ChannelAdapter, OutboundMessage, OutboundTarget, SendResult } from '../channel-adapter.js';

/** Chat web propio: sin ventana de 24 h; el visitante recibe la respuesta por Socket.IO. */
@Injectable()
export class WebchatAdapter implements ChannelAdapter {
  readonly type = 'WEBCHAT' as const;
  readonly hasServiceWindow = false;
  readonly recipientIdentifier: IdentifierType[] = ['VISIT_ID'];

  constructor(private readonly realtime: RealtimeService) {}

  async send(channel: ChannelConnection, target: OutboundTarget, message: OutboundMessage): Promise<SendResult> {
    const externalId = `web_${randomUUID()}`;
    this.realtime.toUser(`webchat:${channel.id}:${target.recipient}`, 'message.created', {
      id: externalId,
      body: message.body,
      createdAt: new Date().toISOString(),
    });
    return { externalId };
  }
}

/**
 * Canales preparados (Instagram, Messenger, Telegram, TikTok): mismo contrato,
 * conexión real pendiente de la fase correspondiente del roadmap.
 */
function pendingAdapter(type: ChannelType, ids: IdentifierType[], window: boolean) {
  @Injectable()
  class PendingAdapter implements ChannelAdapter {
    readonly type = type;
    readonly hasServiceWindow = window;
    readonly recipientIdentifier = ids;
    async send(): Promise<SendResult> {
      throw new NotImplementedException(`El canal ${type} aún no está conectado en esta versión`);
    }
  }
  return PendingAdapter;
}

export const InstagramAdapter = pendingAdapter('INSTAGRAM', ['IGSID'], true);
export const MessengerAdapter = pendingAdapter('MESSENGER', ['PSID'], true);
export const TelegramAdapter = pendingAdapter('TELEGRAM', ['TELEGRAM_ID'], false);
export const TiktokAdapter = pendingAdapter('TIKTOK', ['TIKTOK_ID'], true);
