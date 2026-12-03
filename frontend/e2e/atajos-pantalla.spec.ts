import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** P2-4 (atajos de teclado) en pantalla: moverse entre chats, buscar, archivar y la ayuda. */
const filas = (page: Page) => page.locator('a[href^="/bandeja/"]');
const idDe = (url: string) => new URL(url).pathname.split("/").pop();

test.describe("Atajos de la bandeja", () => {
  test("J y K pasan al chat siguiente y al anterior", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await filas(app).first().click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    const primero = idDe(app.url());
    await app.keyboard.press("j");
    await expect.poll(() => idDe(app.url())).not.toBe(primero);
    await app.keyboard.press("k");
    await expect.poll(() => idDe(app.url())).toBe(primero);
  });

  test("«/» lleva a la búsqueda y ahí las letras se escriben sin activar atajos", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.keyboard.press("/");
    const campo = app.getByPlaceholder("Buscar por nombre, teléfono o mensaje");
    await expect(campo).toBeFocused();
    await app.keyboard.type("jek");
    await expect(campo).toHaveValue("jek");
  });

  test("«?» muestra la ayuda con los atajos", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.keyboard.press("?");
    const ayuda = app.getByRole("dialog", { name: "Atajos de teclado" });
    await expect(ayuda).toBeVisible();
    await expect(ayuda.getByText("Archivar el chat abierto")).toBeVisible();
  });

  test("E archiva el chat abierto y no hace nada si no hay uno abierto", async ({ app }) => {
    const pedidos: string[] = [];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/archive$/, async (route) => {
      pedidos.push(route.request().method());
      await route.fulfill({ status: 200, json: {} });
    });
    await abrir(app, "/bandeja?vista=todas");
    await app.keyboard.press("e");
    await app.waitForTimeout(300);
    expect(pedidos).toEqual([]);
    await filas(app).first().click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    await app.keyboard.press("e");
    await expect(app.getByText("Archivaste 1 chat")).toBeVisible();
    expect(pedidos).toEqual(["PUT"]);
  });
});

test.describe("Quien solo mira no archiva con el teclado", () => {
  test.use({ rol: "observador" });
  test("E no pide nada", async ({ app }) => {
    const pedidos: string[] = [];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/archive$/, async (route) => {
      pedidos.push(route.request().method());
      await route.fulfill({ status: 200, json: {} });
    });
    await abrir(app, "/bandeja?vista=todas");
    await filas(app).first().click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    await app.keyboard.press("e");
    await app.waitForTimeout(400);
    expect(pedidos).toEqual([]);
  });
});
