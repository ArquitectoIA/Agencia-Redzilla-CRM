import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Búsqueda por mensaje (punto 4 del documento de mejoras, problema E3): encuentra frases de cualquier mensaje, no solo
 * del último, muestra el trozo encontrado y resalta lo buscado. Datos de la demo: «Necesito una cotización para 5 sedes»
 * es un mensaje viejo de «Laura Gómez»; su último mensaje es otro.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const buscador = (page: Page) => page.getByPlaceholder(/Nombre, @usuario/);

test.describe("Búsqueda en los mensajes", () => {
  test("encuentra una frase que no está en el último mensaje y muestra dónde", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await buscador(app).fill("cotización");
    await expect(app).toHaveURL(/q=cotizaci/);
    const laura = fila(app, /Laura Gómez/);
    await expect(laura).toBeVisible();
    await expect(laura).toContainText("Necesito una cotización para 5 sedes");
    await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);
  });

  test("resalta lo buscado en el texto y en el nombre", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=cotizaci%C3%B3n");
    await expect(fila(app, /Laura Gómez/).locator("mark")).toHaveText("cotización");
    await abrir(app, "/bandeja?vista=todas&q=laura");
    await expect(fila(app, /Laura Gómez/).locator("mark").first()).toHaveText("Laura");
  });

  test("no distingue mayúsculas de minúsculas", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=COTIZACI%C3%93N");
    await expect(fila(app, /Laura Gómez/)).toBeVisible();
  });

  test("un texto con un número no trae personas por el teléfono", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=5%20sedes");
    await expect(fila(app, /Laura Gómez/)).toBeVisible();
    await expect(fila(app, /María Fernanda López/)).toHaveCount(0);
    await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);
  });

  test("encuentra por el nombre de la cuenta del canal", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=Chat%20web");
    await expect(fila(app, /Visitante web/)).toBeVisible();
    await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);
  });

  test("abrir un resultado conserva la búsqueda y la vista", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=cotizaci%C3%B3n");
    await fila(app, /Laura Gómez/).click();
    // «Todas» es la vista por defecto y no se escribe en la dirección: queda solo la búsqueda.
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+\?q=cotizaci/);
  });

  test("sin resultados dice qué se buscó", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&q=zzzz-no-existe-nunca");
    await expect(app.getByRole("heading", { name: /zzzz-no-existe-nunca/ })).toBeVisible();
  });
});
