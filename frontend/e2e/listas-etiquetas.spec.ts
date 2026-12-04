import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Las etiquetas como listas, al estilo WhatsApp: la fila muestra TODAS las etiquetas del chat (no solo dos), un solo
 * botón «Etiquetas» abre el catálogo completo con cuántos chats tiene cada una y filtra (se pueden marcar varias a la vez), y desde el chat se etiqueta con casillas.
 * La prueba le pone una tercera etiqueta a un chat que ya tiene dos y la quita al terminar.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const botonListas = (page: Page) => page.getByRole("button", { name: /^(Filtrar por etiqueta|Etiquetas?: )/ });

async function etiquetarDesdeElChat(page: Page, chat: RegExp, etiqueta: string, poner: boolean) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, chat).click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await page.getByRole("button", { name: "Etiquetas", exact: true }).click();
  const casilla = page.getByRole("dialog").getByRole("checkbox", { name: etiqueta });
  await expect(casilla).toHaveAttribute("aria-checked", poner ? "false" : "true");
  await casilla.click();
  await expect(casilla).toHaveAttribute("aria-checked", poner ? "true" : "false");
  await page.keyboard.press("Escape");
}

test.describe("Etiquetas como listas", () => {
  test("la fila muestra todas las etiquetas del chat y el botón «Etiquetas» abre el catálogo completo y filtra", async ({ app }) => {
    const chat = /María Fernanda López/;
    await etiquetarDesdeElChat(app, chat, "Interesado", true);
    try {
      await abrir(app, "/bandeja?vista=todas");
      // Tenía «Listo para comprar» y «Anuncio Meta»; con «Interesado» son tres y las tres se ven en la fila.
      const suFila = fila(app, chat);
      for (const nombre of ["Listo para comprar", "Anuncio Meta", "Interesado"]) await expect(suFila.getByText(nombre, { exact: true })).toBeVisible();

      // Un solo botón; al abrirlo salen todas las etiquetas del catálogo.
      await botonListas(app).click();
      const menu = app.getByRole("menu");
      await expect(menu.getByRole("menuitem", { name: /Todas/ })).toBeVisible();
      for (const nombre of ["Interesado", "Listo para comprar", "Pregunta precio", "Objeción: precio", "Anuncio Meta"]) {
        await expect(menu.getByRole("menuitemcheckbox", { name: new RegExp(nombre) })).toBeVisible();
      }

      // Elegir una la filtra: queda en la dirección, el botón muestra su nombre y solo quedan chats con esa etiqueta.
      await menu.getByRole("menuitemcheckbox", { name: /Anuncio Meta/ }).click();
      await app.keyboard.press("Escape");
      await expect(app).toHaveURL(/etiqueta=/);
      await expect(botonListas(app)).toContainText("Anuncio Meta");
      await expect(fila(app, chat)).toBeVisible();
      await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);

      // «Todas» quita el filtro.
      await botonListas(app).click();
      await app.getByRole("menuitem", { name: /^Todas/ }).click();
      await expect(app).not.toHaveURL(/etiqueta=/);
    } finally {
      await etiquetarDesdeElChat(app, chat, "Interesado", false);
    }
  });

  test("se pueden marcar varias etiquetas a la vez: salen los chats con cualquiera, y «Todas» y «Favoritos» las sueltan", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const marcar = async (nombre: string) => app.getByRole("menu").getByRole("menuitemcheckbox", { name: new RegExp(nombre) }).click();
    await botonListas(app).click();
    await marcar("Interesado");
    // El menú sigue abierto para marcar otra sin volver a abrirlo.
    await expect(app.getByRole("menu")).toBeVisible();
    await marcar("Listo para comprar");
    await expect(app.getByRole("menuitemcheckbox", { name: /Interesado/ })).toHaveAttribute("aria-checked", "true");
    await expect(app.getByRole("menuitemcheckbox", { name: /Listo para comprar/ })).toHaveAttribute("aria-checked", "true");
    await app.keyboard.press("Escape");

    // Cualquiera de las dos: «Interesado» (Laura) y «Listo para comprar» (María) salen; «Pregunta precio» (Carlos) no.
    await expect(botonListas(app)).toContainText("2 etiquetas");
    await expect(app).toHaveURL(/etiqueta=[^&]*%2C/);
    await expect(fila(app, /María Fernanda López/)).toBeVisible();
    await expect(fila(app, /Laura Gómez/)).toBeVisible();
    await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);

    // Se conserva al recargar.
    await app.reload();
    await expect(botonListas(app)).toContainText("2 etiquetas");
    await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);

    // Desmarcar una deja la otra.
    await botonListas(app).click();
    await marcar("Interesado");
    await app.keyboard.press("Escape");
    await expect(botonListas(app)).toContainText("Listo para comprar");
    await expect(fila(app, /Laura Gómez/)).toHaveCount(0);

    // «Favoritos» suelta las etiquetas y marcar una etiqueta suelta «Favoritos».
    await botonListas(app).click();
    await app.getByRole("menuitem", { name: /Favoritos/ }).click();
    await expect(app).not.toHaveURL(/etiqueta=/);
    await expect(app).toHaveURL(/favoritos=1/);
    await botonListas(app).click();
    await marcar("Interesado");
    await app.keyboard.press("Escape");
    await expect(app).not.toHaveURL(/favoritos=1/);
    await expect(app).toHaveURL(/etiqueta=/);

    // «Todas» lo suelta todo.
    await botonListas(app).click();
    await app.getByRole("menuitem", { name: /^Todas/ }).click();
    await expect(app).not.toHaveURL(/etiqueta=|favoritos=1/);
    await expect(botonListas(app)).toContainText("Etiquetas");
  });
});
