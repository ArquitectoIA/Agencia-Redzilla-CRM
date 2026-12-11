import { abrir, expect, test } from "./fixtures";

/**
 * La tarjeta «Entrenamiento» del agente de IA: el interruptor, el porcentaje de acierto y la recomendación, que nunca
 * cambia el modo sola. El acierto se simula; el cálculo real se prueba en el backend.
 */
test.use({ rol: "propietario" });

const stats = (resolved: number, hits: number) => ({
  resolved,
  hits,
  accuracy: resolved ? hits / resolved : null,
  ready: resolved >= 30 && hits / resolved >= 0.9,
  windowSize: 50,
  counts: { PENDING: 0, SENT_AS_IS: hits, EDITED: 0, UNUSED: resolved - hits, SUPERSEDED: 0 },
});

test.describe("Entrenamiento del agente de IA", () => {
  test("sin respuestas revisadas explica cómo empezar", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0) }));
    await abrir(app, "/agente-ia");
    const tarjeta = app.getByTestId("entrenamiento");
    await expect(tarjeta).toBeVisible();
    await expect(app.getByTestId("sin-datos-entrenamiento")).toBeVisible();
    await expect(tarjeta.getByRole("switch", { name: "Modo entrenamiento" })).toBeVisible();
  });

  test("con pocas respuestas muestra el porcentaje y dice que todavía no es momento", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(10, 9) }));
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("acierto")).toHaveText("90 % de acierto");
    await expect(app.getByTestId("recomendacion")).toContainText("Todavía no es momento");
  });

  test("con 30 respuestas y 90 % recomienda pasar a modo activo, pero el entrenamiento sigue como estaba", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(30, 28) }));
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("recomendacion")).toContainText("Tú decides cuándo");
    const interruptor = app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" });
    const antes = await interruptor.getAttribute("aria-checked");
    await app.waitForTimeout(500);
    expect(await interruptor.getAttribute("aria-checked")).toBe(antes);
  });

  test("al encender el entrenamiento y guardar, el servidor recibe trainingMode verdadero", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0) }));
    let enviado: Record<string, unknown> | null = null;
    // Se guarda la configuración real que llega al abrir, para devolverla en la respuesta simulada del guardado.
    let configuracion: Record<string, unknown> = {};
    app.on("response", async (r) => {
      if (r.url().endsWith("/api/ai/config") && r.request().method() === "GET") configuracion = await r.json().catch(() => configuracion);
    });
    await app.route("**/api/ai/config", async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      enviado = route.request().postDataJSON();
      await route.fulfill({ json: { ...configuracion, trainingMode: true } });
    });
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("entrenamiento")).toBeVisible();
    const interruptor = app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" });
    if ((await interruptor.getAttribute("aria-checked")) === "true") await interruptor.click();
    await interruptor.click();
    await app.getByRole("button", { name: "Guardar cambios" }).click();
    await expect.poll(() => enviado).toMatchObject({ trainingMode: true });
  });
});
