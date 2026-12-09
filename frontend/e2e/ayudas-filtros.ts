import { expect, type Page } from "@playwright/test";

/** Desde 1280 px los filtros van en una columna fija a la izquierda; por debajo, en el desplegable «Filtrando por». */
export const enColumna = (page: Page) => (page.viewportSize()?.width ?? 1280) >= 1280;

/** El botón «Filtrando por …» que abre y cierra el desplegable de filtros (no existe cuando los filtros van en columna). */
export const botonDeFiltros = (page: Page) => page.getByRole("button", { name: /^Filtrando por/ });

/** Las vistas, en el desplegable abierto o en la columna fija. Solo existe a la vista cuando el desplegable está abierto o hay columna. */
export const panelDeFiltros = (page: Page) => page.getByRole("group", { name: "Vistas de la bandeja" });

/** La columna fija de filtros (solo en pantallas desde 1280 px). */
export const columnaDeFiltros = (page: Page) => page.getByRole("navigation", { name: "Filtros de la bandeja" });

/** Deja a la vista las vistas: abre el desplegable si hace falta; con columna ya están a la vista. */
export async function abrirFiltros(page: Page) {
  if (!enColumna(page)) {
    const boton = botonDeFiltros(page);
    if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click();
  }
  await panelDeFiltros(page).waitFor();
}

/** Elige una vista (en el desplegable se cierra solo; en la columna sigue a la vista). */
export async function elegirVista(page: Page, nombre: string | RegExp) {
  await abrirFiltros(page);
  await panelDeFiltros(page).getByRole("button", { name: nombre }).click();
}

/** Abre el desplegable de Favoritos y etiquetas (dentro del desplegable de filtros o de la columna). */
export async function abrirListas(page: Page) {
  await abrirFiltros(page);
  await page.getByRole("button", { name: /^(Filtrar por etiqueta|Etiquetas?: |Etiqueta: )/ }).click();
}

/** La vista activa es esta: en la columna la marca (aria-pressed), en el desplegable la dice la fila «Filtrando por». */
export async function esperarVista(page: Page, nombre: string, activa = true) {
  if (enColumna(page)) {
    await expect(panelDeFiltros(page).getByRole("button", { name: new RegExp(`^${nombre}`) })).toHaveAttribute("aria-pressed", String(activa));
  } else if (activa) {
    await expect(botonDeFiltros(page)).toContainText(nombre);
  } else {
    await expect(botonDeFiltros(page)).not.toContainText(nombre);
  }
}

/** Lo que filtran las listas (Favoritos, una etiqueta, «2 etiquetas»): lo dice el botón de etiquetas en la columna y la fila «Filtrando por» en el desplegable. */
export async function esperarLista(page: Page, texto: string) {
  if (enColumna(page)) {
    await expect(page.getByRole("button", { name: /^(Etiquetas?: |Etiqueta: )/ })).toContainText(texto);
  } else {
    await expect(botonDeFiltros(page)).toContainText(texto);
  }
}
