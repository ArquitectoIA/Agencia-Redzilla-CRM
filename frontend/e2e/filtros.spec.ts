import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { elegirVista, esperarVista } from "./ayudas-filtros";

/**
 * Filtros de la Bandeja (puntos 2 y 3 del documento de mejoras; problemas E1 y E2 del plan):
 * los filtros no se pierden al abrir un chat ni al volver, no obligan a desplazarse de lado y las vistas
 * van en el orden pedido. Usa los datos de la demo: «Carlos Andrés Pérez» solo aparece en «Todas» y «Con Redzy».
 */
const esMovil = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
/** Una fila de la lista (enlace a `/bandeja/<id>`); el nombre también aparece en el encabezado del chat abierto. */
const fila = (page: Page, nombre: string | RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés Pérez/;

/** En móvil la lista se oculta al abrir un chat: se vuelve con el botón «Volver» de la app. */
async function volverALaLista(page: Page) {
  if (esMovil(page)) await page.getByRole("link", { name: "Volver" }).click();
}

test.describe("Filtros en la dirección", () => {
  // En pantallas grandes la Bandeja abre sola el chat de arriba: la dirección puede traer un id de chat entre medias.
  const conChatOpcional = (consulta: string) => new RegExp(`\\/bandeja(\\/[a-z0-9]+)?${consulta}$`);

  test("la vista elegida queda en la dirección y marcada", async ({ app }) => {
    await abrir(app, "/bandeja");
    await elegirVista(app, /^Vencidas/);
    await expect(app).toHaveURL(conChatOpcional("\\?vista=vencidas"));
    await esperarVista(app, "Vencidas");
    await esperarVista(app, "Todas", false);
  });

  test("al entrar la vista es «Todas», y abrir un chat no la cambia (Word, punto 3)", async ({ app }) => {
    await abrir(app, "/bandeja");
    await esperarVista(app, "Todas");
    await fila(app, carlos).click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+$/);
    await volverALaLista(app);
    await esperarVista(app, "Todas");
    await esperarVista(app, "Sin responder", false);
    // El chat abierto sigue en la lista: no desaparece al cambiar de vista.
    await expect(fila(app, carlos)).toBeVisible();
  });

  test("el botón atrás del navegador vuelve a la lista con sus filtros", async ({ app }) => {
    await abrir(app, "/bandeja");
    // En pantalla grande la Bandeja abre sola el chat de arriba un instante después de cargar: se espera, o el clic y esa apertura se pisan.
    if (!esMovil(app)) await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    const enlace = new URL((await fila(app, carlos).getAttribute("href"))!, "http://localhost").pathname;
    await fila(app, carlos).click();
    // Se espera el chat de Carlos en concreto: la dirección del primero ya cumple «es un chat» y «atrás» saldría antes de tiempo.
    await expect.poll(() => new URL(app.url()).pathname).toBe(enlace);
    await app.goBack();
    await expect(app).toHaveURL(conChatOpcional(""));
    await esperarVista(app, "Todas");
    await expect(fila(app, carlos)).toBeVisible();
  });

  test("recargar conserva la vista y la búsqueda", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=Laura");
    await expect(app.getByPlaceholder(/Nombre, @usuario/)).toHaveValue("Laura");
    await esperarVista(app, "Todas");
    await expect(fila(app, /Laura Gómez/)).toBeVisible();
    await expect(fila(app, carlos)).toHaveCount(0);
  });

  test("escribir en la búsqueda la deja en la dirección", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.getByPlaceholder(/Nombre, @usuario/).fill("Laura");
    await expect(app).toHaveURL(/q=Laura/);
    await expect(fila(app, carlos)).toHaveCount(0);
  });

  test("al cambiar de vista no se llena el historial: atrás sale de la Bandeja, no recorre los filtros", async ({ app }) => {
    await abrir(app, "/inicio");
    await app.goto("/bandeja");
    await elegirVista(app, /^Vencidas/);
    await elegirVista(app, /^No leídas/);
    await app.goBack();
    await expect(app).toHaveURL(/\/inicio$/);
  });
});

test.describe("Vistas vacías", () => {
  test("una búsqueda sin resultados dice qué se buscó y ofrece limpiar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=zzzz-sin-resultados");
    await expect(app.getByRole("heading", { name: /zzzz-sin-resultados/ })).toBeVisible();
    await app.getByRole("button", { name: "Limpiar filtros" }).click();
    await expect(app).toHaveURL(/\/bandeja(\?vista=todas)?$/);
    await expect(app.getByPlaceholder(/Nombre, @usuario/)).toHaveValue("");
    await expect(fila(app, carlos)).toBeVisible();
  });

  test("una vista vacía nombra la vista y ofrece «Ver todas»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=vencidas&q=zzzz-sin-resultados&canal=inventado");
    await app.getByRole("button", { name: "Ver todas" }).click();
    await expect(app).not.toHaveURL(/vista=vencidas/);
    await esperarVista(app, "Todas");
    await expect(fila(app, carlos)).toBeVisible();
  });
});
