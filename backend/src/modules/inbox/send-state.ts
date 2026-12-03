import type { IdentifierType } from '../../generated/prisma/client.js';
import { pickRecipient, type RecipientCandidate } from './recipient.js';

export type SendBlock = 'NO_RECIPIENT' | 'CHANNEL_DISCONNECTED' | 'BLOCKED';
export interface SendState {
  /** false: no se puede enviar nada (ni plantilla). */
  canSend: boolean;
  /** Por qué no, o aviso: con la ventana cerrada solo se envían plantillas. */
  reason: SendBlock | 'WINDOW_CLOSED' | null;
}

export const SEND_BLOCK_MESSAGES: Record<SendBlock, string> = {
  NO_RECIPIENT: 'No se puede responder: esta persona no tiene un identificador para este canal.',
  CHANNEL_DISCONNECTED: 'No se puede responder: la cuenta del canal está desconectada.',
  BLOCKED: 'No se puede responder: este contacto está bloqueado. Desbloquéalo para escribirle.',
};

/** Qué se puede hacer con una conversación antes de escribir, para avisar en vez de fallar después. */
export function sendState(input: {
  identifiers: RecipientCandidate[];
  accepted: IdentifierType[];
  channelStatus: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  windowOpen: boolean;
  /** La persona está bloqueada en el CRM. */
  blocked?: boolean;
}): SendState {
  if (input.blocked) return { canSend: false, reason: 'BLOCKED' };
  if (!pickRecipient(input.identifiers, input.accepted)) return { canSend: false, reason: 'NO_RECIPIENT' };
  if (input.channelStatus !== 'CONNECTED') return { canSend: false, reason: 'CHANNEL_DISCONNECTED' };
  return { canSend: true, reason: input.windowOpen ? null : 'WINDOW_CLOSED' };
}
