import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, elegirVista, esperarLista, filaDeFavoritos, marcarEtiqueta, seccionDeFiltros } from "./ayudas-filtros";

/**
 * Las etiquetas como filtro: la fila muestra TODAS las etiquetas del chat (no solo dos), la sección «Etiquetas» de los filtros
 * lista el catálogo con cuántos chats tiene cada una y filtra (se pueden marcar varias a la vez), «Favoritos» va suelto bajo
 * «Todas», y desde el chat se etiqueta con casillas. La prueba le pone una tercera etiqueta a un chat que ya tiene dos y la quita al terminar.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });

async function etiquetarDesdeElChat(page: Page, chat: RegExp, etiqueta: string, poner: boolean) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, chat).click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  // El botón «Etiquetas» del encabezado del chat (el título de la sección de filtros se llama igual, pero abre y cierra).
  await page.getByRole("button", { name: "Etiquetas", exact: true }).and(page.locator(":not([aria-expanded])")).click();
  const casilla = page.getByRole("dialog").getByRole("checkbox", { name: etiqueta });
  await expect(casilla).toHaveAttribute("aria-checked", poner ? "false" : "true");
  await casilla.click();
  await expect(casilla).toHaveAttribute("aria-checked", poner ? "true" : "false");
  await page.keyboard.press("Escape");
}

test.describe("Etiquetas como filtro", () => {
  test("la fila muestra todas las etiquetas del chat y la sección «Etiquetas» lista el catálogo completo y filtra", async ({ app }) => {
    const chat = /María Fernanda López/;
    await etiquetarDesdeElChat(app, chat, "Interesado", true);
    try {
      await abrir(app, "/bandeja?vista=todas");
      // Tenía «Listo para comprar» y «Anuncio Meta»; con «Interesado» son tres y las tres se ven en la fila.
      const suFila = fila(app, chat);
      for (const nombre of ["Listo para comprar", "Anuncio Meta", "Interesado"]) await expect(suFila.getByText(nombre, { exact: true })).toBeVisible();

      // Al abrir los filtros salen todas las etiquetas del catálogo.
      await abrirFiltros(app);
      const seccion = seccionDeFiltros(app, "Etiquetas");
      for (const nombre of ["Interesado", "Listo para comprar", "Pregunta precio", "Objeción: precio", "Anuncio Meta"]) {
        await expect(seccion.getByRole("button", { name: new RegExp(nombre) })).toBeVisible();
      }

      // Elegir una la filtra: queda en la dirección, la fila queda marcada y solo quedan chats con esa etiqueta.
      await marcarEtiqueta(app, /Anuncio Meta/);
      await expect(app).toHaveURL(/etiqueta=/);
      await esperarLista(app, "Anuncio Meta");
      await expect(fila(app, chat)).toBeVisible();
      await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);

      // «Todas» quita el filtro.
      await elegirVista(app, /^Todas/);
      await expect(app).not.toHaveURL(/etiqueta=/);
    } finally {
      await etiquetarDesdeElChat(app, chat, "Interesado", false);
    }
  });

  test("se pueden marcar varias etiquetas a la vez: salen los chats con cualquiera, y «Todas» y «Favoritos» las sueltan", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await marcarEtiqueta(app, /Interesado/);
    // El panel sigue a la vista para marcar otra sin volver a abrirlo.
    await marcarEtiqueta(app, /Listo para comprar/);
    await expect(seccionDeFiltros(app, "Etiquetas").getByRole("button", { name: /Interesado/ })).toHaveAttribute("aria-pressed", "true");
    await expect(seccionDeFiltros(app, "Etiquetas").getByRole("button", { name: /Listo para comprar/ })).toHaveAttribute("aria-pressed", "true");

    // Cualquiera de las dos: «Interesado» (Laura) y «Listo para comprar» (María) salen; «Pregunta precio» (Carlos) no.
    await esperarLista(app, "2 etiquetas");
    await expect(app).toHaveURL(/etiqueta=[^&]*%2C/);
    await expect(fila(app, /María Fernanda López/)).toBeVisible();
    await expect(fila(app, /Laura Gómez/)).toBeVisible();
    await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);

    // Se conserva al recargar.
    await app.reload();
    await esperarLista(app, "2 etiquetas");
    await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);

    // Desmarcar una deja la otra.
    await marcarEtiqueta(app, /Interesado/);
    await esperarLista(app, "Listo para comprar");
    await expect(fila(app, /Laura Gómez/)).toHaveCount(0);

    // «Favoritos» suelta las etiquetas y marcar una etiqueta suelta «Favoritos».
    await abrirFiltros(app);
    await filaDeFavoritos(app).click();
    await expect(app).not.toHaveURL(/etiqueta=/);
    await expect(app).toHaveURL(/favoritos=1/);
    await marcarEtiqueta(app, /Interesado/);
    await expect(app).not.toHaveURL(/favoritos=1/);
    await expect(app).toHaveURL(/etiqueta=/);

    // «Todas» lo suelta todo.
    await elegirVista(app, /^Todas/);
    await expect(app).not.toHaveURL(/etiqueta=|favoritos=1/);
    await expect(seccionDeFiltros(app, "Etiquetas").locator('button[aria-pressed="true"]')).toHaveCount(0);
  });
});
