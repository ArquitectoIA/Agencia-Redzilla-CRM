import type { ConversationListItem } from "../types";

/** Nombre legible de los mensajes que no son texto: el servidor los guarda como «[image]», «[audio]»… */
const NOMBRE_DE_TIPO: Record<string, string> = {
  image: "Foto",
  audio: "Audio",
  video: "Video",
  document: "Documento",
  location: "Ubicación",
  interactive: "Respuesta con botones",
  template: "Plantilla",
  unsupported: "Mensaje no compatible",
};

/** Texto de la vista previa: «[image]» pasa a «Foto». El texto normal queda igual. */
export function textoDeVistaPrevia(preview: string | null): string {
  if (!preview) return "";
  const m = /^\[([a-z_]+)\]$/.exec(preview.trim());
  return m ? (NOMBRE_DE_TIPO[m[1]] ?? preview) : preview;
}

/** Quién habló último, como en WhatsApp: «Tú:» para el equipo, «IA:» para el agente y nada si escribió la persona. */
export function autorDelUltimo(ultimo: ConversationListItem["lastMessage"]): string | null {
  if (!ultimo || ultimo.direction === "INBOUND") return null;
  return ultimo.senderType === "AI" ? "IA" : "Tú";
}

/** Estado de las palomitas del último mensaje enviado; `null` si el último lo escribió la persona. */
export type Palomitas = "pendiente" | "enviado" | "entregado" | "leido" | "fallido";
export function palomitasDelUltimo(ultimo: ConversationListItem["lastMessage"]): Palomitas | null {
  if (!ultimo || ultimo.direction !== "OUTBOUND") return null;
  switch (ultimo.status) {
    case "READ":
      return "leido";
    case "DELIVERED":
      return "entregado";
    case "FAILED":
      return "fallido";
    case "PENDING":
      return "pendiente";
    default:
      return "enviado";
  }
}

export const ETIQUETA_DE_PALOMITAS: Record<Palomitas, string> = {
  pendiente: "Enviando",
  enviado: "Enviado",
  entregado: "Entregado",
  leido: "Leído",
  fallido: "No se pudo enviar",
};
