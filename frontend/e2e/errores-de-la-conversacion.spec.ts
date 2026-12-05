import { expect, test } from "@playwright/test";
import { erroresDeLaConversacion } from "../src/features/inbox/lib/errores";
import type { Message } from "../src/features/inbox/types";

/** Qué errores junta el bloque «Errores» de la ficha. Sin navegador: es una función pura. */
const base: Message = {
  id: "m",
  conversationId: "c",
  direction: "OUTBOUND",
  senderType: "USER",
  senderUserId: null,
  type: "TEXT",
  body: null,
  mediaUrl: null,
  templateName: null,
  status: "SENT",
  error: null,
  aiModel: null,
  createdAt: "2026-12-05T10:00:00.000Z",
};

test.describe("erroresDeLaConversacion", () => {
  test("incluye lo enviado que falló, con su motivo y qué se intentó mandar", () => {
    const r = erroresDeLaConversacion([{ ...base, id: "a", type: "AUDIO", status: "FAILED", error: "Media upload error" }]);
    expect(r).toEqual([{ id: "a", createdAt: base.createdAt, titulo: "Audio no enviado", detalle: "Media upload error" }]);
  });

  test("un envío fallido sin motivo guardado igual se lista, con un texto de apoyo", () => {
    const r = erroresDeLaConversacion([{ ...base, id: "b", status: "FAILED", error: null }]);
    expect(r).toHaveLength(1);
    expect(r[0]!.titulo).toBe("Mensaje no enviado");
    expect(r[0]!.detalle).toMatch(/sin motivo/i);
  });

  test("incluye lo recibido que Meta marcó como no compatible, con su aviso y su código", () => {
    const r = erroresDeLaConversacion([
      { ...base, id: "c", direction: "INBOUND", senderType: "CONTACT", type: "UNSUPPORTED", status: "RECEIVED", payload: { kind: "unsupported", originalType: "video", errorCode: 131052, errorTitle: "Media file too large" } },
    ]);
    expect(r).toEqual([{ id: "c", createdAt: base.createdAt, titulo: "Video recibido que no llegó completo", detalle: "Media file too large (131052)" }]);
  });

  test("lo que salió bien no aparece, y va del más nuevo al más viejo", () => {
    const r = erroresDeLaConversacion([
      { ...base, id: "ok", status: "READ" },
      { ...base, id: "viejo", status: "FAILED", error: "x", createdAt: "2026-12-05T08:00:00.000Z" },
      { ...base, id: "nuevo", status: "FAILED", error: "y", createdAt: "2026-12-05T09:00:00.000Z" },
    ]);
    expect(r.map((e) => e.id)).toEqual(["nuevo", "viejo"]);
  });

  test("un mensaje que aún se está enviando no cuenta como error", () => {
    expect(erroresDeLaConversacion([{ ...base, status: "PENDING" }])).toEqual([]);
  });
});
