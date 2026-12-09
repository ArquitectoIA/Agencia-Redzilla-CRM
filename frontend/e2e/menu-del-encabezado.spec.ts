import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Encabezado del chat, lado derecho: el botón ⋮ abre el MISMO menú que el ⋯ de la fila (sin «Archivar chat», porque el
 * botón «Archivar» ya está a la vista), y lo que decía la campana (silenciado, favorito) se ve junto al nombre.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const maria = /María Fernanda López/;
const mas = (page: Page) => page.getByRole("button", { name: "Más opciones del chat" });
const encabezado = (page: Page) => page.locator("header").filter({ has: page.locator('a[href^="/contactos/"]') });

async function itemsDelMenu(page: Page) {
  const nombres = await page.getByRole("menu").getByRole("menuitem").allInnerTexts();
  return nombres.map((n) => n.replace(/\s+/g, " ").trim());
}

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, maria).first().click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await expect(mas(page)).toBeVisible();
}

test.describe("Encabezado del chat: botón ⋮", () => {
  test("ya no hay campana: el ⋮ va al final, después de Archivar, y se mantienen Etiquetas, Asignar y Archivar", async ({ app }) => {
    await abrirChat(app);
    const cab = encabezado(app);
    await expect(cab.getByRole("button", { name: "Favorito y sonido" })).toHaveCount(0);
    await expect(cab.getByRole("button", { name: "Etiquetas" })).toBeVisible();
    await expect(cab.getByRole("button", { name: /^(Asignada a|Asignar)/ })).toBeVisible();
    const archivar = (await cab.getByRole("button", { name: /^(Archivar|Desarchivar)$/ }).boundingBox())!;
    const puntos = (await mas(app).boundingBox())!;
    expect(puntos.x).toBeGreaterThan(archivar.x + archivar.width - 1);
    // No hace más alto el encabezado.
    expect((await cab.boundingBox())!.height).toBeLessThanOrEqual(65);
  });

  test("el menú del ⋮ trae lo mismo que el de la fila, menos «Archivar chat»", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) < 768, "En el celular la fila se abre con pulsación larga, no con clic derecho");
    await abrirChat(app);
    await mas(app).click();
    const delEncabezado = await itemsDelMenu(app);
    await app.keyboard.press("Escape");
    await fila(app, maria).first().click({ button: "right" });
    const delaFila = await itemsDelMenu(app);
    await app.keyboard.press("Escape");
    expect(delaFila[0]).toMatch(/Archivar chat/);
    expect(delEncabezado).toEqual(delaFila.filter((n) => !/^(Archivar|Desarchivar) chat$/.test(n)));
    // Las opciones de tu imagen: silenciar, fijar, no leído, favoritos, etiquetas, recordatorio, bloquear, vaciar y eliminar.
    for (const esperado of [/Silenciar notificaciones|Activar sonido/, /Fijar chat|Quitar de fijadas/, /no leído|leído/, /favoritos/, /Etiquetas/, /Programar recordatorio/, /Bloquear contacto|Desbloquear contacto/, /Vaciar chat/, /Eliminar chat/]) {
      expect(delEncabezado.some((n) => esperado.test(n)), String(esperado)).toBe(true);
    }
  });

  test("«Etiquetas…» del ⋮ abre la ventana de etiquetas del chat", async ({ app }) => {
    await abrirChat(app);
    await mas(app).click();
    await app.getByRole("menuitem", { name: /^Etiquetas/ }).click();
    await expect(app.getByRole("dialog", { name: "Etiquetas" })).toBeVisible();
    await app.keyboard.press("Escape");
  });

  test("«Programar recordatorio…» y «Bloquear contacto» del ⋮ abren sus ventanas", async ({ app }) => {
    await abrirChat(app);
    await mas(app).click();
    await app.getByRole("menuitem", { name: /^Programar recordatorio/ }).click();
    await expect(app.getByRole("dialog", { name: /recordatorio/i })).toBeVisible();
    await app.keyboard.press("Escape");
    await mas(app).click();
    await app.getByRole("menuitem", { name: "Bloquear contacto" }).click();
    await expect(app.getByRole("dialog", { name: /¿Bloquear a/ })).toBeVisible();
    await app.getByRole("button", { name: "Cancelar" }).click();
    await expect(app.getByRole("dialog")).toHaveCount(0);
  });

  test("silenciar o poner en favoritos desde el ⋮ se ve junto al nombre y se quita desde el mismo menú", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) < 768, "En el celular «Silenciar» abre otra ventana: ya lo cubre silenciar-favoritos");
    // Muchos pasos y, al final, devuelve el chat a como estaba: necesita más de los 30 s de siempre.
    test.setTimeout(90_000);
    await abrirChat(app);
    const nombre = app.locator('header a[href^="/contactos/"]');
    try {
      await expect(app.getByRole("img", { name: "Chat en favoritos" })).toHaveCount(0);
      await mas(app).click();
      await app.getByRole("menuitem", { name: "Agregar a favoritos" }).click();
      const estrella = app.getByRole("img", { name: "Chat en favoritos" });
      await expect(estrella).toBeVisible();
      // El icono va pegado al nombre y no lo corta.
      const [cn, ce] = [(await nombre.boundingBox())!, (await estrella.boundingBox())!];
      expect(ce.x).toBeGreaterThanOrEqual(cn.x + cn.width - 2);
      expect(await nombre.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      await mas(app).click();
      await app.getByRole("menuitem", { name: "Silenciar notificaciones" }).click();
      // El submenú abre hacia la izquierda: se llega como una persona, moviendo el ratón, no de un salto.
      const siempre = (await app.getByRole("menuitem", { name: "Siempre" }).boundingBox())!;
      await app.mouse.move(siempre.x + siempre.width / 2, siempre.y + siempre.height / 2, { steps: 12 });
      await app.mouse.down();
      await app.mouse.up();
      await expect(app.getByRole("img", { name: "Chat silenciado" })).toBeVisible();
    } finally {
      await mas(app).click();
      const quitar = app.getByRole("menuitem", { name: "Quitar de favoritos" });
      if (await quitar.count()) await quitar.click();
      else await app.keyboard.press("Escape");
      await mas(app).click();
      const activar = app.getByRole("menuitem", { name: "Activar sonido" });
      if (await activar.count()) await activar.click();
      else await app.keyboard.press("Escape");
    }
    await expect(app.getByRole("img", { name: "Chat en favoritos" })).toHaveCount(0);
    await expect(app.getByRole("img", { name: "Chat silenciado" })).toHaveCount(0);
  });
});
