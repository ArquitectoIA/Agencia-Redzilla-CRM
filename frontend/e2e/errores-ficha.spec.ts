import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** La ficha muestra el bloque «Errores recientes» al final y en rojo solo cuando hay errores en el chat; sin errores (o cargando) no ocupa sitio. */
const filas = (page: Page) => page.locator('a[href^="/bandeja/"]');
const fichaDe = (page: Page) => page.getByRole("complementary", { name: "Ficha del contacto" });

async function abrirFicha(page: Page) {
  await filas(page).first().click();
  const ver = page.getByRole("button", { name: "Ver ficha" });
  await expect(ver.or(page.getByRole("button", { name: "Ocultar ficha" }))).toBeVisible();
  if (await ver.isVisible()) await ver.click();
  await expect(fichaDe(page)).toBeVisible();
}

const mensaje = (extra: Record<string, unknown>) => ({
  id: "x",
  conversationId: "c",
  direction: "OUTBOUND",
  senderType: "USER",
  senderUserId: null,
  type: "TEXT",
  body: null,
  mediaUrl: null,
  templateName: null,
  status: "SENT",
  error: null,
  aiModel: null,
  createdAt: new Date().toISOString(),
  ...extra,
});

test.describe("Ficha: errores y etiquetas", () => {
  test("muestra un bloque «Errores» con el motivo de lo que falló, y no el de «Etiquetas»", async ({ app }) => {
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const res = await route.fetch();
      const json = (await res.json()) as unknown;
      const lista = Array.isArray(json) ? json : ((json as { items?: unknown[] }).items ?? []);
      const extra = [
        mensaje({ id: "fallo-1", type: "AUDIO", status: "FAILED", error: "Media upload error" }),
        mensaje({ id: "fallo-2", direction: "INBOUND", senderType: "CONTACT", type: "UNSUPPORTED", status: "RECEIVED", payload: { kind: "unsupported", originalType: "video", errorCode: 131052, errorTitle: "Media file too large" } }),
      ];
      await route.fulfill({ response: res, json: Array.isArray(json) ? [...lista, ...extra] : { ...(json as object), items: [...lista, ...extra] } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    const ficha = fichaDe(app);
    const bloque = ficha.locator("section").filter({ hasText: /^Errores/i });
    await expect(bloque).toBeVisible();
    await expect(bloque.getByText("Media upload error")).toBeVisible();
    await expect(bloque.getByText(/Media file too large/)).toBeVisible();
    // El bloque «Etiquetas» ya no está en la ficha.
    await expect(ficha.getByRole("button", { name: "Agregar etiqueta" })).toHaveCount(0);
    await expect(ficha.getByText("Sin etiquetas aún.")).toHaveCount(0);
  });

  test("mientras los mensajes cargan el bloque «Errores» no aparece ni afirma nada", async ({ app }) => {
    let soltar: () => void = () => {};
    const espera = new Promise<void>((r) => (soltar = r));
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await espera;
      await route.fallback();
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    const ficha = fichaDe(app);
    await expect(ficha.getByText("Cargando…").first()).toBeVisible();
    await expect(ficha.locator("section").filter({ hasText: /^Errores/i })).toHaveCount(0);
    await expect(ficha.getByText("Sin errores recientes")).toHaveCount(0);
    soltar();
    await expect(ficha.getByText("Cargando…")).toHaveCount(0);
  });

  test("sin errores el bloque «Errores» no ocupa sitio en la ficha", async ({ app }) => {
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const res = await route.fetch();
      const json = (await res.json()) as unknown;
      const limpio = (lista: Record<string, unknown>[]) => lista.map((m) => ({ ...m, status: m.status === "FAILED" ? "SENT" : m.status, error: null, payload: (m.payload as { kind?: string } | null)?.kind === "unsupported" ? null : m.payload }));
      await route.fulfill({ response: res, json: Array.isArray(json) ? limpio(json) : { ...(json as object), items: limpio((json as { items: Record<string, unknown>[] }).items) } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirFicha(app);
    // Se espera a que el chat haya cargado sus mensajes: si no, «sin errores» se cumpliría por no haber cargado nada.
    await expect(app.locator("div.group\\/burbuja").first()).toBeVisible();
    await expect(fichaDe(app).locator("section").filter({ hasText: /^Errores/i })).toHaveCount(0);
    await expect(fichaDe(app).getByText("Sin errores recientes")).toHaveCount(0);
    // La ficha sigue completa: el resto de bloques están.
    await expect(fichaDe(app).getByText("Agente IA y resumen")).toBeVisible();
  });
});
