import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirAdministrador, abrirFiltros, filasDeSeccion, seccionDeFiltros } from "./ayudas-filtros";

/**
 * Etiquetas «del sistema»: cinco de fábrica (en español) con su propia sección en los filtros, que se marcan varias a la vez
 * como las normales, que se ponen y se quitan a mano desde el chat y que se renombran y recolorean (sin borrarse) desde
 * «Administrar etiquetas». La prueba que pone una etiqueta a un chat la quita al terminar.
 */
const DE_FABRICA = ["Quiere comprar", "Pide precio", "Tiene una duda", "Reclamo o queja", "Urgente"];
const SISTEMA = "Etiquetas del sistema";
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const marcadas = (page: Page) => filasDeSeccion(page, SISTEMA).and(page.locator('[aria-pressed="true"]'));

async function ponerOQuitarEnElChat(page: Page, chat: RegExp, etiqueta: string, poner: boolean) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, chat).click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await page.getByRole("button", { name: "Etiquetas", exact: true }).and(page.locator(":not([aria-expanded])")).click();
  const casilla = page.getByRole("dialog").getByRole("checkbox", { name: etiqueta });
  await expect(casilla).toHaveAttribute("aria-checked", poner ? "false" : "true");
  await casilla.click();
  await expect(casilla).toHaveAttribute("aria-checked", poner ? "true" : "false");
  await page.keyboard.press("Escape");
}

test.describe("Etiquetas del sistema", () => {
  test("hay una sección propia con las cinco de fábrica, y la sección «Etiquetas» no las trae", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    const sistema = seccionDeFiltros(app, SISTEMA);
    await expect(sistema).toBeVisible();
    await expect(sistema.getByText("Las pone la IA sola")).toBeVisible();
    for (const nombre of DE_FABRICA) await expect(sistema.getByRole("button", { name: new RegExp(nombre) })).toBeVisible();
    // Las del equipo siguen en su sección, sin las del sistema.
    const normales = seccionDeFiltros(app, "Etiquetas");
    await expect(normales.getByRole("button", { name: /Interesado/ })).toBeVisible();
    for (const nombre of DE_FABRICA) await expect(normales.getByRole("button", { name: new RegExp(nombre) })).toHaveCount(0);
  });

  test("se pueden marcar varias a la vez, salen los chats que tengan cualquiera, y se mezclan con las normales", async ({ app }) => {
    const chat = /María Fernanda López/;
    await ponerOQuitarEnElChat(app, chat, "Quiere comprar", true);
    try {
      await abrir(app, "/bandeja?vista=todas");
      await abrirFiltros(app);
      const sistema = seccionDeFiltros(app, SISTEMA);
      await sistema.getByRole("button", { name: /Quiere comprar/ }).click();
      await expect(app).toHaveURL(/etiqueta=[^&,]+(&|$)/);
      await expect(fila(app, chat)).toBeVisible();
      await expect(app.locator('a[href^="/bandeja/"]')).toHaveCount(1);

      // Con una segunda del sistema marcada, sigue «cualquiera de las dos»: la dirección guarda las dos.
      await sistema.getByRole("button", { name: /Pide precio/ }).click();
      await expect(app).toHaveURL(/etiqueta=[^&]+%2C[^&]+|etiqueta=[^&]+,[^&]+/);
      await expect(marcadas(app)).toHaveCount(2);
      await expect(fila(app, chat)).toBeVisible();

      // Una del sistema y una normal a la vez: salen los chats que tengan cualquiera de las dos.
      await sistema.getByRole("button", { name: /Pide precio/ }).click();
      await seccionDeFiltros(app, "Etiquetas").getByRole("button", { name: /Interesado/ }).click();
      await expect(marcadas(app)).toHaveCount(1);
      await expect(app).toHaveURL(/etiqueta=[^&]+(%2C|,)[^&]+/);
      await expect(fila(app, chat)).toBeVisible();
      expect(await app.locator('a[href^="/bandeja/"]').count()).toBeGreaterThan(1);
    } finally {
      await ponerOQuitarEnElChat(app, chat, "Quiere comprar", false);
    }
  });

  test("«Quitar» de la sección suelta solo las del sistema y deja las normales", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await seccionDeFiltros(app, SISTEMA).getByRole("button", { name: /Urgente/ }).click();
    await seccionDeFiltros(app, "Etiquetas").getByRole("button", { name: /Interesado/ }).click();
    await expect(marcadas(app)).toHaveCount(1);
    await seccionDeFiltros(app, SISTEMA).getByRole("button", { name: /Quitar/ }).click();
    await expect(marcadas(app)).toHaveCount(0);
    await expect(filasDeSeccion(app, "Etiquetas").and(app.locator('[aria-pressed="true"]'))).toHaveCount(1);
  });

  test("en «Administrar etiquetas» van aparte, sin botón de borrar, y se renombran y se restauran", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const dialogo = await abrirAdministrador(app);
    const lista = dialogo.getByRole("list", { name: "Del sistema" });
    await expect(lista.getByRole("listitem")).toHaveCount(5);
    for (const nombre of DE_FABRICA) {
      await expect(dialogo.getByRole("button", { name: `Borrar ${nombre}` })).toHaveCount(0);
      await expect(dialogo.getByRole("button", { name: `Editar ${nombre}` })).toBeVisible();
    }
    // Cambiar el nombre: se ve en la lista y se puede devolver a su nombre original.
    await dialogo.getByRole("button", { name: "Editar Urgente" }).click();
    await dialogo.getByLabel("Nombre de la etiqueta").fill("Muy urgente");
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    try {
      await expect(lista.getByText("Muy urgente", { exact: true })).toBeVisible();
      await dialogo.getByRole("button", { name: "Restaurar el nombre de Muy urgente" }).click();
      await expect(lista.getByText("Urgente", { exact: true })).toBeVisible();
      await expect(lista.getByText("Muy urgente", { exact: true })).toHaveCount(0);
    } finally {
      const sigueRenombrada = await dialogo.getByRole("button", { name: "Restaurar el nombre de Muy urgente" }).count();
      if (sigueRenombrada) await dialogo.getByRole("button", { name: "Restaurar el nombre de Muy urgente" }).click();
    }
  });

  test("no deja ponerle el nombre de otra etiqueta", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const dialogo = await abrirAdministrador(app);
    await dialogo.getByRole("button", { name: "Editar Pide precio" }).click();
    await dialogo.getByLabel("Nombre de la etiqueta").fill("Interesado");
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect(app.getByText("Ya existe una etiqueta con ese nombre")).toBeVisible();
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo.getByRole("list", { name: "Del sistema" }).getByText("Pide precio", { exact: true })).toBeVisible();
  });
});
