import type { Message } from "../types";

/** Los mismos topes que el servidor: lo que cabe en un solo reenvío. */
export const MAX_MENSAJES_REENVIO = 20;
export const MAX_CHATS_REENVIO = 5;

/** Lo que pasó con un reenvío en un chat de destino. `blocked` aparece cuando ese chat entero no pudo recibir nada. */
export interface ResultadoDeReenvio {
  conversationId: string;
  sent: number;
  failed: { messageId: string; reason: string }[];
  blocked?: { code: string; message: string };
}

const CON_ARCHIVO = new Set(["IMAGE", "AUDIO", "VIDEO", "DOCUMENT"]);

/**
 * ¿Se puede marcar este mensaje para reenviarlo? Texto con contenido y archivos ya enviados. No: notas internas, plantillas, ubicación, botones,
 * tipos que el CRM no muestra, ni los que fallaron o siguen enviándose.
 */
export function esReenviable(m: Pick<Message, "type" | "status" | "body" | "attachment"> & { optimistic?: boolean }): boolean {
  if (m.optimistic || m.status === "FAILED" || m.status === "PENDING") return false;
  if (m.type === "TEXT") return Boolean(m.body?.trim());
  return CON_ARCHIVO.has(m.type) && Boolean(m.attachment);
}

/** ¿Lo envió el equipo reenviándolo desde otro chat? Solo se ve dentro del CRM, nunca le llega al cliente. */
export const esReenviado = (m: { payload?: Record<string, unknown> | null }) => m.payload?.forwarded === true;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Qué pasó en cada chat, en palabras sencillas, y si todo salió bien. */
export function resumenDeReenvio(results: ResultadoDeReenvio[], nombreDe: (conversationId: string) => string) {
  const lineas = results.map((r) => {
    const nombre = nombreDe(r.conversationId);
    if (r.blocked) return { id: r.conversationId, nombre, ok: false, texto: `No se envió: ${r.blocked.message}` };
    const motivos = [...new Set(r.failed.map((f) => f.reason))].join("; ");
    if (r.failed.length === 0) return { id: r.conversationId, nombre, ok: true, texto: `Enviado (${plural(r.sent, "mensaje", "mensajes")})` };
    if (r.sent === 0) return { id: r.conversationId, nombre, ok: false, texto: `No se envió: ${motivos}` };
    return { id: r.conversationId, nombre, ok: false, texto: `Se enviaron ${r.sent}; no se enviaron ${r.failed.length}: ${motivos}` };
  });
  return { lineas, todoBien: lineas.every((l) => l.ok) };
}
