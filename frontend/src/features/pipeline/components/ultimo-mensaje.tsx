import type { BoardCard } from "../types";

/** Avisos de la tarjeta: cliente sin respuesta, tarea vencida o ausente. `nivel` pinta el borde izquierdo de la tarjeta. */
export function avisosDeTarjeta(card: BoardCard, abierta: boolean, ahora = Date.now()) {
  const avisos: { texto: string; tono: "rojo" | "ambar" | "gris"; titulo: string }[] = [];
  let nivel: 0 | 1 | 2 = card.isStale ? 1 : 0;
  if (!abierta) return { avisos, nivel: 0 as const };
  const m = card.lastMessage;
  if (m && m.senderType === "CONTACT" && m.type !== "NOTE") {
    const horas = (ahora - new Date(m.createdAt).getTime()) / 3_600_000;
    if (horas >= 1) {
      const texto = horas >= 48 ? `${Math.floor(horas / 24)} d` : horas >= 24 ? "1 d" : `${Math.floor(horas)} h`;
      avisos.push({ texto: `Sin respuesta · ${texto}`, tono: horas >= 24 ? "rojo" : "ambar", titulo: "El cliente escribió y nadie le ha respondido" });
      nivel = Math.max(nivel, horas >= 24 ? 2 : 1) as 0 | 1 | 2;
    }
  }
  if (card.nextTask) {
    const vence = new Date(card.nextTask.dueAt).getTime();
    if (vence < ahora) {
      avisos.push({ texto: "Tarea vencida", tono: "rojo", titulo: `Tarea: ${card.nextTask.title}` });
      nivel = 2;
    }
  } else {
    avisos.push({ texto: "Sin tarea", tono: "gris", titulo: "Este contacto no tiene ninguna tarea pendiente" });
  }
  return { avisos, nivel };
}
