import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** P1-3 (parte): emojis, botón de respuestas rápidas con crear/editar/borrar y borradores separados por modo. */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
}

test.describe("Compositor", () => {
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
    await app.getByRole("button", { name: "Respuestas rápidas" }).click();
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
    await app.getByRole("button", { name: "Respuestas rápidas" }).click();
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
    await app.getByRole("button", { name: "Respuestas rápidas" }).click();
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
    await app.getByRole("button", { name: "Nota interna" }).click();
    await expect(caja(app)).toHaveValue("");
    await caja(app).fill("borrador de nota");
    await app.getByRole("button", { name: "Responder", exact: true }).click();
    await expect(caja(app)).toHaveValue("borrador de respuesta");
    await app.getByRole("button", { name: "Nota interna" }).click();
    await expect(caja(app)).toHaveValue("borrador de nota");
    await caja(app).fill("");
    await app.getByRole("button", { name: "Responder", exact: true }).click();
    await caja(app).fill("");
  });

});

test.describe("Compositor como asesor", () => {
  test.use({ rol: "asesor" });
  test("ve las respuestas rápidas pero no el botón Nueva ni editar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(caja(app)).toBeVisible();
    await app.getByRole("button", { name: "Respuestas rápidas" }).click();
    await expect(app.getByRole("button", { name: /^\/\w/ }).first()).toBeVisible();
    await expect(app.getByRole("button", { name: "Nueva" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: /^Editar \// })).toHaveCount(0);
  });
});

test.describe("Pestañas del compositor", () => {
  test("«Responder» y «Nota interna» se ven como pestañas: la elegida se une al cuadro y la otra queda hundida", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés/ }).click();
    const responder = app.getByRole("button", { name: "Responder", exact: true });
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
