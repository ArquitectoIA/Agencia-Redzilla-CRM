import type { Message } from "../types";

export interface ErrorDeConversacion {
  id: string;
  createdAt: string;
  titulo: string;
  detalle: string;
}

/** Cómo se llama lo que se intentó mandar, para decir «Audio no enviado», «Video no enviado»… */
const QUE_SE_MANDABA: Record<Message["type"], string> = {
  TEXT: "Mensaje",
  IMAGE: "Imagen",
  AUDIO: "Audio",
  VIDEO: "Video",
  DOCUMENT: "Documento",
  TEMPLATE: "Plantilla",
  NOTE: "Nota",
  LOCATION: "Ubicación",
  INTERACTIVE: "Mensaje con botones",
  CALL: "Llamada",
  UNSUPPORTED: "Mensaje",
};

/** Lo que recibimos y no llegó completo, según el tipo original que dice Meta. */
const LO_RECIBIDO: Record<string, string> = {
  video: "Video",
  image: "Imagen",
  audio: "Audio",
  document: "Documento",
  sticker: "Sticker",
};

/**
 * Los errores de una conversación para el bloque «Errores» de la ficha, del más nuevo al más viejo: lo que enviamos y falló
 * (con el motivo que guardó el servidor) y lo que recibimos y Meta marcó como no compatible (con su aviso y su código).
 */
export function erroresDeLaConversacion(mensajes: Message[]): ErrorDeConversacion[] {
  const errores: ErrorDeConversacion[] = [];
  for (const m of mensajes) {
    if (m.direction === "OUTBOUND" && m.status === "FAILED") {
      errores.push({ id: m.id, createdAt: m.createdAt, titulo: `${QUE_SE_MANDABA[m.type] ?? "Mensaje"} no enviado`, detalle: m.error?.trim() || "Sin motivo guardado" });
      continue;
    }
    const p = m.payload as { kind?: string; originalType?: string; errorCode?: number; errorTitle?: string } | null | undefined;
    if (m.direction === "INBOUND" && p?.kind === "unsupported") {
      const que = (p.originalType && LO_RECIBIDO[p.originalType]) || "Mensaje";
      const aviso = p.errorTitle?.trim();
      errores.push({
        id: m.id,
        createdAt: m.createdAt,
        titulo: `${que} recibido que no llegó completo`,
        detalle: aviso ? (p.errorCode ? `${aviso} (${p.errorCode})` : aviso) : "WhatsApp no lo entregó y no dio motivo",
      });
    }
  }
  return errores.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
