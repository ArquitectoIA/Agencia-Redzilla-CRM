import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P2-1: la vista «Requiere asesor» (chats que la IA entregó a una persona y siguen esperando) y el botón para devolver un
 * chat a la IA. La API se simula para no tocar los datos de la demo.
 */
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;
const hayColumna = (page: Page) => ancho(page) >= 1280;
const chip = (page: Page, nombre: string | RegExp) => page.getByRole("group", { name: "Vistas de la bandeja" }).getByRole("button", { name: nombre });
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });

test.describe("Requiere asesor", () => {
  test("está en «Más», se elige, queda en la dirección y pide al servidor esa vista", async ({ app }) => {
    const pedidas: string[] = [];
    await app.route(/\/api\/conversations(\?.*)?$/, async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("view") === "handoff") {
        pedidas.push("handoff");
        return route.fulfill({ json: { items: [], nextCursor: null } });
      }
      return route.fallback();
    });
    await abrir(app, "/bandeja");
    await chip(app, /^Más/).click();
    await app.getByRole("menuitem", { name: /^Requiere asesor/ }).click();
    await expect(app).toHaveURL(/vista=requiere-asesor/);
    await expect(chip(app, /^Requiere asesor/)).toHaveAttribute("aria-pressed", "true");
    await expect(app.getByText("Ningún chat espera a un asesor")).toBeVisible();
    expect(pedidas.length).toBeGreaterThan(0);
  });

  test("un chat entregado por la IA ofrece «Devolver a la IA» y lo pide al servidor", async ({ app }) => {
    test.skip(!hayColumna(app) && ancho(app) < 1024, "la ficha del contacto se prueba aparte en pantallas pequeñas");
    const enviados: unknown[] = [];
    await app.route(/\/api\/members\/me\/view$/, (route) => route.fulfill({ json: { ficha: true, menuCompacto: null } }));
    await app.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
      if (route.request().method() === "GET") {
        // Tras pedir devolver el chat la pantalla vuelve a leerlo y la prueba puede cerrar justo entonces: eso no es un fallo.
        try {
          const real = await route.fetch();
          if (!real.ok()) return await route.fulfill({ response: real });
          const detalle = await real.json();
          return await route.fulfill({ status: real.status(), json: { ...detalle, aiEnabled: false, aiState: "HANDED_OFF" } });
        } catch {
          return;
        }
      }
      return route.fallback();
    });
    await app.route(/\/api\/conversations\/[a-z0-9]+\/ai$/, async (route) => {
      enviados.push(route.request().postDataJSON());
      await route.fulfill({ json: { id: "x", aiEnabled: true, aiState: "ATTENDING", status: "BOT" } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, /Carlos Andrés Pérez/).click();
    const ficha = app.getByRole("complementary", { name: "Ficha del contacto" });
    const boton = app.getByRole("button", { name: /^(Ver|Ocultar) ficha$/ });
    await expect(boton).toBeVisible();
    if (/^Ver/.test((await boton.getAttribute("aria-label")) ?? (await boton.innerText()))) await boton.click();
    await expect(ficha.getByText("Entregada a un asesor")).toBeVisible();
    await ficha.getByRole("button", { name: "Devolver a la IA" }).click();
    await expect.poll(() => enviados).toEqual([{ enabled: true }]);
  });
});
