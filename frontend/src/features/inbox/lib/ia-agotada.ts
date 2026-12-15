import type { Message } from "../types";

/**
 * Frase fija con la que el servidor deja la nota cuando se agotó el tope diario de la IA incluida (agent.service.ts).
 * La segunda es la de antes: las notas ya guardadas conservan ese texto y el aviso tiene que seguir saliendo.
 */
export const FRASES_IA_AGOTADA = ["Redzy agotó su tope de hoy", "La IA de arranque agotó su tope de hoy"];

/** El chat pasó a una persona porque se acabó el tope diario de la IA incluida: se ofrece conectar la IA propia. */
export function iaAgotadaEnChat(aiState: string | undefined, mensajes: Message[] | undefined): boolean {
  if (aiState !== "HANDED_OFF" || !mensajes) return false;
  return mensajes.some((m) => m.type === "NOTE" && m.senderType !== "CONTACT" && FRASES_IA_AGOTADA.some((frase) => (m.body ?? "").includes(frase)));
}
