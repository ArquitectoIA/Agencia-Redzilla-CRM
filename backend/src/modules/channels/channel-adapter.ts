import type { ChannelConnection, ChannelType, IdentifierType, MessageType } from '../../generated/prisma/client.js';

/** Mensaje entrante normalizado: todos los canales llegan con esta forma al inbox. */
export interface InboundMessage {
  accountId: string;
  channelId: string;
  externalMessageId?: string;
  from: {
    identifiers: { type: IdentifierType; value: string; scope?: string }[];
    name?: string;
    /** Usuario de WhatsApp (@usuario) si la persona lo tiene. Solo se anota para mostrarlo: no entra en `identifiers` porque no reconoce a nadie. */
    username?: string;
  };
  type: MessageType;
  body?: string;
  mediaUrl?: string;
  /** Datos propios del tipo: ubicación { lat, lng, name?, address? }, sticker { kind: 'sticker' }, respuesta { kind: 'reply', chosenId } */
  payload?: Record<string, unknown>;
  /** Archivo que trae el mensaje (imagen, sticker, audio, video, documento): se guarda su id en el canal para pedirlo cuando se necesite. */
  media?: { kind: 'IMAGE' | 'AUDIO' | 'VIDEO' | 'DOCUMENT'; providerMediaId: string; mimeType: string; fileName?: string };
  /** La persona reaccionó (o quitó su reacción) a un mensaje: no es un mensaje nuevo. */
  reaction?: { targetExternalId: string; emoji: string | null };
  /** referral del anuncio (ctwa_clid, source_id, headline, thumbnail_url…) */
  referral?: Record<string, unknown>;
  timestamp: string;
}

/**
 * B2 · Un mensaje que no escribió el cliente: o lo envió la persona desde la app WhatsApp Business de su teléfono (el eco que
 * avisa Meta) o viene del historial que Meta entrega al conectar. `contact` es siempre el CLIENTE del chat, nunca el número del negocio.
 */
export interface PhoneMessage {
  accountId: string;
  channelId: string;
  externalMessageId: string;
  contact: { identifiers: { type: IdentifierType; value: string; scope?: string }[]; name?: string; username?: string };
  /** `OUTBOUND` lo escribió el negocio; `INBOUND` (solo en el historial) lo escribió el cliente. */
  direction: 'OUTBOUND' | 'INBOUND';
  type: MessageType;
  body?: string;
  payload?: Record<string, unknown>;
  media?: { kind: 'IMAGE' | 'AUDIO' | 'VIDEO' | 'DOCUMENT'; providerMediaId: string; mimeType: string; fileName?: string };
  /** Estado de entrega que trae el historial (solo para lo que envió el negocio). */
  status?: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  timestamp: string;
  /** `true`: viene del historial (nunca despierta a la IA, flujos ni avisos). `false`: es el eco en vivo. */
  imported: boolean;
  /** La persona editó desde el teléfono un mensaje ya enviado. */
  edit?: { originalExternalId: string; body?: string };
  /** La persona borró desde el teléfono un mensaje ya enviado. */
  revoke?: { originalExternalId: string };
}

/** Cómo va el traslado del historial de un canal (avisos de Meta). */
export type AvisoDeHistorial = { accountId: string; channelId: string } & ({ tipo: 'avance'; progreso: number } | { tipo: 'no_compartido' } | { tipo: 'omitida' });

export interface MessageStatusUpdate {
  accountId: string;
  externalMessageId: string;
  status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  error?: string;
  /** Código numérico del canal (Meta) cuando el estado es fallido */
  errorCode?: number;
}

/** A quién se le responde dentro del canal (wa_id/BSUID, PSID, visitor…). */
export interface OutboundTarget {
  recipient: string;
  /** Qué es `recipient`. Sin dato se entiende que es el identificador de siempre del canal (teléfono en WhatsApp). */
  recipientType?: IdentifierType;
}

export interface OutboundMessage {
  type: 'TEXT' | 'TEMPLATE' | 'INTERACTIVE' | 'REACTION' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'STICKER' | 'LOCATION';
  body?: string;
  /** Botones de respuesta (solo WhatsApp, tipo `INTERACTIVE`): de 1 a 3, con título de hasta 20 caracteres; el texto va en `body`. */
  buttons?: { id: string; title: string }[];
  /** Un lugar en el mapa: coordenadas y, si se quiere, el nombre y la dirección que se muestran en el mensaje. */
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  /** Id del canal (wamid) del mensaje que se cita al responder */
  replyToExternalId?: string;
  /** Reacción del negocio a un mensaje; emoji nulo = quitarla */
  reaction?: { targetExternalId: string; emoji: string | null };
  /** Archivo ya subido al canal (imagen, video, audio o documento); el texto va en `body` como pie. */
  media?: { providerMediaId: string; fileName?: string };
  templateName?: string;
  templateLanguage?: string;
  /** `components` del envío, ya armados con los valores de cada hueco. */
  templateComponents?: unknown[];
}

