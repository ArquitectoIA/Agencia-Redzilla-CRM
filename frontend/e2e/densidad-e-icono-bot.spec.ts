import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Dos ajustes de la fila de la lista: el icono del bot junto a la hora (activado o desactivado, bien visible)
 * y la densidad de la lista (compacta, normal o amplia), que se guarda en este navegador.
 */
const filas = (page: Page) => page.locator('a[href^="/bandeja/"]');
const altoDeLaPrimera = async (page: Page) => Math.round((await filas(page).first().boundingBox())!.height);

/** La tuerca abre una lista de botones (Avisos, Fondo del chat, Densidad de la lista); cada uno lleva a sus opciones. */
async function abrirPanel(page: Page, seccion: "Avisos" | "Fondo del chat" | "Densidad de la lista") {
  const panel = page.getByRole("dialog", { name: "Configuración de la bandeja" });
  if (!(await panel.isVisible())) await page.getByRole("button", { name: "Configuración de la bandeja" }).click();
  await expect(panel).toBeVisible();
  const entrar = panel.getByRole("button", { name: new RegExp(`^${seccion}`) });
  if (await entrar.isVisible()) await entrar.click();
  await expect(panel.getByRole("heading", { name: seccion })).toBeVisible();
  return panel;
}

async function elegirDensidad(page: Page, nombre: "Compacta" | "Normal" | "Amplia") {
  const panel = await abrirPanel(page, "Densidad de la lista");
  await panel.getByRole("radio", { name: new RegExp(`^${nombre}`) }).click();
}

