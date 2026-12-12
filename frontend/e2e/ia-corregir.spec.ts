import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * «Corregir» en la respuesta propuesta por la IA: la persona dice qué estuvo mal, la IA rehace la propuesta y nada se
 * envía al cliente. El servidor se simula; lo real se prueba en el backend.
 */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const PROPUESTA = "Hola Carlos, ¡con gusto te ayudo con tu pedido!";
const NUEVA = "Hola Carlos, te ayudo con tu pedido.";

async function preparar(page: Page, estado: { envios: number; correcciones: { feedback: string; asLesson: boolean }[]; falla: boolean }) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: null, isOpen: true };
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró con una petición en vuelo.
    }
  });
  // La app guarda en el servidor lo que se escribe (borrador): aquí se simula para no dejar texto en los chats reales.
  await page.route(/\/api\/conversations\/[a-z0-9]+\/draft$/, (route) => route.fulfill({ status: 204 }));
  await page.route(/\/api\/ai\/conversations\/[a-z0-9]+\/suggestion$/, (route) => route.fulfill({ json: { id: "s-1", text: PROPUESTA, model: "mock", source: "BUTTON" } }));
  await page.route(/\/api\/ai\/conversations\/[a-z0-9]+\/correct$/, async (route) => {
    if (estado.falla) return route.fulfill({ status: 503, json: { message: "La IA no está disponible o se alcanzó el tope de gasto: no se pudo corregir la propuesta." } });
    estado.correcciones.push(route.request().postDataJSON());
    await route.fulfill({ json: { id: "s-2", text: NUEVA, model: "mock", isFallback: false } });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages$/, async (route) => {
    if (route.request().method() === "POST") estado.envios += 1;
    await route.fallback();
  });
}

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, /Carlos Andrés Pérez/).click();
  await expect(caja(page)).toBeVisible();
}

test.describe("«Corregir» la respuesta propuesta", () => {
  test("pide la frase, rehace la propuesta, la pone en el cuadro y no envía nada", async ({ app }) => {
    const estado = { envios: 0, correcciones: [] as { feedback: string; asLesson: boolean }[], falla: false };
    await preparar(app, estado);
    await abrirChat(app);
    await expect(caja(app)).toHaveValue(PROPUESTA);
    await app.getByTestId("propuesta-ia").getByRole("button", { name: "Corregir" }).click();
    await app.getByPlaceholder("¿Qué estuvo mal?").fill("Sin signos de exclamación");
    await app.getByRole("button", { name: "Rehacer" }).click();
    await expect(app.getByTestId("propuesta-ia-texto")).toHaveText(NUEVA);
    await expect(caja(app)).toHaveValue(NUEVA);
    expect(estado.correcciones).toEqual([{ feedback: "Sin signos de exclamación", asLesson: false }]);
    expect(estado.envios).toBe(0);
  });

  test("«Sugerir como lección» envía la marca", async ({ app }) => {
    const estado = { envios: 0, correcciones: [] as { feedback: string; asLesson: boolean }[], falla: false };
    await preparar(app, estado);
    await abrirChat(app);
    await app.getByTestId("propuesta-ia").getByRole("button", { name: "Corregir" }).click();
    await app.getByPlaceholder("¿Qué estuvo mal?").fill("Tutea al cliente");
    await app.getByLabel("Sugerir como lección").check();
    await app.getByRole("button", { name: "Rehacer" }).click();
    await expect.poll(() => estado.correcciones.length).toBe(1);
    expect(estado.correcciones[0]).toEqual({ feedback: "Tutea al cliente", asLesson: true });
  });

  test("sin frase no se puede rehacer", async ({ app }) => {
    const estado = { envios: 0, correcciones: [] as { feedback: string; asLesson: boolean }[], falla: false };
    await preparar(app, estado);
    await abrirChat(app);
    await app.getByTestId("propuesta-ia").getByRole("button", { name: "Corregir" }).click();
    await expect(app.getByRole("button", { name: "Rehacer" })).toBeDisabled();
  });

  test("si la IA no puede, avisa y deja la propuesta como estaba", async ({ app }) => {
    const estado = { envios: 0, correcciones: [] as { feedback: string; asLesson: boolean }[], falla: true };
    await preparar(app, estado);
    await abrirChat(app);
    await app.getByTestId("propuesta-ia").getByRole("button", { name: "Corregir" }).click();
    await app.getByPlaceholder("¿Qué estuvo mal?").fill("Más corto");
    await app.getByRole("button", { name: "Rehacer" }).click();
    await expect(app.getByText(/no se pudo corregir la propuesta/)).toBeVisible();
    await expect(app.getByTestId("propuesta-ia-texto")).toHaveText(PROPUESTA);
  });
});
