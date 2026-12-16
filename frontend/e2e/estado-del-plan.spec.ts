import { expect, test } from "@playwright/test";
import { estadoDelPlan } from "../src/features/shell/estado-del-plan";

/** A4 · La misma regla que el servidor, sin navegador: bloqueada desde el instante del vencimiento, sin días de gracia. */
const AHORA = Date.parse("2026-12-16T15:00:00.000Z");
const iso = (ms: number) => new Date(AHORA + ms).toISOString();

test.describe("estadoDelPlan", () => {
  test("plan de pago: un milisegundo antes sigue por vencer; justo en el vencimiento y después, bloqueado", () => {
    expect(estadoDelPlan("Básico", iso(1), AHORA).estado).toBe("vence");
    expect(estadoDelPlan("Básico", iso(0), AHORA).estado).toBe("suspendido");
    expect(estadoDelPlan("Básico", iso(-1), AHORA).estado).toBe("suspendido");
  });

  test("sin días de gracia: un día o tres después del vencimiento sigue bloqueado", () => {
    expect(estadoDelPlan("Básico", iso(-86_400_000), AHORA).estado).toBe("suspendido");
    expect(estadoDelPlan("Básico", iso(-3 * 86_400_000), AHORA).estado).toBe("suspendido");
  });

  test("plan de pago: al día, por vencer y sin fecha", () => {
    expect(estadoDelPlan("Básico", iso(10 * 86_400_000), AHORA).estado).toBe("activo");
    expect(estadoDelPlan("Básico", iso(2 * 86_400_000), AHORA).estado).toBe("vence");
    expect(estadoDelPlan("Básico", null, AHORA).estado).toBe("activo");
  });

  test("demo: dura hasta la fecha y se bloquea igual en el instante del vencimiento", () => {
    expect(estadoDelPlan("Demo", iso(1), AHORA).estado).toBe("demo");
    expect(estadoDelPlan("Demo", iso(0), AHORA).estado).toBe("suspendido");
    expect(estadoDelPlan("Demo", null, AHORA).estado).toBe("demo");
  });
});