test.describe("Icono del bot en la fila", () => {
  test("cada chat dice si el bot está activado o desactivado", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(filas(app).first()).toBeVisible();
    const total = await filas(app).count();
    expect(total).toBeGreaterThan(0);
    for (let i = 0; i < total; i++) {
      await expect(filas(app).nth(i).locator('[aria-label^="Bot "]')).toHaveCount(1);
    }
  });

  test("el icono dice «activado» solo si el bot atiende de verdad: en pausa o entregado a un asesor figura desactivado", async ({ app }) => {
    // Los cuatro casos que importan, puestos a los primeros chats de la lista (la demostración no los tiene todos).
    const casos = [
      { aiEnabled: true, aiState: "ATTENDING" },
      { aiEnabled: true, aiState: "PAUSED" },
      { aiEnabled: true, aiState: "HANDED_OFF" },
      { aiEnabled: false, aiState: "ATTENDING" },
    ];
    await app.route(/\/api\/conversations\?.*$/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.items = json.items.map((c: Record<string, unknown>, i: number) => (casos[i] ? { ...c, ...casos[i] } : c));
      await route.fulfill({ response: res, json });
    });
    await abrir(app, "/bandeja?vista=todas");
    const icono = (i: number) => filas(app).nth(i).locator('[aria-label^="Bot "]');
    await expect(icono(0)).toHaveAttribute("aria-label", /^Bot activado/);
    await expect(icono(1)).toHaveAttribute("aria-label", /^Bot desactivado/);
    await expect(icono(2)).toHaveAttribute("aria-label", /^Bot desactivado/);
    await expect(icono(3)).toHaveAttribute("aria-label", /^Bot desactivado/);
  });

  test("la etiqueta «IA atendiendo» solo sale si el bot atiende de verdad (no si está en pausa)", async ({ app }) => {
    const casos = [
      { status: "BOT", aiEnabled: true, aiState: "ATTENDING" },
      { status: "BOT", aiEnabled: true, aiState: "PAUSED" },
      { status: "BOT", aiEnabled: false, aiState: "ATTENDING" },
    ];
    await app.route((url) => url.pathname.endsWith("/api/conversations") && url.search.length > 0, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.items = json.items.map((c: Record<string, unknown>, i: number) => (casos[i] ? { ...c, ...casos[i] } : { ...c, status: "OPEN", aiState: "PAUSED" }));
      await route.fulfill({ response: res, json });
    });
    await abrir(app, "/bandeja?vista=todas");
    await expect(filas(app).first()).toBeVisible();
    await expect(filas(app).nth(0).getByText("IA atendiendo")).toBeVisible();
    await expect(filas(app).nth(1).getByText("IA atendiendo")).toHaveCount(0);
    await expect(filas(app).nth(2).getByText("IA atendiendo")).toHaveCount(0);
  });

  test("pulsar el icono del bot desactivado lo activa en ese chat sin abrir la conversación", async ({ app }) => {
    const enviados: { url: string; body: unknown }[] = [];
    await app.route((url) => url.pathname.endsWith("/api/conversations") && url.search.length > 0, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.items = json.items.map((c: Record<string, unknown>, i: number) => (i === 0 ? { ...c, aiEnabled: true, aiState: "PAUSED" } : i === 1 ? { ...c, aiEnabled: true, aiState: "ATTENDING" } : c));
      await route.fulfill({ response: res, json });
    });
    await app.route((url) => /[/]api[/]conversations[/][a-z0-9]+[/]ai$/.test(url.pathname), async (route) => {
      enviados.push({ url: route.request().url(), body: route.request().postDataJSON() });
      await route.fulfill({ status: 500, json: { message: "simulado" } });
    });
    await abrir(app, "/bandeja?vista=todas");
    const url = app.url();
    await expect(filas(app).first().locator('[aria-label^="Bot desactivado"]')).toBeVisible();
    await filas(app).first().getByRole("button", { name: /Pulsa para activarlo/ }).click();
    await expect.poll(() => enviados.length).toBe(1);
    expect(enviados[0]!.body).toEqual({ enabled: true });
    // No se abrió el chat.
    expect(app.url()).toBe(url);
    // Con el bot ya activo el botón es el de desactivar, no el de activar.
    await expect(filas(app).nth(1).getByRole("button", { name: /Pulsa para activarlo/ })).toHaveCount(0);
    await expect(filas(app).nth(1).getByRole("button", { name: /Pulsa para desactivarlo/ })).toHaveCount(1);
  });

  test("pulsar el icono del bot activado lo desactiva en ese chat sin abrir la conversación", async ({ app }) => {
    const enviados: { body: unknown }[] = [];
    await app.route((url) => url.pathname.endsWith("/api/conversations") && url.search.length > 0, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.items = json.items.map((c: Record<string, unknown>, i: number) => (i === 0 ? { ...c, aiEnabled: true, aiState: "ATTENDING" } : c));
      await route.fulfill({ response: res, json });
    });
    await app.route((url) => /[/]api[/]conversations[/][a-z0-9]+[/]ai$/.test(url.pathname), async (route) => {
      enviados.push({ body: route.request().postDataJSON() });
      await route.fulfill({ status: 500, json: { message: "simulado" } });
    });
    await abrir(app, "/bandeja?vista=todas");
    const url = app.url();
    await expect(filas(app).first().locator('[aria-label^="Bot activado"]')).toBeVisible();
    await filas(app).first().getByRole("button", { name: /Pulsa para desactivarlo/ }).click();
    await expect.poll(() => enviados.length).toBe(1);
    expect(enviados[0]!.body).toEqual({ enabled: false });
    // No se abrió el chat.
    expect(app.url()).toBe(url);
    // El servidor falló (simulado): se avisa y el icono sigue como estaba.
    await expect(app.getByText("simulado")).toBeVisible();
    await expect(filas(app).first().locator('[aria-label^="Bot activado"]')).toBeVisible();
  });

  test.describe("sin permiso para cambiarlo", () => {
    test.use({ rol: "observador" });
    test("el observador ve el estado del bot pero no puede pulsarlo", async ({ app }) => {
      await app.route((url) => url.pathname.endsWith("/api/conversations") && url.search.length > 0, async (route) => {
        const res = await route.fetch();
        const json = await res.json();
        json.items = json.items.map((c: Record<string, unknown>, i: number) => (i === 0 ? { ...c, aiEnabled: true, aiState: "ATTENDING" } : c));
        await route.fulfill({ response: res, json });
      });
      await abrir(app, "/bandeja?vista=todas");
      await expect(filas(app).first().locator('[aria-label="Bot activado"]')).toBeVisible();
      await expect(filas(app).first().getByRole("button", { name: /Pulsa para/ })).toHaveCount(0);
    });
  });

  test("el icono de la fila y el panel de la derecha dicen lo mismo", async ({ app }) => {
    await app.route(/\/api\/conversations\?.*$/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.items = json.items.map((c: Record<string, unknown>, i: number) => (i === 0 ? { ...c, aiEnabled: true, aiState: "PAUSED" } : c));
      await route.fulfill({ response: res, json });
    });
    await app.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      await route.fulfill({ response: res, json: { ...json, aiEnabled: true, aiState: "PAUSED" } });
    });
    await abrir(app, "/bandeja?vista=todas");
    const primera = filas(app).first();
    await expect(primera.locator('[aria-label^="Bot desactivado"]')).toBeVisible();
    await primera.click();
    // La ficha puede estar cerrada según el ancho y lo que se eligió antes: se abre si hace falta.
    const verFicha = app.getByRole("button", { name: "Ver ficha" });
    await expect(verFicha.or(app.getByRole("button", { name: "Ocultar ficha" }))).toBeVisible();
    if (await verFicha.isVisible()) await verFicha.click();
    await expect(app.getByRole("complementary", { name: "Ficha del contacto" }).getByText("En pausa", { exact: true })).toBeVisible();
  });

  test("el icono se ve de un tamaño claro, con su recuadro, y no solo un trazo fino", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const caja = await filas(app).first().locator('[aria-label^="Bot "]').boundingBox();
    expect(caja!.width).toBeGreaterThanOrEqual(22);
    expect(caja!.height).toBeGreaterThanOrEqual(22);
  });

  test("el icono se distingue también en modo oscuro", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.emulateMedia({ colorScheme: "dark" });
    await app.evaluate(() => document.documentElement.classList.add("dark"));
    const icono = filas(app).first().locator('[aria-label^="Bot "]');
    await expect(icono).toBeVisible();
    const fondo = await icono.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(fondo).not.toBe("rgba(0, 0, 0, 0)");
  });
});

test.describe("Densidad de la lista", () => {
  test("compacta ocupa menos que normal y amplia ocupa más", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await elegirDensidad(app, "Normal");
    const normal = await altoDeLaPrimera(app);
    await elegirDensidad(app, "Compacta");
    const compacta = await altoDeLaPrimera(app);
    await elegirDensidad(app, "Amplia");
    const amplia = await altoDeLaPrimera(app);
    expect(compacta).toBeLessThan(normal);
    expect(amplia).toBeGreaterThan(normal);
  });

  test("la densidad elegida sigue al recargar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await elegirDensidad(app, "Normal");
    const normal = await altoDeLaPrimera(app);
    await elegirDensidad(app, "Compacta");
    await app.reload();
    await expect(filas(app).first()).toBeVisible();
    expect(await altoDeLaPrimera(app)).toBeLessThan(normal);
  });

  test("el menú marca la densidad activa", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await elegirDensidad(app, "Amplia");
    await expect(app.getByRole("radio", { name: /^Amplia/ })).toHaveAttribute("aria-checked", "true");
    await expect(app.getByRole("radio", { name: /^Normal/ })).toHaveAttribute("aria-checked", "false");
  });
});
