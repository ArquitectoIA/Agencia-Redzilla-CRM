import { Injectable, Logger } from '@nestjs/common';
import type { ChannelConnection, IdentifierType } from '../../../generated/prisma/client.js';
import { CryptoService } from '../../../infrastructure/crypto/crypto.service.js';
import { env } from '../../../config/env.js';
import type { ChannelAdapter, InboundMessage, MessageStatusUpdate, OutboundMessage, OutboundTarget, SendResult } from '../channel-adapter.js';

/** WhatsApp admite hasta 16 MB en video y audio; con margen, nada pasa de 25 MB por nuestro servidor. */
export const MAX_ARCHIVO_BYTES = 25 * 1024 * 1024;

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
  readonly canReact = true;
  readonly recipientIdentifier: IdentifierType[] = ['PHONE', 'BSUID'];
  private readonly logger = new Logger(WhatsAppCloudAdapter.name);

  constructor(private readonly crypto: CryptoService) {}

  async send(channel: ChannelConnection, target: OutboundTarget, message: OutboundMessage): Promise<SendResult> {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
    const payload = WhatsAppCloudAdapter.buildPayload(target.recipient, message);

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

  /**
   * Pide a Meta un archivo recibido: primero el enlace (por el id del archivo) y luego el archivo mismo, los dos con el
   * token del número. Meta lo conserva unos 30 días; pasado ese tiempo ya no está disponible.
   */
  async fetchMedia(channel: ChannelConnection, providerMediaId: string): Promise<{ data: Uint8Array; mimeType: string }> {
    if (!channel.credentials) throw new Error('El número no tiene token de acceso configurado');
    const creds = JSON.parse(this.crypto.decrypt(channel.credentials)) as WhatsAppCredentials;
    const headers = { authorization: `Bearer ${creds.accessToken}` };
    const noDisponible = () => new Error('El archivo ya no está disponible en WhatsApp');

    const info = await fetch(`https://graph.facebook.com/${env().META_GRAPH_VERSION}/${encodeURIComponent(providerMediaId)}`, { headers, signal: AbortSignal.timeout(15_000) });
    const meta = (await info.json().catch(() => ({}))) as { url?: string; mime_type?: string };
    if (!info.ok || !meta.url) throw noDisponible();
    if (!esEnlaceDeMeta(meta.url)) throw new Error('Meta devolvió un enlace de descarga que no es suyo');

    const res = await fetch(meta.url, { headers, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw noDisponible();
    const demasiadoGrande = () => new Error('El archivo es demasiado grande para mostrarlo aquí');
    // Se avisa por el tamaño declarado antes de leerlo entero, y se comprueba otra vez con lo leído.
    if (Number(res.headers.get('content-length') ?? 0) > MAX_ARCHIVO_BYTES) throw demasiadoGrande();
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.byteLength > MAX_ARCHIVO_BYTES) throw demasiadoGrande();
    return { data, mimeType: meta.mime_type ?? res.headers.get('content-type') ?? 'application/octet-stream' };
  }

  /** Arma lo que se le manda a Meta: plantilla, reacción o texto (con cita si responde a un mensaje). */
  static buildPayload(recipient: string, message: OutboundMessage) {
    const base = { messaging_product: 'whatsapp', to: recipient };
    if (message.type === 'TEMPLATE') {
      return {
        ...base,
        type: 'template',
        template: {
          name: message.templateName,
          language: { code: message.templateLanguage ?? 'es' },
          components: message.templateParams?.length
            ? [{ type: 'body', parameters: message.templateParams.map((text) => ({ type: 'text', text })) }]
            : undefined,
        },
      };
    }
    if (message.type === 'REACTION' && message.reaction) {
      return { ...base, type: 'reaction', reaction: { message_id: message.reaction.targetExternalId, emoji: message.reaction.emoji ?? '' } };
    }
    return {
      ...base,
      type: 'text',
      text: { body: message.body, preview_url: true },
      ...(message.replyToExternalId ? { context: { message_id: message.replyToExternalId } } : {}),
    };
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
          const reply = msg.interactive?.button_reply ?? msg.interactive?.list_reply;
          const location = msg.location;
          messages.push({
            ...channel,
            externalMessageId: msg.id,
            from: { identifiers, name: contact?.profile?.name },
            type: mapType(msg.type),
            body:
              msg.text?.body ??
              msg.button?.text ??
              reply?.title ??
              msg.image?.caption ??
              msg.video?.caption ??
              msg.document?.caption ??
              (location ? ([location.name, location.address].filter(Boolean).join(' · ') || undefined) : undefined),
            payload: location
              ? { lat: location.latitude, lng: location.longitude, ...(location.name ? { name: location.name } : {}), ...(location.address ? { address: location.address } : {}) }
              : msg.type === 'sticker'
                ? { kind: 'sticker' }
                : reply
                  ? { kind: 'reply', chosenId: reply.id }
                  : undefined,
            media: mediaDe(msg),
            reaction: msg.type === 'reaction' && msg.reaction ? { targetExternalId: msg.reaction.message_id, emoji: msg.reaction.emoji || null } : undefined,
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

type MensajeDeMeta = NonNullable<NonNullable<NonNullable<WhatsAppWebhook['entry']>[number]['changes']>[number]['value']>['messages'] extends (infer M)[] | undefined ? M : never;

/** El archivo que trae un mensaje de imagen, sticker, audio, video o documento (si trae id). */
function mediaDe(msg: MensajeDeMeta): InboundMessage['media'] {
  const origen = ({ image: ['IMAGE', msg.image], sticker: ['IMAGE', msg.sticker], audio: ['AUDIO', msg.audio], video: ['VIDEO', msg.video], document: ['DOCUMENT', msg.document] } as const)[
    msg.type as 'image'
  ];
  if (!origen) return undefined;
  const [kind, file] = origen;
  if (!file?.id) return undefined;
  const filename = 'filename' in file && typeof file.filename === 'string' ? file.filename : undefined;
  return { kind, providerMediaId: file.id, mimeType: file.mime_type ?? 'application/octet-stream', ...(filename ? { fileName: filename } : {}) };
}

/** Los archivos de Meta se descargan solo de sus propios servidores (con https), nunca de un enlace cualquiera. */
const SERVIDORES_DE_ARCHIVOS = ['fbsbx.com', 'whatsapp.net', 'fbcdn.net', 'facebook.com'];
function esEnlaceDeMeta(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && SERVIDORES_DE_ARCHIVOS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch {
    return false;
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
    case 'sticker':
      return 'IMAGE';
    case 'location':
      return 'LOCATION';
    case 'interactive':
      return 'INTERACTIVE';
    case 'text':
    case 'button':
    case 'reaction':
      return 'TEXT';
    default:
      // Contactos, pedidos, mensajes de sistema…: se guarda que llegó algo, sin perderlo.
      return 'UNSUPPORTED';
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
          interactive?: { type?: string; button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
          image?: { id?: string; mime_type?: string; caption?: string };
          sticker?: { id?: string; mime_type?: string };
          audio?: { id?: string; mime_type?: string };
          video?: { id?: string; mime_type?: string; caption?: string };
          document?: { id?: string; mime_type?: string; filename?: string; caption?: string };
          location?: { latitude: number; longitude: number; name?: string; address?: string };
          reaction?: { message_id: string; emoji?: string };
          referral?: unknown;
        }[];
        statuses?: { id: string; status: 'sent' | 'delivered' | 'read' | 'failed'; errors?: { title: string }[] }[];
      };
    }[];
  }[];
}
