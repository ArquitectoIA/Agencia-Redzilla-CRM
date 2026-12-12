import { abrir, expect, test } from "./fixtures";

/** La IA se activa desde el encabezado, la fila no muestra al asesor y «atrás» desde la hoja de vida vuelve a la bandeja. */
const filaDe = (page: import("@playwright/test").Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });

test.describe("Bandeja: IA en el encabezado, fila limpia y volver", () => {
  test("el interruptor de la IA está en el encabezado y cambia de estado", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await filaDe(app, /Carlos Andrés Pérez/).click();
    const interruptor = app.locator("header").getByRole("switch", { name: "Agente de IA en esta conversación" });
    await expect(interruptor).toBeVisible();
    const antes = await interruptor.getAttribute("aria-checked");
    await interruptor.click();
    await expect(interruptor).not.toHaveAttribute("aria-checked", antes ?? "");
    await interruptor.click();
    await expect(interruptor).toHaveAttribute("aria-checked", antes ?? "");
  });

  test("la fila no muestra al asesor y quien habló va en negrita", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(filaDe(app, /María Fernanda/).first()).toBeVisible();
    await expect(filaDe(app, /María Fernanda/).first()).not.toContainText(/Camilo|Valentina/);
    await expect(app.locator('a[href^="/bandeja/"] span.font-bold').filter({ hasText: /^\S+:\s*$/ }).first()).toBeVisible();
  });

  test("desde el chat, el nombre abre la hoja de vida y «Bandeja» vuelve al mismo chat", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await filaDe(app, /Carlos Andrés Pérez/).click();
    await app.waitForURL(/\/bandeja\/[a-z0-9]+/);
    const chat = new URL(app.url()).pathname;
    await app.locator("header").getByRole("link", { name: /Carlos Andrés Pérez/ }).click();
    await app.waitForURL(/\/contactos\//);
    await app.locator(`a[href="${chat}"]`).last().click();
    await app.waitForURL(/\/bandeja/);
    expect(new URL(app.url()).pathname).toBe(chat);
  });
});
