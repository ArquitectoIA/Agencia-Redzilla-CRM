import { expect, test } from "@playwright/test";
import { combinarMensaje } from "../src/features/inbox/lib/mensajes";
import type { Message } from "../src/features/inbox/types";

/**
 * Un aviso en vivo de un mensaje que ya está en pantalla (entregado, leído, fallido) se junta con lo que ya había: si el aviso
 * no trae el archivo, el nombre o las reacciones, no se pierden. Antes se reemplazaba el mensaje entero y el audio desaparecía.
 */
const viejo = {
  id: "m1",
  conversationId: "c1",
  direction: "OUTBOUND",
  senderType: "USER",
  senderUserId: "u1",
  senderName: "Laura Martínez",
  type: "AUDIO",
  body: null,
  mediaUrl: null,
  status: "SENT",
  error: null,
  createdAt: "2026-12-05T02:00:00.000Z",
  attachment: { id: "a1", kind: "AUDIO", mimeType: "audio/ogg", fileName: "nota-de-voz.ogg" },
  reactions: [{ emoji: "👍", actor: "CONTACT" }],
} as unknown as Message;

test("un aviso de estado sin archivo no borra el archivo, el nombre ni las reacciones", () => {
  const aviso = { id: "m1", conversationId: "c1", status: "READ" } as unknown as Message;
  const r = combinarMensaje(viejo, aviso);
  expect(r.status).toBe("READ");
  expect(r.attachment).toEqual(viejo.attachment);
  expect(r.senderName).toBe("Laura Martínez");
  expect(r.reactions).toEqual(viejo.reactions);
});

test("lo que trae el aviso manda: estado, error y un archivo nuevo", () => {
  const nuevoAdjunto = { id: "a2", kind: "AUDIO", mimeType: "audio/ogg", fileName: "otra.ogg" };
  const r = combinarMensaje(viejo, { id: "m1", status: "FAILED", error: "Media upload error", attachment: nuevoAdjunto } as unknown as Message);
  expect(r.status).toBe("FAILED");
  expect(r.error).toBe("Media upload error");
  expect(r.attachment).toEqual(nuevoAdjunto);
});

test("un valor que el aviso trae como nulo sí se aplica (el error se limpia)", () => {
  const conError = { ...viejo, status: "FAILED", error: "algo falló" } as unknown as Message;
  const r = combinarMensaje(conError, { id: "m1", status: "SENT", error: null } as unknown as Message);
  expect(r.error).toBeNull();
});

test("no cambia el mensaje original", () => {
  const copia = structuredClone(viejo);
  combinarMensaje(viejo, { id: "m1", status: "READ" } as unknown as Message);
  expect(viejo).toEqual(copia);
});
