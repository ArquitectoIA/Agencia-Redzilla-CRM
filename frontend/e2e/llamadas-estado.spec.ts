import { expect, test } from "@playwright/test";
import { alCambiarLlamada, alLlegarLlamada, reloj } from "../src/features/calls/lib/llamadas-activas";

const aviso = { callId: "c1", conversationId: "chat1", personId: "p1", nombre: "Ana", desde: "2026-12-12T10:00:00Z" };

test.describe("llamadas activas (lógica)", () => {
  test("una llamada nueva aparece y el mismo aviso dos veces no la duplica", () => {
    const una = alLlegarLlamada({}, aviso);
    expect(Object.keys(una)).toEqual(["c1"]);
    expect(alLlegarLlamada(una, aviso)).toBe(una);
  });

  test("si otra persona la toma, deja de sonar aquí; si la tomo yo, queda mía", () => {
    const una = alLlegarLlamada({}, aviso);
    expect(alCambiarLlamada(una, { callId: "c1", conversationId: "chat1", estado: "ANSWERING", answeredById: "otra" }, "yo")).toEqual({});
    const mia = alCambiarLlamada(una, { callId: "c1", conversationId: "chat1", estado: "ANSWERING", answeredById: "yo" }, "yo");
    expect(mia.c1?.mia).toBe(true);
    expect(alCambiarLlamada(mia, { callId: "c1", conversationId: "chat1", estado: "ACCEPTED", answeredById: "yo" }, "yo")).toBe(mia);
  });

  test("al terminar de cualquier forma se quita; un cambio desconocido se ignora", () => {
    const una = alLlegarLlamada({}, aviso);
    for (const estado of ["ENDED", "REJECTED", "MISSED"] as const) expect(alCambiarLlamada(una, { callId: "c1", conversationId: "chat1", estado }, "yo")).toEqual({});
    expect(alCambiarLlamada(una, { callId: "otra", conversationId: "x", estado: "ENDED" }, "yo")).toBe(una);
    expect(alCambiarLlamada(una, { callId: "c1", conversationId: "chat1", estado: "RINGING" }, "yo")).toBe(una);
  });

  test("sin saber quién soy, una llamada tomada se quita (no se asume que es mía)", () => {
    const una = alLlegarLlamada({}, aviso);
    expect(alCambiarLlamada(una, { callId: "c1", conversationId: "chat1", estado: "ANSWERING", answeredById: "yo" }, undefined)).toEqual({});
  });

  test("reloj", () => {
    expect(reloj(0)).toBe("00:00");
    expect(reloj(65)).toBe("01:05");
    expect(reloj(3725)).toBe("1:02:05");
    expect(reloj(-3)).toBe("00:00");
  });
});
