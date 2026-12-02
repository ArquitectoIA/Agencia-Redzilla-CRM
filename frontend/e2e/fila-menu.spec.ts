import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Menú de la fila (P0-4): fijar y marcar como leída o no leída, de forma personal. Se abre con el botón ⋯ (ratón),
 * con clic derecho y con pulsación larga (táctil). Estas pruebas usan el clic derecho porque funciona en los cinco anchos.
 * Cada prueba deja todo como estaba: lo fijado y lo leído se guarda en el servidor para esta persona.
 */
const esMovil = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés Pérez/;
const laura = /Laura Gómez/;

async function abrirMenu(page: Page, nombre: RegExp) {
  await fila(page, nombre).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
}

test.describe("Menú de la fila", () => {
  test("fijar sube la conversación al principio y se puede soltar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Fijar conversación" }).click();
    try {
      const primera = app.locator('a[href^="/bandeja/"]').first();
      await expect(primera).toContainText("Laura Gómez");
      await expect(primera.getByRole("img", { name: "Fijada" })).toBeVisible();
    } finally {
      await abrirMenu(app, laura);
      await app.getByRole("menuitem", { name: "Quitar de fijadas" }).click();
    }
    await expect(fila(app, laura).getByRole("img", { name: "Fijada" })).toHaveCount(0);
  });

  test("lo fijado sigue ahí al recargar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Fijar conversación" }).click();
    try {
      await expect(fila(app, laura).getByRole("img", { name: "Fijada" })).toBeVisible();
      await app.reload();
      await expect(fila(app, laura).getByRole("img", { name: "Fijada" })).toBeVisible();
    } finally {
      await abrirMenu(app, laura);
      await app.getByRole("menuitem", { name: "Quitar de fijadas" }).click();
    }
  });

  test("marcar como no leída pone un punto, la vista «No leídas» la incluye y abrirla lo quita", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, carlos);
    await app.getByRole("menuitem", { name: "Marcar como no leída" }).click();
    await expect(fila(app, carlos).getByRole("img", { name: "Marcada como no leída" })).toBeVisible();

    await app.getByRole("group", { name: "Vistas de la bandeja" }).getByRole("button", { name: /^No leídas/ }).click();
    await expect(fila(app, carlos)).toBeVisible();

    await fila(app, carlos).click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    if (esMovil(app)) await app.getByRole("link", { name: "Volver" }).click();
    await expect(fila(app, carlos).getByRole("img", { name: "Marcada como no leída" })).toHaveCount(0);
  });

  test("una conversación sin leer ofrece «Marcar como leída»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, carlos);
    await app.getByRole("menuitem", { name: "Marcar como no leída" }).click();
    await abrirMenu(app, carlos);
    await expect(app.getByRole("menuitem", { name: "Marcar como no leída" })).toHaveCount(0);
    await app.getByRole("menuitem", { name: "Marcar como leída" }).click();
    await expect(fila(app, carlos).getByRole("img", { name: "Marcada como no leída" })).toHaveCount(0);
  });

  test("el botón ⋯ abre el mismo menú con el ratón", async ({ app }) => {
    test.skip(esMovil(app), "En pantallas táctiles el botón no estorba: se usa la pulsación larga");
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, carlos).hover();
    await app.getByRole("button", { name: /Más opciones de Carlos/ }).click();
    await expect(app.getByRole("menuitem", { name: "Fijar conversación" })).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(app.getByRole("menu")).toHaveCount(0);
  });

  test("pulsación larga abre el menú y no abre el chat", async ({ app }) => {
    test.skip(!esMovil(app), "La pulsación larga es para pantallas táctiles");
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, carlos).dispatchEvent("touchstart");
    await app.waitForTimeout(700);
    await expect(app.getByRole("menu")).toBeVisible();
    await expect(app).toHaveURL(/\/bandeja\?vista=todas$/);
  });

  test("abrir el menú no abre el chat", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, carlos);
    await expect(app).toHaveURL(/\/bandeja\?vista=todas$/);
  });
});
