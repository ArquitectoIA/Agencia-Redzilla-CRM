import { abrir, expect, test } from "./fixtures";

/** P2-3: el chat abierto dice qué plazo corre y cuál se venció (la API se simula para fijar las horas). */
const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();
const dentro = (minutos: number) => new Date(Date.now() + minutos * 60_000).toISOString();

async function abrirChatConPlazos(page: import("@playwright/test").Page, plazos: Record<string, unknown>) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    // La pantalla puede volver a leer el chat justo cuando la prueba cierra: eso no es un fallo.
    try {
      const real = await route.fetch();
      if (!real.ok()) return await route.fulfill({ response: real });
      const detalle = await real.json();
      await route.fulfill({ status: real.status(), json: { ...detalle, status: "OPEN", ...plazos } });
    } catch {
      return;
    }
  });
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
}

test.describe("Plazos en el chat abierto", () => {
  test("un chat nuevo sin responder con plazo vencido dice «Primera respuesta vencida» y el de resolución aparte", async ({ app }) => {
    await abrirChatConPlazos(app, { slaDueAt: hace(3), firstResponseAt: null, resolutionDueAt: hace(60) });
    await expect(app.getByText("Primera respuesta vencida").filter({ visible: true }).first()).toBeVisible();
    await expect(app.getByText("Plazo de resolución vencido").filter({ visible: true }).first()).toBeVisible();
  });

  test("un chat ya atendido con tiempo por delante dice «Responder antes de» y «Resolver antes de»", async ({ app }) => {
    await abrirChatConPlazos(app, { slaDueAt: dentro(10), firstResponseAt: hace(120), resolutionDueAt: dentro(300) });
    await expect(app.getByText(/Responder antes de /).filter({ visible: true }).first()).toBeVisible();
    await expect(app.getByText(/Resolver antes de /).filter({ visible: true }).first()).toBeVisible();
  });

  test("sin plazos no aparece ninguna insignia de plazo", async ({ app }) => {
    await abrirChatConPlazos(app, { slaDueAt: null, resolutionDueAt: null });
    await expect(app.getByRole("button", { name: /^Ver ficha$|^Ocultar ficha$/ })).toBeVisible();
    await expect(app.getByText(/vencid|antes de /).filter({ visible: true })).toHaveCount(0);
  });
});
