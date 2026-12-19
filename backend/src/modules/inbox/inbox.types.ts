import type { AttachmentKind } from '../../generated/prisma/client.js';

/** Los botones de una pregunta de un flujo (E2) salen con un id que empieza así: lo que contesta uno lo atiende ese flujo, no la IA. */
export const FLOW_BUTTON_PREFIX = 'rz:q:';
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

/** Los prefijos `bc:` (difusión) y `sm:` (siguiente mensaje programado) en `Message.clientId` son del sistema: ningún usuario ni API pública puede mandarlos. */
export const esClientIdReservado = (clientId: string) => clientId.startsWith('bc:') || clientId.startsWith('sm:');

/**
 * Un estado de Meta llegó antes de que el envío guardara su identificador (`externalId`): hay un envío en curso en la cuenta.
 * Se lanza para que la cola reintente con su espera; al agotar los intentos el trabajo lo descarta en silencio.
 */
export class StatusBeforeMessageError extends Error {
  readonly code = 'STATUS_BEFORE_MESSAGE';
  constructor() {
    super('El estado llegó antes de que se guardara el mensaje');
  }
}

/**
 * B2 · El eco de un mensaje enviado desde el teléfono llegó mientras Redzy todavía guarda un envío propio: puede ser el mismo
 * mensaje (el identificador de Meta aún no está guardado). Se lanza para que la cola reintente con su espera y no se duplique.
 */
export class EchoBeforeMessageError extends Error {
  readonly code = 'ECHO_BEFORE_MESSAGE';
  constructor() {
    super('El eco llegó antes de que se guardara el envío de Redzy');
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

/**
 * Cuánto tiempo después de un mensaje de difusión una respuesta todavía cuenta como respuesta a ella (y reabre su chat).
 * Se cuenta desde la creación del mensaje de difusión (`Message.createdAt`) hasta la hora del mensaje que responde; con
 * exactamente 7 días ya no cuenta.
 */
export const DIFUSION_VENTANA_MS = 7 * 24 * 3_600_000;

/**
 * Archivo de la cabecera de una difusión ya subido a Meta: `handle` es su identificador (el que se reutiliza en cada
 * envío); el resto describe el archivo para mostrarlo en el chat.
 */
export interface BroadcastMedia {
  handle: string;
  kind: AttachmentKind;
  mimeType: string;
  fileName: string;
}

/** Lo que devuelve un envío de difusión. `PENDING`: otro envío con la misma llave sigue en curso y todavía no tiene resultado. */
export type BroadcastSendResult =
  | { messageId: string; status: 'SENT' }
  | { messageId?: string; status: 'FAILED'; reason: string; errorCode?: number }
  | { messageId: string; status: 'PENDING' };

/** Estados de un mensaje de difusión que la persona sí pudo recibir (un fallido o uno sin enviar no cuenta). */
export const DIFUSION_ENTREGABLE = ['SENT', 'DELIVERED', 'READ'] as const;

/** Candado de la base para el chat de una persona en un canal: lo toman quien lo prepara y quien lo reabre al responder. */
export const claveChatSilencioso = (accountId: string, personId: string, channelId: string) => `quiet-chat:${accountId}:${personId}:${channelId}`;

/**
 * R35: esperas explícitas de las transacciones con candado del chat de una persona (envío de difusión, chat silencioso y
 * entrada de mensajes). `maxWait`: cuánto espera una conexión libre del grupo; `timeout`: cuánto puede durar la transacción.
 * Los valores por defecto de Prisma (2 s y 5 s) se quedan cortos cuando el motor de difusiones mantiene ocupado el grupo.
 */
export const TX_CON_CANDADO = { maxWait: 10_000, timeout: 20_000 } as const;
