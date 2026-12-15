import { abrir, expect, test } from "./fixtures";

/**
 * «Preguntas sin respuesta» (D4): lo que la IA no supo contestar, con su ventana para responder. Se prueba en todos los
 * anchos del proyecto; en celular (menos de 640 px) se revisa además el estándar: sin desplazamiento lateral, botones de
 * 44 px, ventana que sube desde abajo y botón principal visible con el teclado abierto. El servidor se simula; los
 * permisos y el aislamiento entre cuentas reales se prueban en el backend.
 */
const pregunta = (id: string, question: string, extra: Record<string, unknown> = {}) => ({ id, conversationId: `c-${id}`, question, status: "PENDING", answer: null, createdAt: "2026-12-14T10:00:00Z", resolvedAt: null, ...extra });
const base = () => ({
  pending: [pregunta("q1", "¿Tienen garantía de 2 años? Compré hace poco y quiero saber si cubre también los accesorios y el envío de vuelta"), pregunta("q2", "¿Hacen factura electrónica?")],
  resolved: [pregunta("q0", "¿Atienden domingos?", { status: "ANSWERED", answer: "Sí, de 9 a 1.", resolvedAt: "2026-12-13T10:00:00Z" })],
  maxAnswer: 180,
});
const vacioLecciones = { pending: [], active: [], disabled: [], capacity: { used: 0, max: 20, chars: 0, maxChars: 2000 } };
const stats = { resolved: 0, hits: 0, accuracy: 0, ready: false, windowSize: 50, counts: { PENDING: 0, SENT_AS_IS: 0, EDITED: 0, UNUSED: 0, SUPERSEDED: 0 }, trainingMode: false, enabled: true, autoReply: true };

async function preparar(app: import("@playwright/test").Page, datos = base()) {
  const llamadas: { url: string; cuerpo: unknown }[] = [];
  await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats }));
  await app.route("**/api/ai/lessons", (r) => r.fulfill({ json: vacioLecciones }));
  await app.route("**/api/ai/questions", (r) => r.fulfill({ json: datos }));
  await app.route(/\/api\/ai\/questions\/[a-z0-9]+\/(answer|discard)$/, async (route) => {
    const req = route.request();
    llamadas.push({ url: req.url(), cuerpo: req.postDataJSON() });
    return route.fulfill({ json: { id: "q1", lessonCreated: true } });
  });
  return llamadas;
}

