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

/**
 * Tras reconectar, junta lo último que dice el servidor con lo que ya está en pantalla: los mensajes que faltan se agregan en su sitio
 * y los que ya estaban se actualizan sin perder su archivo ni lo que la pantalla ya tenía. Lo cargado más arriba (historial) y los
 * mensajes que se están enviando no se tocan.
 */
export function mezclarMensajes(actuales: Message[], ultimos: Message[]): Message[] {
  const porId = new Map(ultimos.map((m) => [m.id, m]));
  const yaEstan = new Set(actuales.map((m) => m.id));
  const unidos = actuales.map((m) => {
    const del = porId.get(m.id);
    return del ? combinarMensaje(m, del) : m;
  });
  const nuevos = ultimos.filter((m) => !yaEstan.has(m.id));
  if (nuevos.length === 0) return unidos;
  // Los que se están enviando (optimistas) se quedan al final; si ya llegó su versión real, esa los reemplaza.
  const enviando = unidos.filter((m) => m.optimistic && !nuevos.some((n) => n.senderType === "USER" && n.body === m.body));
  const firmes = unidos.filter((m) => !m.optimistic);
  return [...firmes, ...nuevos].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).concat(enviando);
}
