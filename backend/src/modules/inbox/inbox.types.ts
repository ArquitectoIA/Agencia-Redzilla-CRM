export const INBOUND_QUEUE = 'inbound-messages';

export type InboxView = 'all' | 'unanswered' | 'unread' | 'mine' | 'unassigned' | 'overdue' | 'bot' | 'handoff';
export const INBOX_VIEWS: InboxView[] = ['unanswered', 'unread', 'mine', 'unassigned', 'overdue', 'bot', 'handoff', 'all'];

export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export class WindowClosedError extends Error {
  readonly code = 'WINDOW_CLOSED';
  constructor() {
    super('No se envió porque la ventana de 24 h cerró. Envía una plantilla.');
  }
}

/**
 * Aviso interno (dentro del servidor, no pasa por el outbox ni llega a los webhooks de los clientes) de que un mensaje
 * de difusión cambió de estado. Solo se emite para mensajes con marca de difusión.
 */
export const MESSAGE_STATUS_EVENT = 'message.status';

export interface MessageStatusEvent {
  accountId: string;
  messageId: string;
  recipientId: string;
  status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  errorCode?: number;
  reason?: string;
  broadcastId: string;
}

/**
 * Lee la marca de difusión de un mensaje: `payload.broadcast` trae el id de la difusión y la llave del mensaje
 * (`bc:<recipientId>`) trae el destinatario. Sin las dos cosas, el mensaje no es de difusión.
 */
export function broadcastMark(message: { payload?: unknown; clientId?: string | null }): { broadcastId: string; recipientId: string } | null {
  const marca = (message.payload as { broadcast?: { id?: unknown; broadcastId?: unknown; recipientId?: unknown } } | null | undefined)?.broadcast;
  if (!marca || typeof marca !== 'object') return null;
  const broadcastId = typeof marca.broadcastId === 'string' ? marca.broadcastId : marca.id;
  const recipientId = typeof marca.recipientId === 'string' ? marca.recipientId : message.clientId?.startsWith('bc:') ? message.clientId.slice(3) : undefined;
  return typeof broadcastId === 'string' && broadcastId && recipientId ? { broadcastId, recipientId } : null;
}
