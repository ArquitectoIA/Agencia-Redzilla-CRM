import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * La respuesta que propone la IA aparece en el cuadro del chat con su etiqueta, se puede cambiar o descartar, y nunca se
 * envía sola. El servidor se simula (lo real se prueba en el backend); aquí se prueba lo que ve la persona.
 */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés Pérez/;
const PROPUESTA = "Hola Carlos, con gusto te ayudo con tu pedido.";

async function prepararChat(page: Page, estado: { propuesta: boolean; descartes: number; envios: number }) {
  // El borrador simulado se devuelve al recargar, como haría el servidor.
  let borrador: string | null = null;
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: null, isOpen: true };
        json.draft = borrador;
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró con una petición en vuelo.
    }
  });
  // La app guarda en el servidor lo que se escribe (borrador): se simula para no dejar texto en los chats reales.
  await page.route(/\/api\/conversations\/[a-z0-9]+\/draft$/, async (route) => {
    borrador = (route.request().postDataJSON() as { text?: string } | null)?.text || null;
    await route.fulfill({ status: 204 });
  });
  await page.route(/\/api\/ai\/conversations\/[a-z0-9]+\/suggestion$/, async (route) => {
    const metodo = route.request().method();
    if (metodo === "DELETE") {
      estado.descartes += 1;
      estado.propuesta = false;
      return route.fulfill({ status: 204 });
    }
    await route.fulfill({ json: estado.propuesta ? { id: "s-e2e", text: PROPUESTA, model: "mock", source: "TRAINING" } : {} });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages$/, async (route) => {
    if (route.request().method() === "POST") estado.envios += 1;
    await route.fallback();
  });
}

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, carlos).click();
  await expect(caja(page)).toBeVisible();
}

test.describe("Respuesta propuesta por la IA en el chat", () => {
  test("aparece en el cuadro con su etiqueta y no se envía sola", async ({ app }) => {
    const estado = { propuesta: true, descartes: 0, envios: 0 };
    await prepararChat(app, estado);
    await abrirChat(app);
    await expect(app.getByTestId("propuesta-ia")).toContainText("Respuesta propuesta por la IA");
    await expect(caja(app)).toHaveValue(PROPUESTA);
    expect(estado.envios).toBe(0);
  });

  test("«Descartar» vacía el cuadro y quita la etiqueta", async ({ app }) => {
    const estado = { propuesta: true, descartes: 0, envios: 0 };
    await prepararChat(app, estado);
    await abrirChat(app);
    await expect(caja(app)).toHaveValue(PROPUESTA);
    await app.getByRole("button", { name: "Descartar" }).click();
    await expect(app.getByTestId("propuesta-ia")).toHaveCount(0);
    await expect(caja(app)).toHaveValue("");
    expect(estado.descartes).toBe(1);
  });

  test("si la persona ya escribió algo, la propuesta no le pisa el texto", async ({ app }) => {
    const estado = { propuesta: false, descartes: 0, envios: 0 };
    await prepararChat(app, estado);
    await abrirChat(app);
    const guardado = app.waitForResponse((r) => r.url().includes("/draft") && r.request().method() === "PUT" && r.ok());
    await caja(app).fill("Mi propio texto");
    await guardado;
    estado.propuesta = true;
    await app.reload();
    await expect(caja(app)).toBeVisible();
    await expect(app.getByTestId("propuesta-ia")).toBeVisible();
    await expect(caja(app)).not.toHaveValue(PROPUESTA);
    await caja(app).fill("");
  });

  test("sin propuesta no se ve la etiqueta", async ({ app }) => {
    const estado = { propuesta: false, descartes: 0, envios: 0 };
    await prepararChat(app, estado);
    await abrirChat(app);
    await expect(app.getByTestId("propuesta-ia")).toHaveCount(0);
  });
});
