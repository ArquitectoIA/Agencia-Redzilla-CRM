import { z } from 'zod';

/** Los topes de un reenvío: lo que cabe en una sola petición sin que tarde de más. */
export const MAX_MENSAJES_REENVIO = 20;
export const MAX_CHATS_REENVIO = 5;

/** Lo que pide la pantalla al reenviar: los mensajes, los chats de destino y el identificador del reenvío (repetirlo no duplica). */
export const reenvioSchema = z.object({
  messageIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_MENSAJES_REENVIO),
  destinationIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_CHATS_REENVIO),
  clientId: z.string().min(8).max(64),
});

const CON_ARCHIVO = new Set(['IMAGE', 'AUDIO', 'VIDEO', 'DOCUMENT']);

export interface MensajeParaReenviar {
  type: string;
  status: string;
  body: string | null;
  payload?: unknown;
  attachment?: { providerMediaId: string | null; storageRef: string | null; status?: string } | null;
}

/**
 * ¿Se puede reenviar este mensaje? Texto con contenido y archivos que se pueden obtener. Quedan fuera las notas internas, las plantillas,
 * los mensajes que fallaron o siguen sin enviarse y los tipos que el CRM no reenvía (ubicación, botones, no soportados).
 */
export function esReenviable(m: MensajeParaReenviar): boolean {
  if (m.status === 'FAILED' || m.status === 'PENDING') return false;
  if (m.type === 'TEXT') return Boolean(m.body?.trim());
  if (!CON_ARCHIVO.has(m.type)) return false;
  return Boolean(m.attachment && (m.attachment.storageRef || m.attachment.providerMediaId));
}

/** ¿El mensaje es un sticker? (una imagen marcada así al guardarse). */
export const esSticker = (m: { type: string; payload?: unknown }) => m.type === 'IMAGE' && (m.payload as { kind?: string } | null | undefined)?.kind === 'sticker';

/** El identificador de envío de cada copia: el mismo reenvío repetido no duplica mensajes en el chat de destino. */
export const clientIdDeReenvio = (clientId: string, mensajeId: string) => `${clientId}:${mensajeId}`;
