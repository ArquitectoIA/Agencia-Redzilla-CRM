import type { Message } from "../types";

/** Frase fija con la que el servidor deja la nota cuando la IA de arranque agotó el tope de hoy (agent.service.ts). */
export const FRASE_IA_AGOTADA = "La IA de arranque agotó su tope de hoy";

/** El chat pasó a una persona porque se acabó el tope diario de la IA de arranque: se ofrece conectar la IA propia. */
export function iaAgotadaEnChat(aiState: string | undefined, mensajes: Message[] | undefined): boolean {
  if (aiState !== "HANDED_OFF" || !mensajes) return false;
  return mensajes.some((m) => m.type === "NOTE" && m.senderType !== "CONTACT" && (m.body ?? "").includes(FRASE_IA_AGOTADA));
}
