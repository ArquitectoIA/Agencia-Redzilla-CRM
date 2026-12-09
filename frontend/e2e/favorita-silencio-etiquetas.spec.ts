import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Detalles de la fila y de sus ventanas: la estrella de favorita va en la esquina de la foto; el cuadro de «Personalizado»
 * al silenciar y las casillas de las etiquetas se ven bien; y «Marcar como no leído» va en masculino.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const maria = /María Fernanda López/;

test.describe("Favorita en la foto", () => {
  test("la estrella amarilla está en la esquina superior izquierda de la foto, no junto al nombre", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, maria).first().click({ button: "right" });
    await app.getByRole("menuitem", { name: "Agregar a favoritos" }).click();
    try {
      const f = fila(app, maria).first();
      const estrella = f.getByRole("img", { name: "Favorita" });
      await expect(estrella).toBeVisible();
      const foto = (await f.locator("span.relative").first().boundingBox())!;
      const caja = (await estrella.boundingBox())!;
      // Esquina superior izquierda de la foto (se sale un poco hacia afuera).
      expect(caja.x).toBeLessThan(foto.x + foto.width / 2);
      expect(caja.y).toBeLessThan(foto.y + foto.height / 2);
      const nombre = (await f.getByText("María Fernanda López").boundingBox())!;
      expect(caja.x + caja.width).toBeLessThanOrEqual(nombre.x + 1);
    } finally {
      await fila(app, maria).first().click({ button: "right" });
      const quitar = app.getByRole("menuitem", { name: "Quitar de favoritos" });
      if (await quitar.count()) await quitar.click();
      else await app.keyboard.press("Escape");
    }
  });
});

test.describe("Silenciar «Personalizado»", () => {
  test("el cuadro de horas se ve con borde y color, sin el «de 1 a 8760»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, maria).first().click({ button: "right" });
    await app.getByRole("menuitem", { name: "Silenciar notificaciones" }).click();
    const ancho = app.viewportSize()!.width;
    if (ancho < 768) await app.getByRole("dialog").getByRole("button", { name: "Personalizado…" }).click();
    else await app.getByRole("menuitem", { name: "Personalizado…" }).click();
    const v = app.getByRole("dialog", { name: "Silenciar notificaciones" });
    await expect(v).toBeVisible();
    await expect(v).not.toContainText("8760");
    const campo = v.getByLabel("Cantidad de horas");
    const estilo = await campo.evaluate((el) => {
      const s = getComputedStyle(el);
      return { borde: parseFloat(s.borderTopWidth), fondo: s.backgroundColor };
    });
    expect(estilo.borde).toBeGreaterThanOrEqual(2);
    expect(estilo.fondo).not.toBe("rgba(0, 0, 0, 0)");
    await v.getByRole("button", { name: "Cancelar" }).click();
  });
});

test.describe("Etiquetas: casillas visibles", () => {
  test("las casillas tienen borde oscuro; crear etiquetas con su color está en «Administrar etiquetas»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, maria).first().click({ button: "right" });
    await app.getByRole("menuitem", { name: "Etiquetas…" }).click();
    const v = app.getByRole("dialog", { name: "Etiquetas" });
    await expect(v).toBeVisible();
    const sinMarcar = v.getByRole("checkbox", { checked: false }).first().locator("span").last();
    if (await sinMarcar.count()) {
      const borde = await sinMarcar.evaluate((el) => getComputedStyle(el).borderTopWidth);
      expect(parseFloat(borde)).toBeGreaterThanOrEqual(2);
    }
    // Crear etiquetas ya no está aquí: es en «Administrar etiquetas».
    await expect(v.getByRole("button", { name: "Color personalizado" })).toHaveCount(0);
    await expect(v.getByRole("button", { name: "Crear etiqueta" })).toHaveCount(0);
    // «Nueva etiqueta» y «Administrar etiquetas» también se abren desde aquí.
    await expect(v.getByRole("button", { name: "Administrar etiquetas" })).toBeVisible();
    await v.getByRole("button", { name: "Nueva etiqueta" }).click();
    await expect(app.getByRole("dialog", { name: "Nueva etiqueta" }).getByRole("button", { name: "Color personalizado" })).toContainText("Personalizado");
  });
});

test.describe("Menú de la fila: masculino", () => {
  test("dice «Marcar como no leído» y no «no leída»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, maria).first().click({ button: "right" });
    await expect(app.getByRole("menuitem", { name: /Marcar como (no )?leído/ })).toBeVisible();
    await expect(app.getByRole("menuitem", { name: /Marcar como (no )?leída/ })).toHaveCount(0);
  });
});
