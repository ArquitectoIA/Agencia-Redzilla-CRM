import type { Page, Locator } from "@playwright/test";
import { abrir, abrirRapidas, expect, modoMensaje, modoNota, test } from "./fixtures";

/** P1-3 (parte): emojis, botón de respuestas rápidas con crear/editar/borrar y borradores separados por modo. */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
  // El borrador se guarda en el servidor: lo que dejó otra prueba (u otro ancho) se vacía, o el micrófono ya es «Enviar».
  await caja(page).fill("");
}

test.describe("Compositor", () => {
  test("en todas las pantallas el micrófono es un botón redondo y rojo, aparte y a la derecha del campo, centrado con él", async ({ app }) => {
    await abrirChat(app);
    const mic = app.getByRole("button", { name: "Grabar una nota de voz" });
    const m = (await mic.boundingBox())!;
    const campo = (await caja(app).boundingBox())!;
    expect(m.x).toBeGreaterThanOrEqual(campo.x + campo.width);
    expect(Math.round(m.width)).toBe(Math.round(m.height));
    // Rojo (el color de la marca): bastante más rojo que verde o azul, y con fondo propio.
    const [r, g, b] = (await mic.evaluate((el) => getComputedStyle(el).backgroundColor)).match(/[0-9.]+/g)!.map(Number);
    expect(r! > g! + 80 && r! > b! + 80).toBe(true);
    // Centrado con el campo de texto.
    expect(Math.abs(m.y + m.height / 2 - (campo.y + campo.height / 2))).toBeLessThanOrEqual(8);
  });

  test("en el celular el micrófono es un botón redondo aparte, a la derecha del campo (como WhatsApp), y se vuelve «Enviar» al escribir", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
    await abrirChat(app);
    const campo = (await caja(app).boundingBox())!;
    const mic = app.getByRole("button", { name: "Grabar una nota de voz" });
    const m = (await mic.boundingBox())!;
    // A la derecha del campo y no dentro de él; redondo y de tamaño cómodo para el dedo.
    expect(m.x).toBeGreaterThanOrEqual(campo.x + campo.width);
    expect(Math.round(m.width)).toBe(Math.round(m.height));
    expect(m.width).toBeGreaterThanOrEqual(40);
    await caja(app).fill("hola");
    const enviar = (await app.getByRole("button", { name: "Enviar", exact: true }).boundingBox())!;
    expect(enviar.x).toBeGreaterThanOrEqual(campo.x + campo.width);
    await caja(app).fill("");
  });

  test("en el celular la carita, el clip, el «+» y el micrófono quedan centrados a la misma altura, «Etiquetas» es un icono junto a la IA y la ventana va sobre la barra de mensaje", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
    await abrirChat(app);
    const centro = async (l: Locator) => {
      const b = (await l.boundingBox())!;
      return b.y + b.height / 2;
    };
    const mas = await centro(app.getByRole("button", { name: "Más para responder" }));
    const mic = await centro(app.getByRole("button", { name: "Grabar una nota de voz" }));
    const clip = await centro(app.getByRole("button", { name: "Adjuntar un archivo" }));
    const carita = await centro(app.getByRole("button", { name: /^Emojis/ }));
    const texto = await centro(caja(app));
    for (const otro of [mic, clip, carita, texto]) expect(Math.abs(otro - mas)).toBeLessThanOrEqual(1);
    // «Etiquetas» (solo el icono) queda en el encabezado, a la izquierda del interruptor de la IA y sin pegarse al borde derecho.
    const et = (await app.getByRole("button", { name: "Etiquetas", exact: true }).boundingBox())!;
    const ia = (await app.getByRole("switch", { name: "Agente de IA en esta conversación" }).boundingBox())!;
    expect(et.x + et.width).toBeLessThanOrEqual(ia.x);
    expect(et.y).toBeLessThan(80);
    // La ventana de 24 h va pegada arriba de la barra de mensaje, no bajo el encabezado.
    const ventana = (await app.getByText(/Ventana ·|Ventana cerrada|Aún no te ha escrito/).first().boundingBox())!;
    const campo = (await caja(app).boundingBox())!;
    expect(ventana.y).toBeGreaterThan(campo.y - 120);
    expect(ventana.y + ventana.height).toBeLessThanOrEqual(campo.y);
  });

  test("en el celular la barra queda limpia: el «+» trae plantilla, sugerir, respuestas rápidas y nota interna, y no hay rayo suelto", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
    await abrirChat(app);
    const campo = (await caja(app).boundingBox())!;
    await expect(app.getByRole("button", { name: "Respuestas rápidas" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Nota interna" })).toHaveCount(0);
    await app.getByRole("button", { name: "Adjuntar un archivo" }).click();
    await expect(app.getByRole("menuitem", { name: /Respuestas rápidas/ })).toHaveCount(0);
    await app.keyboard.press("Escape");
    // El «+» queda a la izquierda del campo.
    const mas = (await app.getByRole("button", { name: "Más para responder" }).boundingBox())!;
    expect(mas.x + mas.width).toBeLessThanOrEqual(campo.x);
    await app.getByRole("button", { name: "Más para responder" }).click();
    for (const n of [/Sugerir respuesta con IA/, /Respuestas rápidas/, /Nota interna/]) await expect(app.getByRole("menuitem", { name: n })).toBeVisible();
    // Respuestas rápidas se abre desde ahí.
    await app.getByRole("menuitem", { name: /Respuestas rápidas/ }).click();
    await expect(app.getByRole("button", { name: /^\/\w/ }).first()).toBeVisible();
    await app.keyboard.press("Escape");
    // Nota interna: se activa desde el «+» y el botón encendido sirve para volver.
    await modoNota(app);
    await expect(app.getByRole("button", { name: "Nota interna" })).toHaveAttribute("aria-pressed", "true");
    await app.getByRole("button", { name: "Nota interna" }).click();
    await expect(app.getByRole("button", { name: "Más para responder" })).toBeVisible();
  });

  test("elige un emoji buscando una palabra y lo pone donde está el cursor", async ({ app }) => {
    await abrirChat(app);
    await caja(app).fill("Hola  Carlos");
    await caja(app).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
    await app.getByRole("button", { name: "Emojis" }).click();
    await app.getByRole("textbox", { name: "Buscar emoji" }).fill("gracias");
    await app.getByRole("option", { name: "🙏" }).click();
    await expect(caja(app)).toHaveValue("Hola 🙏 Carlos");
    await caja(app).fill("");
  });

  test("las categorías se llaman por su nombre y cambian los emojis que se ven", async ({ app }) => {
    await abrirChat(app);
    // El chat guarda su borrador en el servidor: si otra prueba dejó texto, se vacía para no depender de él.
    await caja(app).fill("");
    await app.getByRole("button", { name: "Emojis" }).click();
    for (const nombre of ["Caras", "Gestos", "Fiesta", "Trabajo", "Comida"]) await expect(app.getByRole("tab", { name: nombre })).toBeVisible();
    await expect(app.getByRole("option", { name: "👍" })).toHaveCount(0);
    await app.getByRole("tab", { name: "Gestos" }).click();
    await expect(app.getByRole("option", { name: "👍" })).toBeVisible();
    await expect(app.getByText("Gestos", { exact: true }).nth(1)).toBeVisible();
    await app.getByRole("option", { name: "👍" }).click();
    await expect(caja(app)).toHaveValue("👍");
    await caja(app).fill("");
  });

  test("sin resultados lo dice, y por categoría se ven emojis", async ({ app }) => {
    await abrirChat(app);
    await app.getByRole("button", { name: "Emojis" }).click();
    await expect(app.getByRole("option", { name: /\p{Extended_Pictographic}/u }).first()).toBeVisible();
    await app.getByRole("textbox", { name: "Buscar emoji" }).fill("zzzzqq");
    await expect(app.getByText("No hay emojis para esa búsqueda")).toBeVisible();
  });

  test("las respuestas rápidas se insertan desde su botón", async ({ app }) => {
    await abrirChat(app);
    await abrirRapidas(app);
    const primera = app.getByRole("button", { name: /^\/\w/ }).first();
    await expect(primera).toBeVisible();
    await primera.click();
    await expect(caja(app)).not.toHaveValue("");
    await caja(app).fill("");
  });

  test("quien gestiona crea, edita y borra una respuesta rápida", async ({ app }) => {
    test.setTimeout(90_000);
    const atajo = `prueba-${Date.now().toString(36)}`;
    await abrirChat(app);
    await abrirRapidas(app);
    await app.getByRole("button", { name: "Nueva" }).click();
    await app.getByLabel(/^Atajo/).fill(atajo);
    await app.getByLabel(/^Texto/).fill("Texto de prueba para {{nombre}}");
    await app.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(app.getByText(`/${atajo}`)).toBeVisible();

    await app.getByRole("button", { name: `Editar /${atajo}` }).click();
    await app.getByLabel(/^Texto/).fill("Texto editado");
    await app.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(app.getByText("Texto editado")).toBeVisible();

    await app.getByRole("button", { name: `Borrar /${atajo}` }).click();
    await expect(app.getByText(`/${atajo}`)).toHaveCount(0);
  });

  test("un atajo repetido se avisa y no se crea", async ({ app }) => {
    await abrirChat(app);
    await abrirRapidas(app);
    const existente = (await app.getByRole("button", { name: /^\/\w/ }).first().innerText()).match(/\/([\w-]+)/)![1]!;
    await app.getByRole("button", { name: "Nueva" }).click();
    await app.getByLabel(/^Atajo/).fill(existente);
    await app.getByLabel(/^Texto/).fill("otro texto");
    await app.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(app.getByText("Ya existe una respuesta rápida con ese atajo")).toBeVisible();
  });

  test("el borrador de la respuesta y el de la nota no se mezclan y se conservan al cambiar de modo", async ({ app }) => {
    await abrirChat(app);
    await caja(app).fill("borrador de respuesta");
    await modoNota(app);
    await expect(caja(app)).toHaveValue("");
    await caja(app).fill("borrador de nota");
    await modoMensaje(app);
    await expect(caja(app)).toHaveValue("borrador de respuesta");
    await modoNota(app);
    await expect(caja(app)).toHaveValue("borrador de nota");
    await caja(app).fill("");
    await modoMensaje(app);
    await caja(app).fill("");
  });

});

