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

/** Parte un texto en trozos, marcando cuáles coinciden con lo buscado (sin distinguir mayúsculas). */
export function partirPorBusqueda(texto: string, termino?: string): { texto: string; coincide: boolean }[] {
  const buscado = termino?.trim();
  if (!buscado) return [{ texto, coincide: false }];
  const partes: { texto: string; coincide: boolean }[] = [];
  const minusculas = texto.toLowerCase();
  const objetivo = buscado.toLowerCase();
  let desde = 0;
  for (let i = minusculas.indexOf(objetivo); i >= 0; i = minusculas.indexOf(objetivo, desde)) {
    if (i > desde) partes.push({ texto: texto.slice(desde, i), coincide: false });
    partes.push({ texto: texto.slice(i, i + objetivo.length), coincide: true });
    desde = i + objetivo.length;
  }
  if (desde < texto.length) partes.push({ texto: texto.slice(desde), coincide: false });
  return partes.length ? partes : [{ texto, coincide: false }];
}

/**
 * Quién habló último: «Redzy» si escribió la IA, «Bot» si fue un flujo o mensaje automático, el nombre de pila de la persona
 * del equipo que respondió (si no se sabe quién, por ejemplo desde la app del celular, «Tú») y nada si escribió el cliente.
 */
export function autorDelUltimo(ultimo: ConversationListItem["lastMessage"]): string | null {
  if (!ultimo || ultimo.direction === "INBOUND") return null;
  if (ultimo.senderType === "AI") return "Redzy";
  if (ultimo.senderType === "SYSTEM") return "Bot";
  return ultimo.senderName?.trim().split(" ")[0] || "Tú";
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

/**
 * ¿El bot está atendiendo este chat de verdad? Solo si la IA está encendida para él Y no está en pausa ni entregada a un
 * asesor: es la misma condición con la que el servidor decide si responde. El icono de la fila y el panel de la derecha
 * usan esta misma regla para no contradecirse.
 */
export function botAtiende(c: { aiEnabled: boolean; aiState: ConversationListItem["aiState"] }): boolean {
  return c.aiEnabled && c.aiState === "ATTENDING";
}
