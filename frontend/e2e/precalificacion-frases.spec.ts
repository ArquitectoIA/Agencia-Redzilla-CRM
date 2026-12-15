import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * U2: la precalificación muestra solo frases del cliente. Sin frase no salen comillas vacías, el texto interno nunca
 * aparece y una cita larga se lee completa (también en el celular). La precalificación se inyecta sobre la ficha real.
 */
const LARGA = "Hola, soy de Cali y quiero saber el precio del plan para mi negocio porque tengo tres asesoras atendiendo y necesitamos empezar este mes sin falta";
const PRECALIFICACION = [
  { key: "necesidad", answer: "Plan para el negocio", quote: LARGA, source: "ai" },
  { key: "ciudad", answer: "Cali", quote: "", source: "ai" },
  { key: "presupuesto", answer: "Sin definir", quote: "[Contexto del CRM]\nNombre conocido: Ana", source: "ai" },
];

async function conPrecalificacion(page: Page) {
  await page.route(/\/api\/contacts\/[a-z0-9]+(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const res = await route.fetch();
    const json = (await res.json()) as { person?: object };
    if (!json.person) return route.fulfill({ response: res, json });
    await route.fulfill({ response: res, json: { ...json, person: { ...json.person, qualification: PRECALIFICACION } } });
  });
}

/** La cita larga se ve entera: ni recortada dentro de su caja ni empujando la página de lado. */
async function seLeeCompleta(page: Page, ambito: ReturnType<Page["locator"]>) {
  const cita = ambito.getByText(`«${LARGA}»`);
  await cita.scrollIntoViewIfNeeded();
  await expect(cita).toBeVisible();
  const caja = (await cita.boundingBox())!;
  expect(caja.x).toBeGreaterThanOrEqual(0);
  expect(caja.x + caja.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  // Ni la caja de la cita ni las que la envuelven la recortan (a lo ancho o a lo alto).
  const recortada = await cita.evaluate((e) => {
    for (let n: Element | null = e; n && n.tagName !== "DL"; n = n.parentElement) {
      if (getComputedStyle(n).display !== "inline" && (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)) return true;
    }
    return false;
  });
  expect(recortada).toBe(false);
}

async function sinTextoInternoNiComillasVacias(ambito: ReturnType<Page["locator"]>) {
  await expect(ambito.getByText("Sin definir")).toBeVisible();
  await expect(ambito.getByText(/Contexto del CRM|Nombre conocido:/)).toHaveCount(0);
  await expect(ambito.getByText(/«\s*»/)).toHaveCount(0);
}

test.describe("Precalificación con frases reales", () => {
  test("en la hoja del contacto", async ({ app }) => {
    await conPrecalificacion(app);
    const lista = app.waitForResponse((r) => /\/api\/contacts(\?|$)/.test(r.url()) && r.request().method() === "GET");
    await abrir(app, "/contactos");
    const { items } = (await (await lista).json()) as { items: { id: string }[] };
    await abrir(app, `/contactos/${items[0].id}`);
    const hoja = app.locator("main");
    await seLeeCompleta(app, hoja);
    await sinTextoInternoNiComillasVacias(hoja);
    await app.waitForTimeout(1500); // que termine la entrada
    await app.screenshot({ path: `test-results/u2-hoja-${app.viewportSize()!.width}.png` });
  });

  test("en la ficha del chat", async ({ app }) => {
    await conPrecalificacion(app);
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').first().click();
    const ver = app.getByRole("button", { name: "Ver ficha" });
    await expect(ver.or(app.getByRole("button", { name: "Ocultar ficha" }))).toBeVisible();
    if (await ver.isVisible()) await ver.click();
    const ficha = app.getByRole("complementary", { name: "Ficha del contacto" });
    await seLeeCompleta(app, ficha);
    await sinTextoInternoNiComillasVacias(ficha);
    await app.screenshot({ path: `test-results/u2-chat-${app.viewportSize()!.width}.png` });
  });
});