test.describe("Compositor como asesor", () => {
  test.use({ rol: "asesor" });
  test("ve las respuestas rápidas pero no el botón Nueva ni editar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(caja(app)).toBeVisible();
    await abrirRapidas(app);
    await expect(app.getByRole("button", { name: /^\/\w/ }).first()).toBeVisible();
    await expect(app.getByRole("button", { name: "Nueva" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: /^Editar \// })).toHaveCount(0);
  });
});

test.describe("Nota interna en el celular", () => {
  test("una franja lo dice y «Volver al mensaje» regresa; al guardar la nota la caja vuelve sola a «Mensaje»", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
    await abrirChat(app);
    await modoNota(app);
    await expect(app.getByText("Nota interna · solo la ve el equipo")).toBeVisible();
    // «Volver al mensaje» regresa de un toque.
    await app.getByRole("button", { name: "Volver al mensaje" }).click();
    await expect(app.getByText("Nota interna · solo la ve el equipo")).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Más para responder" })).toBeVisible();
    // Escribir y guardar una nota deja la caja otra vez en «Mensaje».
    await modoNota(app);
    const nota = `Nota de prueba ${Date.now()}`;
    await caja(app).fill(nota);
    await app.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(app.getByText(nota)).toBeVisible();
    await expect(app.getByText("Nota interna · solo la ve el equipo")).toHaveCount(0);
    await expect(caja(app)).toHaveAttribute("placeholder", /Escribe un mensaje/);
    await expect(app.getByRole("button", { name: "Más para responder" })).toBeVisible();
  });
});

test.describe("Pestañas del compositor", () => {
  test("«Mensaje» y «Nota interna» se ven como pestañas: la elegida se une al cuadro y la otra queda hundida", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) < 640, "En el celular no hay pestañas: la nota es un botón junto al cuadro");
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés/ }).click();
    const responder = app.getByRole("button", { name: "Mensaje", exact: true });
    const nota = app.getByRole("button", { name: "Nota interna" });
    await expect(responder).toHaveAttribute("aria-pressed", "true");
    await expect(nota).toHaveAttribute("aria-pressed", "false");
    const estilo = (l: typeof responder) => l.evaluate((el) => { const s = getComputedStyle(el); return { fondo: s.backgroundColor, arriba: parseFloat(s.borderTopWidth), radio: parseFloat(s.borderTopLeftRadius), peso: Number(s.fontWeight) }; });
    const [a, b] = [await estilo(responder), await estilo(nota)];
    expect(a.radio).toBeGreaterThanOrEqual(8);
    expect(a.arriba).toBeGreaterThanOrEqual(2);
    expect(a.peso).toBeGreaterThan(b.peso);
    expect(a.fondo).not.toBe(b.fondo);
    await nota.click();
    await expect(nota).toHaveAttribute("aria-pressed", "true");
    await expect(responder).toHaveAttribute("aria-pressed", "false");
    await responder.click();
    await expect(responder).toHaveAttribute("aria-pressed", "true");
  });
});
