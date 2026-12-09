import type { IdentifierType, PersonSource, PersonStatus } from '../../generated/prisma/client.js';

/** Canal por el que escribe una persona, según el tipo de su identificador (cada canal trae el suyo). */
const CHANNEL_OF_IDENTIFIER: Partial<Record<IdentifierType, PersonSource>> = {
  PHONE: 'WHATSAPP',
  BSUID: 'WHATSAPP',
  PARENT_BSUID: 'WHATSAPP',
  IGSID: 'INSTAGRAM',
  PSID: 'MESSENGER',
  TELEGRAM_ID: 'TELEGRAM',
  TIKTOK_ID: 'TIKTOK',
  VISIT_ID: 'WEBCHAT',
};

/**
 * Origen de una persona que llega por un mensaje: «Anuncio de Meta» si el mensaje trae los datos del anuncio; si no, el canal.
 * `null` si no se puede saber (solo un correo, por ejemplo).
 */
export function sourceOfInbound(identifiers: { type: IdentifierType }[], referral?: Record<string, unknown> | null): PersonSource | null {
  if (referral && Object.keys(referral).length > 0) return 'META_AD';
  for (const identifier of identifiers) {
    const channel = CHANNEL_OF_IDENTIFIER[identifier.type];
    if (channel) return channel;
  }
  return null;
}

export const STATUS_LABEL: Record<PersonStatus, string> = { NEW: 'Nuevo', INTERESTED: 'Interesado', CUSTOMER: 'Cliente', LOST: 'Perdido' };

export const SOURCE_LABEL: Record<PersonSource, string> = {
  WHATSAPP: 'WhatsApp',
  WEBCHAT: 'Chat web',
  INSTAGRAM: 'Instagram',
  MESSENGER: 'Messenger',
  TELEGRAM: 'Telegram',
  TIKTOK: 'TikTok',
  META_AD: 'Anuncio de Meta',
  IMPORT: 'Importación',
  MANUAL: 'Manual',
  API: 'API',
};
