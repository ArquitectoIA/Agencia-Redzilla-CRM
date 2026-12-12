import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, tituloDeSeccion } from "./ayudas-filtros";

/**
 * Bandeja, de fábrica: el menú lateral principal entra contraído (Modo Compacto), la ficha del contacto entra cerrada y de
 * los filtros solo Atención y Etiquetas entran abiertos. El Modo Compacto solo toca el menú lateral. Lo que la persona abra
 * o cierre se recuerda.
 */
const escritorio = (ancho: number | undefined) => (ancho ?? 1280) >= 1280;
const menuLateral = (page: import("@playwright/test").Page) => page.locator("aside").first();
const botonFicha = (page: import("@playwright/test").Page) => page.getByRole("button", { name: /^(Ver|Ocultar) ficha$/ });

test.describe("Bandeja: barras de fábrica", () => {
  test.skip(({ viewport }) => !escritorio(viewport?.width), "Solo en pantallas de escritorio");

  test("el Modo Compacto entra encendido y el menú lateral contraído", async ({ app }) => {
    await abrir(app, "/bandeja");
    const interruptor = app.getByRole("switch", { name: "Modo Compacto" });
    await expect(interruptor).toBeChecked();
    expect((await menuLateral(app).boundingBox())!.width).toBeLessThan(100);
  });

  test("apagar el Modo Compacto abre el menú lateral y no toca la ficha ni los filtros", async ({ app }) => {
    await app.addInitScript(() => window.localStorage.setItem("e2e.filtros-de-fabrica", "1"));
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    const abiertas = async () => [await tituloDeSeccion(app, "Atención").getAttribute("aria-expanded"), await tituloDeSeccion(app, "Asesores").getAttribute("aria-expanded")];
    const antes = await abiertas();
    await app.getByRole("switch", { name: "Modo Compacto" }).click();
    await expect.poll(async () => (await menuLateral(app).boundingBox())!.width).toBeGreaterThan(200);
    expect(await abiertas()).toEqual(antes);
    await app.getByRole("switch", { name: "Modo Compacto" }).click();
    await expect.poll(async () => (await menuLateral(app).boundingBox())!.width).toBeLessThan(100);
    expect(await abiertas()).toEqual(antes);
  });

  test("la ficha entra cerrada y, si se abre, se queda abierta al recargar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(botonFicha(app)).toHaveAccessibleName("Ver ficha");
    await botonFicha(app).click();
    await expect(botonFicha(app)).toHaveAccessibleName("Ocultar ficha");
    await app.reload();
    await expect(botonFicha(app)).toHaveAccessibleName("Ocultar ficha");
    await botonFicha(app).click();
    await app.reload();
    await expect(botonFicha(app)).toHaveAccessibleName("Ver ficha");
  });
});
