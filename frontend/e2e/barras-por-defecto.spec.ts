import { abrir, expect, test } from "./fixtures";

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

  test("en la Bandeja el menú entra siempre contraído, aunque el Modo Compacto esté apagado, y un botón lo abre mientras se está ahí", async ({ app }) => {
    await abrir(app, "/bandeja");
    await app.getByRole("switch", { name: "Modo Compacto" }).click();
    await expect(app.getByRole("switch", { name: "Modo Compacto" })).not.toBeChecked();
    // El interruptor no mueve el menú de la Bandeja.
    expect((await menuLateral(app).boundingBox())!.width).toBeLessThan(100);
    await app.getByRole("button", { name: "Expandir menú" }).click();
    await expect.poll(async () => (await menuLateral(app).boundingBox())!.width).toBeGreaterThan(200);
    // Al salir y volver a entrar a la Bandeja, vuelve contraído.
    await app.goto("/inicio");
    await expect(app.locator("main").first()).toBeVisible();
    await app.goto("/bandeja");
    await expect(app.locator("main").first()).toBeVisible();
    await expect.poll(async () => (await menuLateral(app).boundingBox())!.width).toBeLessThan(100);
  });

  test("fuera de la Bandeja sí cuenta el Modo Compacto", async ({ app }) => {
    await abrir(app, "/bandeja");
    await app.getByRole("switch", { name: "Modo Compacto" }).click();
    await app.goto("/inicio");
    await expect(app.locator("main").first()).toBeVisible();
    await expect.poll(async () => (await menuLateral(app).boundingBox())!.width).toBeGreaterThan(200);
    await app.getByRole("switch", { name: "Modo Compacto" }).click();
    await expect.poll(async () => (await menuLateral(app).boundingBox())!.width).toBeLessThan(100);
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
