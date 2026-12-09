import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * «Etapa del pipeline» en la ficha: un bloque por cada embudo en el que está la persona, con sus etapas en vertical.
 * Una persona puede estar en varios embudos. Embudos y perfil se simulan en el navegador para no depender de datos sembrados.
 */
const filas = (page: Page) => page.locator('a[href^="/bandeja/"]');
const fichaDe = (page: Page) => page.getByRole("complementary", { name: "Ficha del contacto" });

async function abrirFicha(page: Page) {
  const ver = page.getByRole("button", { name: "Ver ficha" });
  const hayChat = ver.or(page.getByRole("button", { name: "Ocultar ficha" }));
  if (!/\/bandeja\/[a-z0-9]+/.test(page.url())) await filas(page).first().click();
  await expect(hayChat).toBeVisible();
  if (await ver.isVisible()) await ver.click();
  await expect(fichaDe(page)).toBeVisible();
}

const etapa = (pipelineId: string, id: string, name: string, position: number, kind: "OPEN" | "WON" | "LOST" = "OPEN") => ({ id, pipelineId, name, position, probability: 10, staleDays: 7, kind, isQualified: false, color: null });

const VENTAS = {
  id: "pv",
  name: "Ventas",
  isDefault: true,
  stages: [etapa("pv", "pv-1", "Nuevo", 0), etapa("pv", "pv-2", "En conversación", 1), etapa("pv", "pv-3", "Interesado", 2), etapa("pv", "pv-4", "Cliente", 3, "WON"), etapa("pv", "pv-5", "Perdido", 4, "LOST")],
};
const SOPORTE = {
  id: "ps",
  name: "Soporte",
  isDefault: false,
  stages: [etapa("ps", "ps-1", "Abierto", 0), etapa("ps", "ps-2", "En curso", 1), etapa("ps", "ps-3", "Resuelto", 2, "WON")],
};

function oportunidad(embudo: typeof VENTAS, stageIndex: number, extra: Record<string, unknown> = {}) {
  const stage = embudo.stages[stageIndex];
  const ahora = new Date().toISOString();
  return { id: `op-${embudo.id}`, pipelineId: embudo.id, stageId: stage.id, personId: "x", conversationId: null, ownerId: null, title: "Caso", value: 0, currency: "COP", score: null, stageEnteredAt: ahora, closedAt: null, lostReason: null, createdAt: ahora, updatedAt: ahora, stage, ...extra };
}

/** Embudos de la cuenta y oportunidades de la persona: se le contesta al navegador, lo demás sigue siendo real. */
async function conEmbudos(page: Page, embudos: (typeof VENTAS)[], oportunidades: Record<string, unknown>[]) {
  await page.route(/\/api\/pipeline$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: embudos }) : route.fallback()));
  await page.route(/\/api\/contacts\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    // Al terminar la prueba la página se cierra, y un perfil que aún se estaba pidiendo ya no tiene a quién contestar.
    try {
      const res = await route.fetch();
      const perfil = (await res.json()) as { opportunities: unknown[] };
      await route.fulfill({ response: res, json: { ...perfil, opportunities: oportunidades } });
    } catch (e) {
      if (!/disposed|closed|aborted/i.test(String(e))) throw e;
    }
  });
}

const bloque = (page: Page) => fichaDe(page).locator("section").filter({ has: page.getByRole("button", { name: "Etapa del pipeline" }) });

