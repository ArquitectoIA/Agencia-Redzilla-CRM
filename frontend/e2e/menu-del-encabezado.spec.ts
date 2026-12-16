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
    test.skip((app.viewportSize()?.width ?? 1280) < 640, "En el celular Etiquetas y Archivar viven dentro del ⋮ (se prueba aparte)");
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

  test("en el celular, el ⋮ va por grupos: «Programar» arriba y resaltado, sin etiquetas (van en la franja del chat), plantilla y sugerir fuera (van en el «+» de la caja), y las notas en una sola opción que se despliega", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
    await abrirChat(app);
    const cab = encabezado(app);
    // «Etiquetas» es solo el icono, a la izquierda del interruptor de la IA.
    await expect(cab.getByRole("button", { name: "Etiquetas" })).toBeVisible();
    expect(((await cab.getByRole("button", { name: "Etiquetas" }).innerText()) ?? "").trim()).toBe("");
    await expect(cab.getByRole("button", { name: /^(Archivar|Desarchivar)$/ })).toBeHidden();
    // «Etiquetas» está en el encabezado, no en la franja.
    await expect(app.getByRole("button", { name: "Etiquetas", exact: true })).toBeVisible();
    await mas(app).click();
    const nombres = await itemsDelMenu(app);
    const pos = (re: RegExp) => nombres.findIndex((n) => re.test(n));
    expect(pos(/^Programar$/)).toBe(0);
    expect(pos(/no leído|leído/)).toBeGreaterThan(0);
    // Etiquetas no está en el menú del chat del celular.
    expect(pos(/Etiquetas/)).toBe(-1);
    expect(pos(/favoritos/)).toBeGreaterThan(pos(/no leído|leído/));
    expect(pos(/Archivar chat/)).toBeGreaterThan(pos(/favoritos/));
        // Plantilla y sugerir son de la caja de mensaje: viven en el «+», no en este menú.
    expect(pos(/plantilla/)).toBe(-1);
    expect(pos(/Sugerir respuesta con Redzy/)).toBe(-1);
    expect(pos(/^Notas/)).toBeGreaterThan(pos(/Archivar chat/));
    expect(pos(/Bloquear conta/)).toBeGreaterThan(pos(/^Notas/));
    // Las dos opciones de notas no están sueltas: aparecen al tocar «Notas», y el menú sigue abierto.
    expect(pos(/notas de asesores|notas del sistema/)).toBe(-1);
    await app.getByRole("menuitem", { name: /^Notas/ }).click();
    await expect(app.getByRole("menuitem", { name: "Ocultar notas de asesores" })).toBeVisible();
    await expect(app.getByRole("menuitem", { name: "Ocultar notas del sistema" })).toBeVisible();
    await app.getByRole("menuitem", { name: "Ocultar notas de asesores" }).click();
    await expect(app.getByRole("menuitem", { name: "Mostrar notas de asesores" })).toBeVisible();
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
    // Las opciones de tu imagen: silenciar, fijar, no leído, favoritos, etiquetas, bloquear, vaciar y eliminar.
    for (const esperado of [/Silenciar notificaciones|Activar sonido/, /Fijar chat|Quitar de fijadas/, /no leído|leído/, /favoritos/, /Etiquetas/, /Bloquear contacto|Desbloquear contacto/, /Vaciar chat/, /Eliminar chat/]) {
      expect(delEncabezado.some((n) => esperado.test(n)), String(esperado)).toBe(true);
    }
  });

  test("«Etiquetas…» del ⋮ abre la ventana de etiquetas del chat", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) < 640, "En el celular el ⋮ ya no trae «Etiquetas…»");
    await abrirChat(app);
    await mas(app).click();
    await app.getByRole("menuitem", { name: /^Etiquetas/ }).click();
    await expect(app.getByRole("dialog", { name: "Etiquetas" })).toBeVisible();
    await app.keyboard.press("Escape");
  });

  test("en el celular, «Etiquetas» de la franja abre la ventana de etiquetas y «Programar» del ⋮ abre su ventana", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
    await abrirChat(app);
    await app.getByRole("button", { name: "Etiquetas", exact: true }).click();
    await expect(app.getByRole("dialog", { name: "Etiquetas" })).toBeVisible();
    await app.keyboard.press("Escape");
    await mas(app).click();
    await app.getByRole("menuitem", { name: "Programar", exact: true }).click();
    await expect(app.getByRole("dialog", { name: /Programar/ })).toBeVisible();
  });

  test("«Bloquear contacto» del ⋮ abre su ventana y «Programar recordatorio» ya no está", async ({ app }) => {
    await abrirChat(app);
    await mas(app).click();
    await expect(app.getByRole("menuitem", { name: /recordatorio/i })).toHaveCount(0);
    await app.getByRole("menuitem", { name: "Bloquear contacto" }).click();
    await expect(app.getByRole("dialog", { name: /¿Bloquear a/ })).toBeVisible();
    await app.getByRole("button", { name: "Cancelar" }).click();
    await expect(app.getByRole("dialog")).toHaveCount(0);
  });

  test("silenciar (icono junto al nombre) o poner en favoritos (estrella del encabezado) desde el ⋮ y se quita desde el mismo menú", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) < 768, "En el celular «Silenciar» abre otra ventana: ya lo cubre silenciar-favoritos");
    // Muchos pasos y, al final, devuelve el chat a como estaba: necesita más de los 30 s de siempre.
    test.setTimeout(90_000);
    await abrirChat(app);
    const nombre = app.locator('header a[href^="/contactos/"]');
    try {
      await expect(app.getByRole("img", { name: "Chat favorito" })).toHaveCount(0);
      await mas(app).click();
      await app.getByRole("menuitem", { name: "Agregar a favoritos" }).click();
      // El encabezado se entera: sale la estrellita junto al nombre.
      await expect(app.getByRole("img", { name: "Chat favorito" })).toBeVisible();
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
    await expect(app.getByRole("img", { name: "Chat favorito" })).toHaveCount(0);
    await expect(app.getByRole("img", { name: "Chat silenciado" })).toHaveCount(0);
  });
});
