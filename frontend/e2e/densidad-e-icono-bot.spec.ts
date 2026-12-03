import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Dos ajustes de la fila de la lista: el icono del bot junto a la hora (activado o desactivado, bien visible)
 * y la densidad de la lista (compacta, normal o amplia), que se guarda en este navegador.
 */
const filas = (page: Page) => page.locator('a[href^="/bandeja/"]');
const altoDeLaPrimera = async (page: Page) => Math.round((await filas(page).first().boundingBox())!.height);

async function elegirDensidad(page: Page, nombre: "Compacta" | "Normal" | "Amplia") {
  await page.getByRole("button", { name: "Densidad de la lista" }).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${nombre}`) }).click();
}

test.describe("Icono del bot en la fila", () => {
  test("cada chat dice si el bot está activado o desactivado", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(filas(app).first()).toBeVisible();
    const total = await filas(app).count();
    expect(total).toBeGreaterThan(0);
    for (let i = 0; i < total; i++) {
      await expect(filas(app).nth(i).getByRole("img", { name: /^Bot (activado|desactivado)$/ })).toHaveCount(1);
    }
  });

  test("el icono se ve de un tamaño claro, con su recuadro, y no solo un trazo fino", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const caja = await filas(app).first().getByRole("img", { name: /^Bot (activado|desactivado)$/ }).boundingBox();
    expect(caja!.width).toBeGreaterThanOrEqual(22);
    expect(caja!.height).toBeGreaterThanOrEqual(22);
  });

  test("el icono se distingue también en modo oscuro", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.emulateMedia({ colorScheme: "dark" });
    await app.evaluate(() => document.documentElement.classList.add("dark"));
    const icono = filas(app).first().getByRole("img", { name: /^Bot (activado|desactivado)$/ });
    await expect(icono).toBeVisible();
    const fondo = await icono.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(fondo).not.toBe("rgba(0, 0, 0, 0)");
  });
});

test.describe("Densidad de la lista", () => {
  test("compacta ocupa menos que normal y amplia ocupa más", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await elegirDensidad(app, "Normal");
    const normal = await altoDeLaPrimera(app);
    await elegirDensidad(app, "Compacta");
    const compacta = await altoDeLaPrimera(app);
    await elegirDensidad(app, "Amplia");
    const amplia = await altoDeLaPrimera(app);
    expect(compacta).toBeLessThan(normal);
    expect(amplia).toBeGreaterThan(normal);
  });

  test("la densidad elegida sigue al recargar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await elegirDensidad(app, "Normal");
    const normal = await altoDeLaPrimera(app);
    await elegirDensidad(app, "Compacta");
    await app.reload();
    await expect(filas(app).first()).toBeVisible();
    expect(await altoDeLaPrimera(app)).toBeLessThan(normal);
  });

  test("el menú marca la densidad activa", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await elegirDensidad(app, "Amplia");
    await app.getByRole("button", { name: "Densidad de la lista" }).click();
    await expect(app.getByRole("menuitem", { name: /^Amplia/ }).locator("svg").last()).toBeVisible();
  });
});
