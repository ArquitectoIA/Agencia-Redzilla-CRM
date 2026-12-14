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

/** Una sección de la columna (o del desplegable): «Asesores», «Etiquetas», «Canales y números». */
export const seccionDeFiltros = (page: Page, titulo: string) => page.getByRole("region", { name: titulo, exact: true });

/** Las filas que se marcan de una sección (no el título, que la abre y la cierra). */
export const filasDeSeccion = (page: Page, titulo: string) => seccionDeFiltros(page, titulo).locator("button[aria-pressed]");

/** Una opción de una sección (un asesor, una etiqueta, un canal), con el panel a la vista. */
export async function opcionDeFiltro(page: Page, titulo: string, nombre: string | RegExp) {
  await abrirFiltros(page);
  return filasDeSeccion(page, titulo).filter({ hasText: nombre });
}

/** La fila «Favoritos», en la sección «Otros» del final (con Archivadas y Bloqueados). */
export const filaDeFavoritos = (page: Page) => seccionDeFiltros(page, "Otros").getByRole("button", { name: /^Favoritos/ });

/** El título de una sección, que la abre y la cierra. */
export const tituloDeSeccion = (page: Page, titulo: string) => page.getByRole("heading", { name: new RegExp(`^${titulo}(?! del sistema)`) }).getByRole("button");

/** Marca o desmarca una etiqueta como filtro (el panel no se cierra: se pueden marcar varias seguidas). */
export async function marcarEtiqueta(page: Page, nombre: string | RegExp) {
  await (await opcionDeFiltro(page, "Etiquetas", nombre)).click();
}

/** Abre la ventana «Administrar etiquetas» con el botón «Etiquetas» de arriba de la lista. */
export async function abrirAdministrador(page: Page) {
  await page.getByRole("button", { name: "Administrar etiquetas", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Administrar etiquetas" });
  await expect(dialogo).toBeVisible();
  return dialogo;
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

/** Lo que filtran las listas (Favoritos, una etiqueta, «2 etiquetas»): en la columna lo dicen las filas marcadas y en el desplegable la fila «Filtrando por». */
export async function esperarLista(page: Page, texto: string) {
  if (enColumna(page)) {
    const cuantas = /^(\d+) etiquetas$/.exec(texto);
    if (texto === "Favoritos") await expect(filaDeFavoritos(page)).toHaveAttribute("aria-pressed", "true");
    else if (cuantas) await expect(seccionDeFiltros(page, "Etiquetas").locator('button[aria-pressed="true"]')).toHaveCount(Number(cuantas[1]));
    else await expect(seccionDeFiltros(page, "Etiquetas").getByRole("button", { name: new RegExp(texto) })).toHaveAttribute("aria-pressed", "true");
  } else {
    await expect(botonDeFiltros(page)).toContainText(texto);
  }
}

/** Sale de Archivadas o Bloqueados: con columna se elige la vista; sin ella está el botón de volver. */
export async function volverALaBandeja(page: Page) {
  if (enColumna(page)) await elegirVista(page, /^Todas/);
  else await page.getByRole("button", { name: /Volver a la bandeja/ }).click();
}

/** La lista que se está viendo es la aparte: con columna la marca su fila; sin ella, el botón de volver. */
export async function esperarListaAparte(page: Page, nombre: "Archivadas" | "Bloqueados") {
  if (enColumna(page)) await expect(columnaDeFiltros(page).getByRole("button", { name: new RegExp(`^${nombre}`) })).toHaveAttribute("aria-pressed", "true");
  else await expect(page.getByRole("button", { name: /Volver a la bandeja/ })).toBeVisible();
}
