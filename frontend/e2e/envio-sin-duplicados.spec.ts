import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P1-3 (resto): si se corta la conexión al enviar, la pantalla reintenta sola con el MISMO identificador de envío
 * (el servidor no manda otro mensaje) y se ve una sola burbuja. La API se simula para controlar el corte.
 */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);

test("un corte al enviar se reintenta con el mismo identificador y sale un solo mensaje", async ({ app }) => {
  const cuerpos: { clientId?: string; body?: string }[] = [];
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    cuerpos.push(route.request().postDataJSON());
    if (cuerpos.length === 1) return route.abort("connectionreset");
    await route.fulfill({
      json: {
        id: "real1",
        conversationId: "x",
        direction: "OUTBOUND",
        senderType: "USER",
        senderUserId: "u",
        type: "TEXT",
        body: cuerpos[0].body,
        mediaUrl: null,
        templateName: null,
        status: "SENT",
        error: null,
        aiModel: null,
        createdAt: new Date().toISOString(),
      },
    });
  });

  await abrir(app, "/bandeja?vista=todas");
  await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await caja(app).fill("Mensaje con corte de red");
  await caja(app).press("Enter");

  await expect.poll(() => cuerpos.length, { timeout: 15_000 }).toBe(2);
  expect(cuerpos[0].clientId).toBeTruthy();
  expect(cuerpos[1].clientId).toBe(cuerpos[0].clientId);
  await expect(app.getByText("Mensaje con corte de red", { exact: true })).toHaveCount(1);
});