test.describe("Ficha: etapa del pipeline por embudo", () => {
  test("las etapas salen en vertical, las anteriores hechas y la actual marcada; ya no hay «Oportunidad y notas»", async ({ app }) => {
    await conEmbudos(app, [VENTAS], [oportunidad(VENTAS, 2)]);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    const etapas = bloque(app).getByRole("list", { name: "Etapas de Ventas" }).getByRole("listitem");
    await expect(etapas).toHaveText([/Nuevo/, /En conversación/, /Interesado/, /Cliente/, /Perdido/]);
    await expect(etapas.nth(2)).toHaveAttribute("aria-current", "step");
    await expect(etapas.nth(1)).not.toHaveAttribute("aria-current", "step");
    await expect(fichaDe(app).getByText(/Oportunidad y notas/i)).toHaveCount(0);
    // Las notas siguen en su propio bloque.
    await expect(fichaDe(app).getByPlaceholder("Nota fija sobre el cliente…")).toBeVisible();
  });

  test("en dos embudos se ve un bloque por embudo, cada uno con su etapa actual", async ({ app }) => {
    await conEmbudos(app, [VENTAS, SOPORTE], [oportunidad(VENTAS, 1), oportunidad(SOPORTE, 0)]);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    const ventas = bloque(app).getByRole("region", { name: "Embudo Ventas" });
    const soporte = bloque(app).getByRole("region", { name: "Embudo Soporte" });
    await expect(ventas.locator('[aria-current="step"]')).toHaveText(/En conversación/);
    await expect(soporte.locator('[aria-current="step"]')).toHaveText(/Abierto/);
    // Ya está en los dos: no hay a dónde añadirla.
    await expect(bloque(app).getByText(/Añadir a (un|otro) embudo/)).toHaveCount(0);
  });

  test("pulsar una etapa abierta mueve la oportunidad de ese embudo", async ({ app }) => {
    await conEmbudos(app, [VENTAS, SOPORTE], [oportunidad(VENTAS, 0), oportunidad(SOPORTE, 0)]);
    let enviado: { url: string; body: Record<string, unknown> } | undefined;
    await app.route(/\/api\/pipeline\/opportunities\/[^/]+\/stage$/, async (route) => {
      enviado = { url: route.request().url(), body: route.request().postDataJSON() };
      await route.fulfill({ json: oportunidad(SOPORTE, 1) });
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    await bloque(app).getByRole("region", { name: "Embudo Soporte" }).getByRole("button", { name: "Pasar a En curso" }).click();
    await expect.poll(() => enviado?.body).toMatchObject({ stageId: "ps-2" });
    expect(enviado!.url).toMatch(/\/opportunities\/op-ps\/stage$/);
  });

  test("pulsar una etapa de cierre (ganado) pide los datos de la venta antes de mover", async ({ app }) => {
    await conEmbudos(app, [VENTAS], [oportunidad(VENTAS, 2)]);
    let movimientos = 0;
    await app.route(/\/api\/pipeline\/opportunities\/[^/]+\/stage$/, (route) => {
      movimientos++;
      return route.fulfill({ json: oportunidad(VENTAS, 3) });
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    await bloque(app).getByRole("button", { name: "Pasar a Cliente" }).click();
    await expect(app.getByText("🎉 ¡Venta ganada!")).toBeVisible();
    expect(movimientos).toBe(0);
  });

  test("«Añadir a otro embudo» crea la oportunidad en el embudo elegido", async ({ app }) => {
    await conEmbudos(app, [VENTAS, SOPORTE], [oportunidad(VENTAS, 0)]);
    let creado: Record<string, unknown> | undefined;
    await app.route(/\/api\/pipeline\/opportunities$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      creado = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: oportunidad(SOPORTE, 0) });
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    await expect(bloque(app).getByText("Añadir a otro embudo")).toBeVisible();
    // Ventas ya la tiene abierta: solo se ofrece Soporte.
    await expect(bloque(app).getByRole("button", { name: "Ventas" })).toHaveCount(0);
    await bloque(app).getByRole("button", { name: "Soporte" }).click();
    await expect.poll(() => creado).toMatchObject({ pipelineId: "ps" });
    expect(creado).toHaveProperty("personId");
  });

  test("sin ningún embudo lo dice y ofrece añadirla", async ({ app }) => {
    await conEmbudos(app, [VENTAS], []);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    await expect(bloque(app).getByText("Todavía no está en ningún embudo.")).toBeVisible();
    await expect(bloque(app).getByText("Añadir a un embudo")).toBeVisible();
  });
});

test.describe("Ficha: etapa del pipeline con rol de solo lectura", () => {
  test.use({ rol: "observador" });

  test("se ven las etapas pero no se puede mover, ganar, perder ni añadir", async ({ app }) => {
    await conEmbudos(app, [VENTAS, SOPORTE], [oportunidad(VENTAS, 1)]);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    await expect(bloque(app).getByRole("list", { name: "Etapas de Ventas" }).getByRole("listitem")).toHaveCount(5);
    await expect(bloque(app).getByRole("button", { name: /Pasar a/ })).toHaveCount(0);
    await expect(bloque(app).getByRole("button", { name: "Ganado" })).toHaveCount(0);
    await expect(bloque(app).getByRole("button", { name: "Perdido" })).toHaveCount(0);
    await expect(bloque(app).getByText(/Añadir a (un|otro) embudo/)).toHaveCount(0);
  });
});
