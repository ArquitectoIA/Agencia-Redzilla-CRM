import type { Message } from "../types";

/** Cuántos mensajes trae el servidor por página (los más recientes primero). */
export const PAGINA_DE_MENSAJES = 60;

/** ¿La persona está leyendo lo último? Con un margen, para que unos píxeles no cuenten como «lejos». */
export function estaAlFinal(el: { scrollTop: number; scrollHeight: number; clientHeight: number }, margen = 80) {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= margen;
}

/**
 * Dónde empieza lo nuevo para esta persona: el id del mensaje antes del cual va el divisor «N mensajes nuevos».
 * Cuenta desde el final los mensajes recibidos (las notas internas y lo que escribió el equipo no cuentan).
 */
export function inicioDeNuevos(mensajes: Message[], nuevos: number): string | null {
  if (nuevos <= 0) return null;
  let faltan = nuevos;
  for (let i = mensajes.length - 1; i >= 0; i--) {
    const m = mensajes[i]!;
    if (m.direction !== "INBOUND" || m.type === "NOTE") continue;
    faltan--;
    if (faltan === 0) return m.id;
  }
  return null;
}

export const etiquetaDeNuevos = (n: number) => (n === 1 ? "1 mensaje nuevo" : `${n} mensajes nuevos`);
