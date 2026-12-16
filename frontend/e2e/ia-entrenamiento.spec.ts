import { abrir, expect, test } from "./fixtures";

/**
 * La tarjeta «Entrenamiento» del agente de IA: el interruptor (guarda al instante y lo puede usar cualquier cargo que
 * atiende), el porcentaje de acierto y la recomendación, que nunca cambia el modo sola. El acierto se simula; el
 * cálculo real se prueba en el backend.
 */
const stats = (resolved: number, hits: number, estado: { trainingMode: boolean; enabled: boolean; autoReply: boolean } = { trainingMode: false, enabled: true, autoReply: true }) => ({
  resolved,
  hits,
  accuracy: resolved ? hits / resolved : null,
  ready: resolved >= 30 && hits / resolved >= 0.9,
  windowSize: 50,
  counts: { PENDING: 0, SENT_AS_IS: hits, EDITED: 0, UNUSED: resolved - hits, SUPERSEDED: 0 },
  ...estado,
});

test.describe("Entrenamiento del agente de IA (dueño)", () => {
  test.use({ rol: "propietario" });

  test("sin respuestas revisadas explica cómo empezar", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0) }));
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    const tarjeta = app.getByTestId("entrenamiento");
    await expect(tarjeta).toBeVisible();
    await expect(app.getByTestId("sin-datos-entrenamiento")).toBeVisible();
    await expect(tarjeta.getByRole("switch", { name: "Modo entrenamiento" })).toBeVisible();
  });

  test("con pocas respuestas muestra el porcentaje y dice que todavía no es momento", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(10, 9) }));
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("acierto")).toHaveText("90 % de acierto");
    await expect(app.getByTestId("recomendacion")).toContainText("Todavía no es momento");
  });

  test("con 30 respuestas y 90 % recomienda pasar a modo activo, pero el entrenamiento sigue como estaba", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(30, 28) }));
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("recomendacion")).toContainText("Tú decides cuándo");
    const interruptor = app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" });
    const antes = await interruptor.getAttribute("aria-checked");
    await app.waitForTimeout(500);
    expect(await interruptor.getAttribute("aria-checked")).toBe(antes);
  });

  test("al encender el entrenamiento se guarda al instante, sin «Guardar cambios»", async ({ app }) => {
    let estado = { trainingMode: false, enabled: false, autoReply: true };
    let enviado: Record<string, unknown> | null = null;
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0, estado) }));
    await app.route("**/api/ai/training-mode", async (route) => {
      enviado = route.request().postDataJSON();
      estado = { trainingMode: (enviado as { enabled: boolean }).enabled, enabled: true, autoReply: true };
      await route.fulfill({ json: estado });
    });
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    const interruptor = app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" });
    await expect(interruptor).toHaveAttribute("aria-checked", "false");
    await interruptor.click();
    await expect.poll(() => enviado).toEqual({ enabled: true });
    await expect(interruptor).toHaveAttribute("aria-checked", "true");
    await expect(app.getByText("Entrenamiento encendido")).toBeVisible();
    // Es un interruptor, no un formulario: no deja nada pendiente por guardar.
    await expect(app.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  });

  test("si el agente está apagado en la cuenta lo avisa, porque entonces no propondría nada", async ({ app }) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0, { trainingMode: true, enabled: false, autoReply: true }) }));
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("agente-apagado")).toContainText("apagado");
  });
});

test.describe("Entrenamiento del agente de IA (asesor)", () => {
  test.use({ rol: "asesor" });

  test("el asesor ve «Agente IA» en el menú y solo la tarjeta de entrenamiento, sin instrucciones ni llaves", async ({ app }, testInfo) => {
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0) }));
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("entrenamiento")).toBeVisible();
    // El menú inferior del celular no trae esta sección para ningún cargo (ya era así): allí se entra por la dirección.
    if (!testInfo.project.name.startsWith("movil")) await expect(app.getByRole("link", { name: "Redzy", exact: true }).first()).toBeVisible();
    await expect(app.getByText("Instrucciones y conocimiento")).toHaveCount(0);
    await expect(app.getByText("Llave propia")).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Guardar cambios" })).toHaveCount(0);
  });

  test("el asesor puede encender el entrenamiento", async ({ app }) => {
    let estado = { trainingMode: false, enabled: true, autoReply: true };
    let enviado: Record<string, unknown> | null = null;
    await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0, estado) }));
    await app.route("**/api/ai/training-mode", async (route) => {
      enviado = route.request().postDataJSON();
      estado = { trainingMode: (enviado as { enabled: boolean }).enabled, enabled: true, autoReply: true };
      await route.fulfill({ json: estado });
    });
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    const interruptor = app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" });
    await expect(interruptor).toBeEnabled();
    await interruptor.click();
    await expect.poll(() => enviado).toEqual({ enabled: true });
    await expect(interruptor).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("Entrenamiento: apagarlo no deja a la IA escribiendo sola sin que lo decida el dueño", () => {
  const encendidoYResponde = { trainingMode: true, enabled: true, autoReply: true };

  test.describe("asesor", () => {
    test.use({ rol: "asesor" });

    test("con el entrenamiento encendido y «Responde solo» encendido, el asesor no puede apagarlo y se le dice por qué", async ({ app }) => {
      await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0, encendidoYResponde) }));
      await abrir(app, "/agente-ia?pestana=aprendizaje");
      const interruptor = app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" });
      await expect(interruptor).toHaveAttribute("aria-checked", "true");
      await expect(interruptor).toBeDisabled();
      await expect(app.getByTestId("apagar-solo-dueno")).toContainText("dueño o administrador");
    });

    test("si apagarlo es inofensivo («Responde solo» apagado), el asesor sí puede", async ({ app }) => {
      await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0, { ...encendidoYResponde, autoReply: false }) }));
      await abrir(app, "/agente-ia?pestana=aprendizaje");
      await expect(app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" })).toBeEnabled();
      await expect(app.getByTestId("apagar-solo-dueno")).toHaveCount(0);
    });

    test("si el agente está apagado y el asesor enciende el entrenamiento, se le dice que un administrador debe encender el agente", async ({ app }) => {
      let estado = { trainingMode: false, enabled: false, autoReply: true };
      await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0, estado) }));
      await app.route("**/api/ai/training-mode", async (route) => {
        estado = { trainingMode: true, enabled: false, autoReply: true };
        await route.fulfill({ json: estado });
      });
      await abrir(app, "/agente-ia?pestana=aprendizaje");
      await app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" }).click();
      await expect(app.getByTestId("agente-apagado")).toContainText("administrador");
    });
  });

  test.describe("dueño", () => {
    test.use({ rol: "propietario" });

    test("el dueño sí puede apagarlo aunque «Responde solo» esté encendido", async ({ app }) => {
      await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(0, 0, encendidoYResponde) }));
      await abrir(app, "/agente-ia?pestana=aprendizaje");
      await expect(app.getByTestId("entrenamiento").getByRole("switch", { name: "Modo entrenamiento" })).toBeEnabled();
    });
  });
});

test.describe("Entrenamiento del agente de IA (observador)", () => {
  test.use({ rol: "observador" });

  test("el observador no tiene la página en el menú", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(app.getByRole("link", { name: "Redzy", exact: true })).toHaveCount(0);
  });
});
