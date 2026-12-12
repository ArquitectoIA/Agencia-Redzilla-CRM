import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { elegirVista } from "./ayudas-filtros";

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
    await app.getByRole("menuitem", { name: "Fijar chat" }).click();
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

  test("el menú sigue el orden pedido y la fijada se ve en rojo con fondo propio, que cede al elegirla", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, laura);
    const nombres = (await app.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
    // En el celular (menos de 640 px) el orden es otro: silenciar, fijar, no leído, etiquetas, favoritos y archivar.
    const celular = (app.viewportSize()?.width ?? 1280) < 640;
    const orden = celular
      ? ["Silenciar notificaciones", "Fijar chat", "Marcar como", "Etiquetas", "favoritos", "Archivar chat", "Programar recordatorio", "Bloquear contacto", "Vaciar chat", "Eliminar chat"]
      : ["Archivar chat", "Silenciar notificaciones", "Fijar chat", "Marcar como", "favoritos", "Etiquetas", "Programar recordatorio", "Bloquear contacto", "Vaciar chat", "Eliminar chat"];
    const posiciones = orden.map((o) => nombres.findIndex((n) => n.includes(o)));
    expect(posiciones.every((p) => p >= 0)).toBe(true);
    expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
    await app.getByRole("menuitem", { name: "Fijar chat" }).click();
    try {
      const f = fila(app, laura);
      const icono = f.getByRole("img", { name: "Fijada" });
      await expect(icono).toBeVisible();
      // El icono es rojo y de buen tamaño.
      const [r, g, b] = (await icono.evaluate((el) => getComputedStyle(el).color)).match(/[0-9.]+/g)!.map(Number);
      expect(r! > 150 && g! < 110 && b! < 110).toBe(true);
      // La fila cambia de color con una transición corta: se espera a que termine para medirlo.
      await app.mouse.move(2, 2);
      await app.waitForTimeout(500);
      const fondoFijada = await f.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(fondoFijada).not.toBe("rgba(0, 0, 0, 0)");
      const otra = fila(app, carlos);
      expect(await otra.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(fondoFijada);
      // Al abrirla se pone del color de «elegida» (verde) y al abrir otra vuelve a su color de fijada (en el celular el chat tapa la lista).
      if (esMovil(app)) return;
      await f.click();
      await expect(f).toHaveAttribute("aria-current", "true");
      expect(await f.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(fondoFijada);
      await otra.click();
      await expect(otra).toHaveAttribute("aria-current", "true");
      await app.mouse.move(2, 2);
      await expect.poll(() => f.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(fondoFijada);
    } finally {
      await abrirMenu(app, laura);
      await app.getByRole("menuitem", { name: "Quitar de fijadas" }).click();
    }
  });

  test("lo fijado sigue ahí al recargar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Fijar chat" }).click();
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
    await app.getByRole("menuitem", { name: "Marcar como no leído" }).click();
    await expect(fila(app, carlos).getByRole("img", { name: "Marcada como no leída" })).toBeVisible();

    await elegirVista(app, /^No leídas/);
    await expect(fila(app, carlos)).toBeVisible();

    await fila(app, carlos).click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    if (esMovil(app)) await app.getByRole("link", { name: "Volver" }).click();
    await expect(fila(app, carlos).getByRole("img", { name: "Marcada como no leída" })).toHaveCount(0);
  });

  test("una conversación sin leer ofrece «Marcar como leída»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, carlos);
    await app.getByRole("menuitem", { name: "Marcar como no leído" }).click();
    await abrirMenu(app, carlos);
    await expect(app.getByRole("menuitem", { name: "Marcar como no leído" })).toHaveCount(0);
    await app.getByRole("menuitem", { name: "Marcar como leído" }).click();
    await expect(fila(app, carlos).getByRole("img", { name: "Marcada como no leída" })).toHaveCount(0);
  });

  test("el botón ⋯ abre el mismo menú con el ratón", async ({ app }) => {
    test.skip(esMovil(app), "En pantallas táctiles el botón no estorba: se usa la pulsación larga");
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, carlos).hover();
    await app.getByRole("button", { name: /Más opciones de Carlos/ }).click();
    await expect(app.getByRole("menuitem", { name: "Fijar chat" })).toBeVisible();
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
