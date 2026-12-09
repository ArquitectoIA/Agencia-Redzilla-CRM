import type { Message } from "../types";

/** Cuántas fotos se muestran en miniatura en la ficha (las más recientes). */
export const MAX_FOTOS_EN_FICHA = 6;

export type HistorialDelChat = {
  imagenes: number;
  videos: number;
  audios: number;
  documentos: number;
  total: number;
  /** Las últimas fotos del chat, la más nueva primero. */
  fotos: Message[];
};

const esSticker = (m: Message) => (m.payload as { kind?: string } | null | undefined)?.kind === "sticker";

/**
 * Lo compartido en el chat: cuenta fotos, videos, audios y documentos que de verdad existen.
 * No cuenta stickers (son decoración), ni lo que sigue subiéndose, ni lo que falló al enviarse.
 */
export function historialDelChat(mensajes: readonly Message[]): HistorialDelChat {
  const cuenta = { imagenes: 0, videos: 0, audios: 0, documentos: 0 };
  const fotos: Message[] = [];
  for (const m of mensajes) {
    if (!m.attachment || m.optimistic || m.status === "FAILED" || esSticker(m)) continue;
    if (m.attachment.kind === "IMAGE") {
      cuenta.imagenes += 1;
      fotos.push(m);
    } else if (m.attachment.kind === "VIDEO") cuenta.videos += 1;
    else if (m.attachment.kind === "AUDIO") cuenta.audios += 1;
    else if (m.attachment.kind === "DOCUMENT") cuenta.documentos += 1;
  }
  fotos.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { ...cuenta, total: cuenta.imagenes + cuenta.videos + cuenta.audios + cuenta.documentos, fotos: fotos.slice(0, MAX_FOTOS_EN_FICHA) };
}
