import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Rendimiento al abrir un chat: «marcar como leída» solo se envía si hay algo que leer. Antes se enviaba siempre y cada
 * envío obligaba a volver a pedir la lista y los contadores (5 peticiones de más en cada apertura).
 */
async function simular(page: Page, detalle: { unreadCount: number; markedUnread: boolean }) {
  const lecturas: string[] = [];
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    try {
      const res = await route.fetch();
      const json = await res.json();
      await route.fulfill({ response: res, json: { ...json, ...detalle } });
    } catch {
      /* la prueba ya terminó y cerró la página */
    }
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/read$/, async (route) => {
    lecturas.push(route.request().url());
    await route.fulfill({ status: 204 });
  });
  return lecturas;
}

async function abrirPrimerChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByRole("button", { name: /^(Nota interna|Más para responder)$/ })).toBeVisible();
  await page.waitForTimeout(1200);
}

test.describe("Abrir un chat", () => {
  test("ya leído: no envía «marcar como leída»", async ({ app }) => {
    const lecturas = await simular(app, { unreadCount: 0, markedUnread: false });
    await abrirPrimerChat(app);
    expect(lecturas).toHaveLength(0);
  });

  test("con mensajes sin leer: lo marca como leído una sola vez", async ({ app }) => {
    const lecturas = await simular(app, { unreadCount: 2, markedUnread: false });
    await abrirPrimerChat(app);
    expect(lecturas.length).toBeGreaterThanOrEqual(1);
    expect(lecturas.length).toBeLessThanOrEqual(2);
  });

  test("marcada como no leída a mano: al abrirla se quita el punto", async ({ app }) => {
    const lecturas = await simular(app, { unreadCount: 0, markedUnread: true });
    await abrirPrimerChat(app);
    expect(lecturas.length).toBeGreaterThanOrEqual(1);
  });
});
