import { expect, test } from "@playwright/test";
import { alCambiarLlamada, alLlegarLlamada, edadDeLlamada, marcarMia, reloj } from "../src/features/calls/lib/llamadas-activas";

const AHORA = Date.parse("2026-12-12T10:00:10Z");
const aviso = { callId: "c1", conversationId: "chat1", personId: "p1", nombre: "Ana", desde: "2026-12-12T10:00:00Z" };
const toma = (answeredById?: string) => ({ callId: "c1", conversationId: "chat1", estado: "ANSWERING" as const, answeredById });

test.describe("llamadas activas (lógica)", () => {
  test("una llamada nueva aparece con sus datos y el mismo aviso dos veces no la duplica", () => {
    const una = alLlegarLlamada({}, aviso, AHORA);
    expect(una.c1).toEqual({ callId: "c1", conversationId: "chat1", personId: "p1", nombre: "Ana", desde: aviso.desde, mia: false });
    expect(alLlegarLlamada(una, aviso, AHORA)).toBe(una);
  });

  test("un aviso viejo (la llamada ya murió) no la resucita; uno sin hora válida sí cuenta como nuevo", () => {
    expect(alLlegarLlamada({}, aviso, Date.parse("2026-12-12T10:02:00Z"))).toEqual({});
    expect(Object.keys(alLlegarLlamada({}, { ...aviso, desde: "no es una hora" }, AHORA))).toEqual(["c1"]);
    expect(edadDeLlamada("no es una hora", AHORA)).toBe(0);
    expect(edadDeLlamada(aviso.desde, AHORA)).toBe(10_000);
  });

  test("si otra persona la toma, deja de sonar aquí", () => {
    const una = alLlegarLlamada({}, aviso, AHORA);
    expect(alCambiarLlamada(una, toma("otra"), "yo")).toEqual({});
    expect(alCambiarLlamada(marcarMia(una, "c1"), toma("otra"), "yo")).toEqual({});
  });

  test("si la tomé yo DESDE ESTA pestaña se queda; si la tomé desde otra pestaña mía, aquí se quita", () => {
    const una = alLlegarLlamada({}, aviso, AHORA);
    const mia = marcarMia(una, "c1");
    expect(mia.c1?.mia).toBe(true);
    expect(alCambiarLlamada(mia, toma("yo"), "yo")).toBe(mia);
    expect(alCambiarLlamada(mia, { ...toma("yo"), estado: "ACCEPTED" }, "yo")).toBe(mia);
    expect(alCambiarLlamada(una, toma("yo"), "yo")).toEqual({});
    expect(marcarMia(mia, "c1")).toBe(mia);
    expect(marcarMia(una, "otra")).toBe(una);
  });

  test("al terminar de cualquier forma se quita; un cambio desconocido o «sonando» se ignora", () => {
    const una = alLlegarLlamada({}, aviso, AHORA);
    for (const estado of ["ENDED", "REJECTED", "MISSED"] as const) expect(alCambiarLlamada(una, { callId: "c1", conversationId: "chat1", estado }, "yo")).toEqual({});
    expect(alCambiarLlamada(una, { callId: "otra", conversationId: "x", estado: "ENDED" }, "yo")).toBe(una);
    expect(alCambiarLlamada(una, { callId: "c1", conversationId: "chat1", estado: "RINGING" }, "yo")).toBe(una);
  });

  test("sin saber quién soy, o sin saber quién la tomó, una llamada tomada se quita aunque sea «mía»", () => {
    const mia = marcarMia(alLlegarLlamada({}, aviso, AHORA), "c1");
    expect(alCambiarLlamada(mia, toma("yo"), undefined)).toEqual({});
    expect(alCambiarLlamada(mia, toma(undefined), "yo")).toEqual({});
  });

  test("reloj", () => {
    expect(reloj(0)).toBe("00:00");
    expect(reloj(59.6)).toBe("00:59");
    expect(reloj(65)).toBe("01:05");
    expect(reloj(3725)).toBe("1:02:05");
    expect(reloj(-3)).toBe("00:00");
  });
});
