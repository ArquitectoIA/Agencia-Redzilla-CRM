import type { Page } from "@playwright/test";

/** El botón «Filtrando por …» que abre y cierra el panel de filtros de la Bandeja. */
export const botonDeFiltros = (page: Page) => page.getByRole("button", { name: /^Filtrando por/ });

/** El panel con todas las vistas. Solo existe mientras está abierto. */
export const panelDeFiltros = (page: Page) => page.getByRole("group", { name: "Vistas de la bandeja" });

/** Abre el panel si está cerrado (así las pruebas no dependen de en qué estado quedó). */
export async function abrirFiltros(page: Page) {
  const boton = botonDeFiltros(page);
  if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click();
  await panelDeFiltros(page).waitFor();
}

/** Abre el panel y elige una vista; el panel se cierra solo. */
export async function elegirVista(page: Page, nombre: string | RegExp) {
  await abrirFiltros(page);
  await panelDeFiltros(page).getByRole("button", { name: nombre }).click();
}

/** Abre el panel y, dentro, el desplegable de Favoritos y etiquetas. */
export async function abrirListas(page: Page) {
  await abrirFiltros(page);
  await page.getByRole("button", { name: /^(Filtrar por etiqueta|Etiquetas?: )/ }).click();
}
