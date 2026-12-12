import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Notas de la ficha que se pueden quitar, y registro en el chat de quién hace cada acción (añadir o quitar una nota,
 * activar o desactivar el bot). Las pruebas dejan el chat y la ficha como estaban.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés/;

async function abrirChatConFicha(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, carlos).click();
  const ver = page.getByRole("button", { name: "Ver ficha" });
  await expect(ver.or(page.getByRole("button", { name: "Ocultar ficha" }))).toBeVisible();
  if (await ver.isVisible()) await ver.click();
  return page.getByRole("complementary", { name: "Ficha del contacto" });
}

/** La ficha abierta o cerrada se guarda en el servidor para esa persona: se deja cerrada, como estaba. */
async function cerrarFicha(page: Page) {
  // En el móvil la ficha tapa la pantalla y se cierra con su propia equis; en ancho, con el botón del encabezado.
  const cerrar = page.getByRole("button", { name: "Cerrar ficha" });
  const ocultar = page.getByRole("button", { name: "Ocultar ficha" });
  if (await cerrar.isVisible()) await cerrar.click();
  else if (await ocultar.isVisible()) await ocultar.click();
  await expect(page.getByRole("button", { name: "Ver ficha" })).toBeVisible();
}

test.describe("Notas y registro de acciones", () => {
  test("una nota añadida se puede quitar y el chat deja escrito quién lo hizo", async ({ app }) => {
    const ficha = await abrirChatConFicha(app);
    const texto = `Nota de prueba ${Date.now()}`;
    await ficha.getByPlaceholder("Nota fija sobre el cliente…").fill(texto);
    await ficha.getByRole("button", { name: "Guardar nota" }).click();
    await expect(ficha.getByText(texto)).toBeVisible();
    await ficha.getByRole("button", { name: new RegExp(`Quitar la nota: ${texto}`) }).click();
    await expect(ficha.getByText(texto)).toHaveCount(0);
    await expect(app.getByText(new RegExp(`añadió una nota en la ficha:\\s*«${texto}»`)).last()).toBeVisible();
    await expect(app.getByText(new RegExp(`quitó una nota de la ficha:\\s*«${texto}»`)).last()).toBeVisible();
  });

  test("activar y desactivar el bot deja escrito en el chat quién lo hizo", async ({ app }) => {
    const ficha = await abrirChatConFicha(app);
    // El interruptor de la IA vive en el encabezado del chat, no en la ficha.
    await cerrarFicha(app);
    const interruptor = app.getByRole("switch", { name: "Agente de IA en esta conversación" });
    const antes = await interruptor.getAttribute("aria-checked");
    await interruptor.click();
    await expect(app.getByText(/(activó|desactivó|devolvió el chat a la IA)/).last()).toBeVisible();
    if ((await interruptor.getAttribute("aria-checked")) !== antes) await interruptor.click();
    await expect(app.getByText(/ (activó el bot|desactivó el bot|devolvió el chat a la IA)/).last()).toBeVisible();
  });
});

test.describe("Notas: quien solo puede mirar", () => {
  test.use({ rol: "observador" });

  test("no ve el botón de quitar notas", async ({ app }) => {
    const ficha = await abrirChatConFicha(app);
    await expect(ficha.getByRole("button", { name: /^Quitar la nota/ })).toHaveCount(0);
    await cerrarFicha(app);
  });
});
