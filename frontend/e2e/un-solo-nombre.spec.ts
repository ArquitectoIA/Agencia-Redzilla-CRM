import type { Locator, Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * U7 · Un solo nombre para la IA: menú, pantalla del asistente y bandeja dicen «Redzy», y los rótulos nuevos caben.
 * `E2E_CAPTURAS=<carpeta>` deja además las capturas del PR.
 */
const esMovil = (page: Page) => page.viewportSize()!.width < 768;
const filas = (page: Page) => page.locator('a[href^="/bandeja/"]');
/** Las formas de llamarlo que ya no se usan. «IA» a secas sigue valiendo para la tecnología (proveedores, gasto). */
const NOMBRES_VIEJOS = /Agente|\bagente\b|IA atendiendo|\bel bot\b|Bot (des)?activado|Con la IA\b|\bla IA\b/;

async function sinDesbordes(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** El rótulo cabe: no se corta por dentro ni se sale de la pantalla. */
async function cabe(rotulo: Locator) {
  const medidas = await rotulo.evaluate((el) => {
    const caja = el.getBoundingClientRect();
    return { cortado: el.scrollWidth - el.clientWidth, izquierda: caja.left, derecha: caja.right, ancho: window.innerWidth };
  });
  expect(medidas.cortado).toBeLessThanOrEqual(1);
  expect(medidas.izquierda).toBeGreaterThanOrEqual(0);
  expect(medidas.derecha).toBeLessThanOrEqual(medidas.ancho + 1);
}

async function captura(page: Page, nombre: string) {
  const carpeta = process.env.E2E_CAPTURAS;
  if (carpeta) await page.screenshot({ path: `${carpeta}/${nombre}-${page.viewportSize()!.width}.png`, animations: "disabled" });
}

/** Deja al primer chat atendido por la IA: la demostración no garantiza que lo esté. */
async function primerChatAtendido(page: Page) {
  const atendido = { status: "BOT", aiEnabled: true, aiState: "ATTENDING" };
  await page.route((url) => url.pathname.endsWith("/api/conversations") && url.search.length > 0, async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    json.items = json.items.map((c: Record<string, unknown>, i: number) => (i === 0 ? { ...c, ...atendido } : c));
    await route.fulfill({ response: res, json });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), ...atendido } });
  });
}

test.describe("Un solo nombre: Redzy", () => {
  test.use({ rol: "propietario" });

  test("el menú lleva a «Redzy»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    if (esMovil(app)) {
      await abrir(app, "/contactos");
      await app.getByRole("button", { name: "Más secciones y perfil" }).click();
      const entrada = app.getByRole("menuitem", { name: "Redzy", exact: true });
      await expect(entrada).toBeVisible();
      await captura(app, "menu");
      await entrada.click();
    } else {
      await app.getByRole("link", { name: "Redzy", exact: true }).first().click();
    }
    await expect(app).toHaveURL(/\/agente-ia/);
    await expect(app.getByRole("link", { name: /Agente/ })).toHaveCount(0);
  });

  test("la pantalla del asistente se llama «Redzy» en todas sus pestañas", async ({ app }) => {
    await abrir(app, "/agente-ia");
    await expect(app.getByRole("heading", { name: "Redzy", level: 1 })).toBeVisible();
    const pestanas = app.getByRole("tablist", { name: "Secciones de Redzy" }).getByRole("tab");
    await expect(pestanas.first()).toBeVisible();
    await captura(app, "pantalla-redzy");
    for (let i = 0; i < (await pestanas.count()); i++) {
      await pestanas.nth(i).click();
      await expect(app.getByRole("tabpanel")).toBeVisible();
      // Solo los textos de la pantalla: lo que la cuenta escribió (instrucciones, lecciones) puede decir lo que quiera.
      for (const rotulo of await app.getByRole("tabpanel").locator("h2, h3, label > span, button").allInnerTexts()) expect(rotulo).not.toMatch(NOMBRES_VIEJOS);
      await sinDesbordes(app);
    }
  });

  test("la lista de chats y el chat abierto dicen «Redzy» y los rótulos caben", async ({ app }) => {
    await primerChatAtendido(app);
    await abrir(app, "/bandeja?vista=todas");
    const primera = filas(app).first();
    const etiqueta = primera.getByText("Redzy atendiendo");
    await expect(etiqueta).toBeVisible();
    await cabe(etiqueta);
    await expect(primera.locator('[aria-label^="Redzy activado"]')).toBeVisible();
    await expect(app.getByText("IA atendiendo")).toHaveCount(0);
    await sinDesbordes(app);
    await captura(app, "bandeja-lista");

    await primera.click();
    const interruptor = app.locator("header").getByRole("switch", { name: "Redzy en esta conversación" });
    await expect(interruptor).toBeVisible();
    await cabe(interruptor);
    // En el celular el interruptor muestra solo el icono; su tamaño no cambia con esta tarea.
    await expect(app.getByPlaceholder(/Escribe un mensaje/)).toBeVisible();
    await sinDesbordes(app);
    await captura(app, "bandeja-chat");
    // Puede quedar una petición interceptada a medias al cerrar: no es un fallo de la pantalla.
    await app.unrouteAll({ behavior: "ignoreErrors" });
  });
});