/** Plantilla tal como la entrega la plataforma del canal. */
export interface RemoteTemplate {
  name: string;
  language: string;
  status: string;
  category: string;
  components: unknown[];
  parameterFormat: string;
  /** Identificador de la plantilla en la plataforma: con él se edita y se borra. */
  id?: string;
}

/** Lo que se le entrega a la plataforma al crear o editar una plantilla. */
export interface TemplateDefinition {
  category: string;
  components: unknown[];
}

/** Un archivo listo para subir. */
export interface RemoteFile {
  data: Uint8Array;
  mimeType: string;
  fileName: string;
}

/**
 * El código numérico de un canal, solo si cabe en `Message.errorCode` (entero de 32 bits). Cualquier otro valor (texto,
 * decimal, fuera de rango) es «sin código»: nunca debe hacer fallar el guardado de un estado.
 */
export function codigoDeError(codigo: unknown): number | undefined {
  return typeof codigo === 'number' && Number.isInteger(codigo) && Math.abs(codigo) < 2 ** 31 ? codigo : undefined;
}

/** Envío rechazado por el canal: el motivo va en `message` y el código numérico del canal (si lo dio) en `code`. */
export class ChannelSendError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
    this.name = 'ChannelSendError';
  }
}

export interface SendResult {
  externalId: string;
}

/**
 * Contrato que implementa cada canal. Agregar Messenger, Telegram o TikTok
 * es escribir un adaptador nuevo, sin tocar el inbox.
 */
export interface ChannelAdapter {
  readonly type: ChannelType;
  /** ¿Aplica la ventana de 24 h para texto libre? */
  readonly hasServiceWindow: boolean;
  /** Tipo de identificador con el que se responde en este canal. */
  readonly recipientIdentifier: IdentifierType[];
  /** ¿Permite reaccionar con emoji a un mensaje? */
  readonly canReact?: boolean;
  /** Pide al canal el archivo de un mensaje recibido (por su id en el canal). Falla si ya no está disponible. */
  fetchMedia?(channel: ChannelConnection, providerMediaId: string): Promise<{ data: Uint8Array; mimeType: string }>;
  send(channel: ChannelConnection, target: OutboundTarget, message: OutboundMessage): Promise<SendResult>;
  /**
   * Bloquea (o desbloquea) a la persona en la plataforma del canal. Falla con el motivo en español cuando la plataforma
   * no lo deja. Los canales sin esta función solo bloquean dentro del CRM.
   */
  blockContact?(channel: ChannelConnection, recipient: string, blocked: boolean): Promise<void>;
  /** Solo los canales con plantillas aprobadas por la plataforma. */
  listTemplates?(channel: ChannelConnection): Promise<RemoteTemplate[]>;
  /** Gestión de plantillas en la plataforma. Fallan con el motivo en español y sin secretos. */
  createTemplate?(channel: ChannelConnection, definition: TemplateDefinition & { name: string; language: string }): Promise<{ id: string; status: string; category: string }>;
  editTemplate?(channel: ChannelConnection, templateId: string, definition: { components: unknown[]; category?: string }): Promise<void>;
  deleteTemplate?(channel: ChannelConnection, templateId: string, name: string): Promise<void>;
  /** Motivo del rechazo de una plantilla, si la plataforma lo da. Nunca falla. */
  templateRejection?(channel: ChannelConnection, templateId: string): Promise<string | undefined>;
  /** Sube el archivo de muestra del encabezado y devuelve la referencia que pide la plataforma al crear o editar. */
  uploadTemplateSample?(channel: ChannelConnection, file: RemoteFile): Promise<string>;
  /** Límite de mensajes del negocio según la plataforma, como texto (p. ej. `TIER_250`). Nunca falla: sin dato, `undefined`. */
  messagingLimit?(channel: ChannelConnection): Promise<string | undefined>;
  /** Entrega un archivo al canal y devuelve su id, que se usa al enviar. */
  uploadMedia?(channel: ChannelConnection, file: RemoteFile): Promise<string>;
}

export const CHANNEL_ADAPTERS = Symbol('CHANNEL_ADAPTERS');
