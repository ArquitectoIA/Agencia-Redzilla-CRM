import type { Message } from "../types";

/**
 * Junta un aviso en vivo con el mensaje que ya está en pantalla. Lo que trae el aviso manda; lo que no trae (el archivo, el nombre de
 * quien lo escribió, las reacciones) se queda como estaba. Antes se reemplazaba el mensaje entero y, al llegar el aviso de «entregado»
 * o «leído», el audio o la imagen desaparecían.
 */
export function combinarMensaje(actual: Message, aviso: Message): Message {
  const traidos = Object.fromEntries(Object.entries(aviso).filter(([, valor]) => valor !== undefined));
  return { ...actual, ...traidos } as Message;
}
