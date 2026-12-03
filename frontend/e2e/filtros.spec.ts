import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Filtros de la Bandeja (puntos 2 y 3 del documento de mejoras; problemas E1 y E2 del plan):
 * los filtros no se pierden al abrir un chat ni al volver, no obligan a desplazarse de lado y las vistas
 * van en el orden pedido. Usa los datos de la demo: «Carlos Andrés Pérez» solo aparece en «Todas» y «Con la IA».
 */
const esMovil = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const chip = (page: Page, nombre: string | RegExp) => page.getByRole("group", { name: "Vistas de la bandeja" }).getByRole("button", { name: nombre });
/** Una fila de la lista (enlace a `/bandeja/<id>`); el nombre también aparece en el encabezado del chat abierto. */
const fila = (page: Page, nombre: string | RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés Pérez/;

/** En móvil la lista se oculta al abrir un chat: se vuelve con el botón «Volver» de la app. */
async function volverALaLista(page: Page) {
  if (esMovil(page)) await page.getByRole("link", { name: "Volver" }).click();
}

test.describe("Filtros en la dirección", () => {
  test("la vista elegida queda en la dirección y marcada", async ({ app }) => {
    await abrir(app, "/bandeja");
    await chip(app, /^Todas/).click();
    await expect(app).toHaveURL(/\/bandeja\?vista=todas$/);
    await expect(chip(app, /^Todas/)).toHaveAttribute("aria-pressed", "true");
    await expect(fila(app, carlos)).toBeVisible();
  });

  test("abrir un chat desde «Todas» no devuelve a «Sin responder» (Word, punto 3)", async ({ app }) => {
    await abrir(app, "/bandeja");
    await chip(app, /^Todas/).click();
    await fila(app, carlos).click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+\?vista=todas$/);
    await volverALaLista(app);
    await expect(chip(app, /^Todas/)).toHaveAttribute("aria-pressed", "true");
    await expect(chip(app, /^Sin responder/)).toHaveAttribute("aria-pressed", "false");
    // El chat abierto sigue en la lista: no desaparece al cambiar de vista.
    await expect(fila(app, carlos)).toBeVisible();
  });

  test("el botón atrás del navegador vuelve a la lista con sus filtros", async ({ app }) => {
    await abrir(app, "/bandeja");
    await chip(app, /^Todas/).click();
    await fila(app, carlos).click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    await app.goBack();
    await expect(app).toHaveURL(/\/bandeja\?vista=todas$/);
    await expect(chip(app, /^Todas/)).toHaveAttribute("aria-pressed", "true");
    await expect(fila(app, carlos)).toBeVisible();
  });

  test("recargar conserva la vista y la búsqueda", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=Laura");
    await expect(app.getByPlaceholder(/Buscar por nombre/)).toHaveValue("Laura");
    await expect(chip(app, /^Todas/)).toHaveAttribute("aria-pressed", "true");
    await expect(fila(app, /Laura Gómez/)).toBeVisible();
    await expect(fila(app, carlos)).toHaveCount(0);
  });

  test("escribir en la búsqueda la deja en la dirección", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.getByPlaceholder(/Buscar por nombre/).fill("Laura");
    await expect(app).toHaveURL(/q=Laura/);
    await expect(fila(app, carlos)).toHaveCount(0);
  });

  test("al cambiar de vista no se llena el historial: atrás sale de la Bandeja, no recorre los filtros", async ({ app }) => {
    await abrir(app, "/inicio");
    await app.goto("/bandeja");
    await chip(app, /^Todas/).click();
    await chip(app, /^No leídas/).click();
    await app.goBack();
    await expect(app).toHaveURL(/\/inicio$/);
  });
});

test.describe("Vistas de la bandeja", () => {
  test("no obligan a desplazarse de lado (Word, punto 2)", async ({ app }) => {
    await abrir(app, "/bandeja");
    const grupo = app.getByRole("group", { name: "Vistas de la bandeja" });
    await expect(grupo).toBeVisible();
    const exceso = await grupo.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(exceso).toBeLessThanOrEqual(0);
  });

  test("están en el orden pedido: Todas, No leídas, Sin responder, Asignadas a mí y, en «Más», el resto", async ({ app }) => {
    await abrir(app, "/bandeja");
    const visibles = await app.getByRole("group", { name: "Vistas de la bandeja" }).getByRole("button").allInnerTexts();
    expect(visibles.map((t) => t.replace(/\s*\d+\s*$/, "").trim())).toEqual(["Todas", "No leídas", "Sin responder", "Asignadas a mí", "Más"]);
    await chip(app, /^Más/).click();
    const resto = await app.getByRole("menuitem").allInnerTexts();
    expect(resto.map((t) => t.replace(/\s*\d+\s*$/, "").trim())).toEqual(["Sin asignar", "Requiere asesor", "Vencidas", "Con la IA", "Resueltas"]);
  });

  test("elegir una vista de «Más» la deja marcada y en la dirección", async ({ app }) => {
    await abrir(app, "/bandeja");
    await chip(app, /^Más/).click();
    await app.getByRole("menuitem", { name: /^Vencidas/ }).click();
    await expect(app).toHaveURL(/vista=vencidas/);
    // La vista elegida reemplaza a «Más» en la barra y queda marcada.
    await expect(chip(app, /^Vencidas/)).toHaveAttribute("aria-pressed", "true");
  });

  test("las vistas con pendientes muestran su cantidad", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(chip(app, /^Sin responder\s*\d+/)).toBeVisible();
  });
});

test.describe("Vistas vacías", () => {
  test("una búsqueda sin resultados dice qué se buscó y ofrece limpiar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=zzzz-sin-resultados");
    await expect(app.getByRole("heading", { name: /zzzz-sin-resultados/ })).toBeVisible();
    await app.getByRole("button", { name: "Limpiar filtros" }).click();
    await expect(app).toHaveURL(/\/bandeja(\?vista=todas)?$/);
    await expect(app.getByPlaceholder(/Buscar por nombre/)).toHaveValue("");
    await expect(fila(app, carlos)).toBeVisible();
  });

  test("una vista vacía nombra la vista y ofrece «Ver todas»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=resueltas&q=zzzz-sin-resultados&canal=inventado");
    await app.getByRole("button", { name: "Ver todas" }).click();
    await expect(app).toHaveURL(/vista=todas/);
    await expect(chip(app, /^Todas/)).toHaveAttribute("aria-pressed", "true");
    await expect(fila(app, carlos)).toBeVisible();
  });
});

test.describe("Vistas del asesor", () => {
  test.use({ rol: "asesor" });
  test("el asesor ve solo sus vistas y entra por «Asignadas a mí»", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(chip(app, /^Asignadas a mí/)).toHaveAttribute("aria-pressed", "true");
    await expect(chip(app, /^Todas/)).toHaveCount(0);
    await expect(chip(app, /^No leídas/)).toBeVisible();
  });
});
