import { expect, test } from "@playwright/test";
import { esReenviable, esReenviado, MAX_CHATS_REENVIO, MAX_MENSAJES_REENVIO, resumenDeReenvio, type ResultadoDeReenvio } from "../src/features/inbox/lib/reenviar";

/** Reglas puras de «Reenviar»: qué mensajes se pueden marcar y cómo se cuenta lo que pasó en cada chat. No abre el navegador. */
const base = { status: "SENT", body: null, attachment: null } as const;
const archivo = { id: "a1", kind: "IMAGE", mimeType: "image/jpeg", fileName: "foto.jpg" } as const;

test.describe("Qué mensajes se pueden marcar para reenviar", () => {
  test("texto con contenido, sí; vacío, no", () => {
    expect(esReenviable({ ...base, type: "TEXT", body: "Hola" })).toBe(true);
    expect(esReenviable({ ...base, type: "TEXT", body: "  " })).toBe(false);
  });

  test("imagen, video, audio y documento con su archivo, sí; sin archivo, no", () => {
    for (const type of ["IMAGE", "VIDEO", "AUDIO", "DOCUMENT"] as const) {
      expect(esReenviable({ ...base, type, attachment: archivo })).toBe(true);
      expect(esReenviable({ ...base, type })).toBe(false);
    }
  });

  test("notas, plantillas, ubicación, botones y no soportados, no", () => {
    for (const type of ["NOTE", "TEMPLATE", "LOCATION", "INTERACTIVE", "UNSUPPORTED"] as const) {
      expect(esReenviable({ ...base, type, body: "texto", attachment: archivo })).toBe(false);
    }
  });

  test("uno que falló, que se está enviando o que aún no tiene identificador, no", () => {
    expect(esReenviable({ ...base, type: "TEXT", body: "Hola", status: "FAILED" })).toBe(false);
    expect(esReenviable({ ...base, type: "TEXT", body: "Hola", status: "PENDING" })).toBe(false);
    expect(esReenviable({ ...base, type: "TEXT", body: "Hola", optimistic: true })).toBe(false);
  });

  test("un mensaje reenviado se reconoce por su marca", () => {
    expect(esReenviado({ payload: { forwarded: true } })).toBe(true);
    expect(esReenviado({ payload: { kind: "sticker" } })).toBe(false);
    expect(esReenviado({ payload: null })).toBe(false);
    expect(esReenviado({})).toBe(false);
  });

  test("los topes son los del servidor", () => {
    expect(MAX_MENSAJES_REENVIO).toBe(20);
    expect(MAX_CHATS_REENVIO).toBe(5);
  });
});

test.describe("El resumen de un reenvío, chat por chat", () => {
  const nombre = (id: string) => ({ c2: "Ana", c3: "Luis", c4: "Marta" })[id] ?? id;
  const r = (extra: Partial<ResultadoDeReenvio> & { conversationId: string }): ResultadoDeReenvio => ({ sent: 0, failed: [], ...extra });

  test("todo enviado", () => {
    const { lineas, todoBien } = resumenDeReenvio([r({ conversationId: "c2", sent: 1 }), r({ conversationId: "c3", sent: 3 })], nombre);
    expect(lineas).toEqual([
      { id: "c2", nombre: "Ana", ok: true, texto: "Enviado (1 mensaje)" },
      { id: "c3", nombre: "Luis", ok: true, texto: "Enviado (3 mensajes)" },
    ]);
    expect(todoBien).toBe(true);
  });

  test("un chat bloqueado dice por qué y no cuenta como enviado", () => {
    const { lineas, todoBien } = resumenDeReenvio([r({ conversationId: "c2", blocked: { code: "WINDOW_CLOSED", message: "No se envió porque la ventana de 24 h cerró. Envía una plantilla." } })], nombre);
    expect(lineas[0]).toEqual({ id: "c2", nombre: "Ana", ok: false, texto: "No se envió: No se envió porque la ventana de 24 h cerró. Envía una plantilla." });
    expect(todoBien).toBe(false);
  });

  test("enviados algunos y fallados otros, con el motivo una sola vez", () => {
    const { lineas } = resumenDeReenvio([r({ conversationId: "c4", sent: 2, failed: [{ messageId: "m1", reason: "Media upload error" }, { messageId: "m2", reason: "Media upload error" }] })], nombre);
    expect(lineas[0]).toEqual({ id: "c4", nombre: "Marta", ok: false, texto: "Se enviaron 2; no se enviaron 2: Media upload error" });
  });

  test("ninguno enviado por fallo", () => {
    const { lineas } = resumenDeReenvio([r({ conversationId: "c2", failed: [{ messageId: "m1", reason: "El archivo ya no está disponible" }] })], nombre);
    expect(lineas[0]?.texto).toBe("No se envió: El archivo ya no está disponible");
  });
});