const esCelular = (app: import("@playwright/test").Page) => (app.viewportSize()?.width ?? 1440) < 640;
const sinLado = async (app: import("@playwright/test").Page) => expect(await app.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

test.describe("Preguntas sin respuesta (dueño)", () => {
  test.use({ rol: "propietario" });

  test("la lista muestra lo pendiente con su contador y lo ya resuelto", async ({ app }) => {
    await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    const tarjeta = app.getByTestId("preguntas-sin-respuesta");
    await expect(tarjeta.getByRole("heading", { name: /Preguntas sin respuesta/ })).toBeVisible();
    await expect(tarjeta.getByTestId("pregunta-pendiente")).toHaveCount(2);
    await expect(tarjeta.getByTestId("pregunta-pendiente").first()).toContainText("garantía de 2 años");
    await expect(tarjeta.getByTestId("pregunta-resuelta")).toContainText("Sí, de 9 a 1.");
    await sinLado(app);
  });

  test("responder: guarda la respuesta limpia y cierra la ventana", async ({ app }) => {
    const llamadas = await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await app.getByTestId("pregunta-pendiente").first().getByRole("button", { name: "Responder" }).click();
    const ventana = app.getByTestId("ventana-responder");
    await expect(ventana).toBeVisible();
    await expect(ventana.getByTestId("pregunta-del-cliente")).toContainText("garantía de 2 años");
    const guardar = ventana.getByRole("button", { name: "Guardar respuesta" });
    await expect(guardar).toBeDisabled();
    await ventana.getByTestId("respuesta-pregunta").fill("  Sí,   12 meses  desde la compra. ");
    await expect(ventana.getByTestId("contador-respuesta")).toHaveText("29 / 180");
    await guardar.click();
    await expect.poll(() => llamadas.length).toBe(1);
    expect(llamadas[0]!.url).toMatch(/\/ai\/questions\/q1\/answer$/);
    expect(llamadas[0]!.cuerpo).toEqual({ answer: "Sí, 12 meses desde la compra." });
    await expect(ventana).toBeHidden();
  });

  test("la respuesta no pasa del tope y el campo usa el teclado de texto con dictado", async ({ app }) => {
    await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await app.getByTestId("pregunta-pendiente").first().getByRole("button", { name: "Responder" }).click();
    const campo = app.getByTestId("respuesta-pregunta");
    await campo.fill("x".repeat(250));
    await expect(app.getByTestId("contador-respuesta")).toHaveText("180 / 180");
    await expect(campo).toHaveAttribute("inputmode", "text");
    await expect(campo).toHaveAttribute("autocapitalize", "sentences");
    await expect(app.getByTestId("ventana-responder")).toContainText("micrófono de tu teclado");
  });

  test("«Quitar» envía el descarte y «Cancelar» cierra sin enviar nada", async ({ app }) => {
    const llamadas = await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await app.getByTestId("pregunta-pendiente").nth(1).getByRole("button", { name: "Quitar" }).click();
    await expect.poll(() => llamadas.length).toBe(1);
    expect(llamadas[0]!.url).toMatch(/\/ai\/questions\/q2\/discard$/);
    await app.getByTestId("pregunta-pendiente").first().getByRole("button", { name: "Responder" }).click();
    await app.getByRole("button", { name: "Cancelar" }).click();
    await expect(app.getByTestId("ventana-responder")).toBeHidden();
    expect(llamadas).toHaveLength(1);
  });

  test("sin preguntas dice qué pasará cuando la IA no sepa algo", async ({ app }) => {
    await preparar(app, { pending: [], resolved: [], maxAnswer: 180 });
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("preguntas-sin-respuesta")).toContainText("No hay preguntas por responder");
  });

  test("la ventana responde en menos de 400 ms", async ({ app }) => {
    await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    const boton = app.getByTestId("pregunta-pendiente").first().getByRole("button", { name: "Responder" });
    await boton.waitFor();
    const ms = await app.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const t0 = performance.now();
          const obs = new MutationObserver(() => {
            if (document.querySelector('[data-testid="ventana-responder"]')) {
              obs.disconnect();
              resolve(performance.now() - t0);
            }
          });
          obs.observe(document.body, { childList: true, subtree: true });
          (Array.from(document.querySelectorAll('[data-testid="pregunta-pendiente"] button')).find((b) => b.textContent?.trim() === "Responder") as HTMLElement).click();
        }),
    );
    expect(ms).toBeLessThan(400);
  });

  test("en celular: botones de 44 px, ventana desde abajo, sin desplazarse de lado y con el botón visible con teclado", async ({ app }) => {
    test.skip(!esCelular(app), "Solo aplica a anchos de celular");
    await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await sinLado(app);
    const tarjeta = app.getByTestId("preguntas-sin-respuesta");
    for (const b of await tarjeta.getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await tarjeta.getByTestId("pregunta-pendiente").first().getByRole("button", { name: "Responder" }).click();
    const ventana = app.getByTestId("ventana-responder");
    await expect(ventana).toBeVisible();
    await app.waitForTimeout(450);
    const alto = app.viewportSize()!.height;
    const caja = (await ventana.boundingBox())!;
    expect(Math.round(caja.y + caja.height)).toBe(alto); // pegada abajo
    expect(caja.width).toBeLessThanOrEqual(app.viewportSize()!.width);
    for (const b of await ventana.getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // Teclado abierto: la pantalla útil baja a ~300 px; el botón principal y el campo siguen a la vista.
    await app.setViewportSize({ width: app.viewportSize()!.width, height: 320 });
    await app.getByTestId("respuesta-pregunta").fill("Sí");
    const guardar = ventana.getByRole("button", { name: "Guardar respuesta" });
    await expect(guardar).toBeInViewport();
    await sinLado(app);
  });

  test("en computador la ventana queda centrada", async ({ app }) => {
    test.skip(esCelular(app), "Solo aplica a computador");
    await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await app.getByTestId("pregunta-pendiente").first().getByRole("button", { name: "Responder" }).click();
    await app.waitForTimeout(500);
    const caja = (await app.getByTestId("ventana-responder").boundingBox())!;
    const { width, height } = app.viewportSize()!;
    expect(Math.abs(caja.x + caja.width / 2 - width / 2)).toBeLessThan(16); // margen: la barra de desplazamiento del navegador
    expect(caja.y).toBeGreaterThan(0);
    expect(caja.y + caja.height).toBeLessThan(height);
  });
});

test.describe("Preguntas sin respuesta (gerencia)", () => {
  test.use({ rol: "gerente" });
  test("la gerencia las ve y puede responder", async ({ app }) => {
    await preparar(app);
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("pregunta-pendiente")).toHaveCount(2);
    await expect(app.getByTestId("pregunta-pendiente").first().getByRole("button", { name: "Responder" })).toBeVisible();
  });
});

test.describe("Preguntas sin respuesta (asesor)", () => {
  test.use({ rol: "asesor" });
  test("un asesor no ve la tarjeta ni pide la lista", async ({ app }) => {
    const pedidos: string[] = [];
    await preparar(app);
    app.on("request", (r) => r.url().includes("/api/ai/questions") && pedidos.push(r.url()));
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await app.waitForTimeout(800);
    await expect(app.getByTestId("preguntas-sin-respuesta")).toHaveCount(0);
    expect(pedidos).toEqual([]);
  });
});
