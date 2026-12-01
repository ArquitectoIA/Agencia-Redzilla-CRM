import { Injectable, Logger } from '@nestjs/common';
import type { ChannelConnection, IdentifierType } from '../../../generated/prisma/client.js';
import { CryptoService } from '../../../infrastructure/crypto/crypto.service.js';
import { env } from '../../../config/env.js';
import type { ChannelAdapter, InboundMessage, MessageStatusUpdate, OutboundMessage, OutboundTarget, SendResult } from '../channel-adapter.js';

interface WhatsAppCredentials {
  accessToken: string;
  wabaId?: string;
}

/**
 * WhatsApp Business Cloud API oficial (sin coexistencia, sin Baileys).
 * Envía texto dentro de la ventana de 24 h y plantillas fuera de ella.
 */
@Injectable()
export class WhatsAppCloudAdapter implements ChannelAdapter {
  readonly type = 'WHATSAPP' as const;
  readonly hasServiceWindow = true;
  readonly recipientIdentifier: IdentifierType[] = ['PHONE', 'BSUID'];
  private readonly logger = new Logger(WhatsAppCloudAdapter.name);

  constructor(private readonly crypto: CryptoService) {}

  async send(channel: ChannelConnection, target: OutboundTarget, message: OutboundMessage): Promise<SendResult> {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
    const payload =
      message.type === 'TEMPLATE'
        ? {
            messaging_product: 'whatsapp',
            to: target.recipient,
            type: 'template',
            template: {
              name: message.templateName,
              language: { code: message.templateLanguage ?? 'es' },
              components: message.templateParams?.length
                ? [{ type: 'body', parameters: message.templateParams.map((text) => ({ type: 'text', text })) }]
                : undefined,
            },
          }
        : { messaging_product: 'whatsapp', to: target.recipient, type: 'text', text: { body: message.body, preview_url: true } };

    const res = await fetch(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${channel.externalId}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${creds.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message: string; code: number } };
    if (!res.ok || !data.messages?.[0]?.id) {
      this.logger.warn(`WhatsApp rechazó el envío: ${data.error?.code} ${data.error?.message}`);
      throw new Error(data.error?.message ?? `WhatsApp respondió ${res.status}`);
    }
    return { externalId: data.messages[0].id };
  }

  /** Traduce el webhook de Meta a mensajes y estados normalizados. */
  static parseWebhook(
    body: WhatsAppWebhook,
    resolveChannel: (phoneNumberId: string) => { accountId: string; channelId: string } | undefined,
  ): { messages: InboundMessage[]; statuses: MessageStatusUpdate[] } {
    const messages: InboundMessage[] = [];
    const statuses: MessageStatusUpdate[] = [];
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        if (!value || !phoneNumberId) continue;
        const channel = resolveChannel(phoneNumberId);
        if (!channel) continue;
        const contacts = value.contacts ?? [];
        for (const msg of value.messages ?? []) {
          const contact = contacts.find((c) => c.wa_id === msg.from || c.user_id === msg.from_user_id) ?? contacts[0];
          const identifiers: InboundMessage['from']['identifiers'] = [];
          // El teléfono puede faltar si la persona usa nombre de usuario: el BSUID se guarda siempre.
          if (msg.from) identifiers.push({ type: 'PHONE', value: msg.from });
          const bsuid = msg.from_user_id ?? contact?.user_id;
          if (bsuid) identifiers.push({ type: 'BSUID', value: bsuid, scope: entry.id });
          messages.push({
            ...channel,
            externalMessageId: msg.id,
            from: { identifiers, name: contact?.profile?.name },
            type: mapType(msg.type),
            body: msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? msg.image?.caption ?? undefined,
            referral: msg.referral as Record<string, unknown> | undefined,
            timestamp: new Date(Number(msg.timestamp) * 1000).toISOString(),
          });
        }
        for (const st of value.statuses ?? []) {
          const status = ({ sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' } as const)[st.status];
          if (!status) continue;
          statuses.push({ accountId: channel.accountId, externalMessageId: st.id, status, error: st.errors?.[0]?.title });
        }
      }
    }
    return { messages, statuses };
  }
}

function mapType(t: string): InboundMessage['type'] {
  switch (t) {
    case 'image':
      return 'IMAGE';
    case 'audio':
      return 'AUDIO';
    case 'video':
      return 'VIDEO';
    case 'document':
      return 'DOCUMENT';
    default:
      return 'TEXT';
  }
}

export interface WhatsAppWebhook {
  object?: string;
  entry?: {
    id: string;
    changes?: {
      field: string;
      value?: {
        metadata?: { phone_number_id: string; display_phone_number?: string };
        contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string } }[];
        messages?: {
          id: string;
          from?: string;
          from_user_id?: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          button?: { text: string };
          interactive?: { button_reply?: { title: string } };
          image?: { caption?: string };
          referral?: unknown;
        }[];
        statuses?: { id: string; status: 'sent' | 'delivered' | 'read' | 'failed'; errors?: { title: string }[] }[];
      };
    }[];
  }[];
}
