import { expect as esperar, type Page } from "@playwright/test";
import { abrir, expect, sesionDe, test } from "./fixtures";

/**
 * P2-2: dos personas del equipo en el mismo chat se ven entre sí («está viendo», «está escribiendo»), con el servidor y
 * el tiempo real de verdad. La asesora abre el chat; el gerente entra después y debe verla.
 */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);

test("se ve quién más está en el chat y cuándo escribe", async ({ app, browser, baseURL }) => {
  // Segunda persona (la asesora), con su propia sesión.
  const contexto = await browser.newContext({ baseURL: baseURL ?? undefined, viewport: { width: 1440, height: 900 } });
  const asesora = await contexto.newPage();
  await asesora.addInitScript(() => {
    try {
      window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
      window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
    } catch {
      /* sin almacenamiento */
    }
  });
  await asesora.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("asesor") }));
  // Para poder escribir en cualquier chat de la demostración, la ventana se simula abierta.
  await asesora.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const res = await route.fetch();
    const json = await res.json();
    if (json?.send) {
      json.send = { canSend: true, reason: null };
      json.window = { applies: true, expiresAt: null, isOpen: true };
    }
    await route.fulfill({ response: res, json });
  });

  try {
    await abrir(asesora, "/bandeja?vista=todas");
    await asesora.locator('a[href^="/bandeja/"]').first().click();
    await esperar(caja(asesora)).toBeVisible();
    const chat = asesora.url();

    // El gerente entra al mismo chat y ve que ya está la asesora.
    await abrir(app, chat.replace(/^https?:\/\/[^/]+/, ""));
    await expect(app.getByRole("status").filter({ hasText: "está viendo este chat" })).toBeVisible({ timeout: 20_000 });

    // Ella empieza a escribir: el gerente lo ve.
    await caja(asesora).pressSequentially("Hola, ya te ayudo", { delay: 30 });
    await expect(app.getByRole("status").filter({ hasText: "está escribiendo" })).toBeVisible({ timeout: 20_000 });
    // Y se apaga solo cuando deja de escribir.
    await expect(app.getByRole("status").filter({ hasText: "está escribiendo" })).toHaveCount(0, { timeout: 20_000 });

    // Al salir del chat, desaparece.
    await asesora.goto("/bandeja?vista=todas");
    await expect(app.getByRole("status").filter({ hasText: "está viendo este chat" })).toHaveCount(0, { timeout: 20_000 });
  } finally {
    await contexto.close();
  }
});
