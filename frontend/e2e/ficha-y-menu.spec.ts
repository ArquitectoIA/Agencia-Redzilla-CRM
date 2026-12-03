import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P0-6 (puntos 1 y 6 del documento de mejoras; problemas E5, E6 y E11): la ficha del contacto se puede plegar y no
 * desaparece en pantallas medianas ni en el celular; el encabezado del chat no corta el nombre ni la cuenta; el menú
 * lateral se contrae a íconos; y en el celular la barra inferior no tapa la escritura dentro del chat.
 */
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;
const hayColumna = (page: Page) => ancho(page) >= 1280;
const esMovil = (page: Page) => ancho(page) < 768;
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const botonFicha = (page: Page) => page.getByRole("button", { name: /^(Ver|Ocultar) ficha$/ });
/** La vista ahora también vive en el servidor: estas pruebas la simulan «sin elegir» para no tocar datos reales ni depender de otras. */
async function vistaDelServidor(page: Page, guardada: { ficha: boolean | null; menuCompacto: boolean | null } = { ficha: null, menuCompacto: null }) {
  const enviados: Record<string, unknown>[] = [];
  await page.route(/\/api\/members\/me\/view$/, async (route) => {
    if (route.request().method() === "PUT") {
      enviados.push(route.request().postDataJSON());
      return route.fulfill({ json: guardada });
    }
    return route.fulfill({ json: guardada });
  });
  return enviados;
}
const ficha = (page: Page) => page.getByRole("complementary", { name: "Ficha del contacto" });

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, /Carlos Andrés Pérez/).click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await expect(botonFicha(page)).toBeVisible();
}
/** Cierra la ficha: en columna con el botón del encabezado; en panel o pantalla completa con su propia «X». */
async function cerrarFicha(page: Page) {
  if (hayColumna(page)) await botonFicha(page).click();
  else await page.getByRole("button", { name: "Cerrar ficha" }).click();
}

test.describe("Ficha del contacto", () => {
  test.beforeEach(async ({ app }) => {
    await vistaDelServidor(app);
  });

  test("se abre y se cierra con su botón y muestra el resumen y las etiquetas", async ({ app }) => {
    await abrirChat(app);
    await expect(ficha(app)).toHaveCount(0);
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    await expect(ficha(app).getByText("Resumen IA")).toBeVisible();
    await expect(ficha(app).getByText("Etiquetas")).toBeVisible();
    await cerrarFicha(app);
    await expect(ficha(app)).toHaveCount(0);
  });

  test("en pantallas amplias arranca abierta, sin elegir nada", async ({ app }) => {
    test.skip(esMovil(app), "En el celular la ficha se abre a pedido");
    await app.setViewportSize({ width: 1600, height: 900 });
    await abrirChat(app);
    await expect(ficha(app)).toBeVisible();
  });

  test("en pantallas anchas lo que elige la persona se recuerda al recargar", async ({ app }) => {
    test.skip(!hayColumna(app), "Solo la columna fija se recuerda");
    await abrirChat(app);
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    await app.reload();
    await expect(ficha(app)).toBeVisible();
    await botonFicha(app).click();
    await app.reload();
    await expect(botonFicha(app)).toBeVisible();
    await expect(ficha(app)).toHaveCount(0);
  });

  test("en pantallas medianas se abre sobre el chat y Escape la cierra", async ({ app }) => {
    test.skip(hayColumna(app) || esMovil(app), "Solo anchos medianos");
    await abrirChat(app);
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    // El chat sigue detrás: no se mueve ni se aprieta.
    await expect(app.getByPlaceholder(/Escribe un mensaje|mensaje/i).first()).toBeAttached();
    await app.keyboard.press("Escape");
    await expect(ficha(app)).toHaveCount(0);
  });

  test("en el celular ocupa toda la pantalla y se cierra con su X", async ({ app }) => {
    test.skip(!esMovil(app), "Solo en el celular");
    await abrirChat(app);
    await botonFicha(app).click();
    const caja = await ficha(app).boundingBox();
    expect(caja!.width).toBeGreaterThanOrEqual(ancho(app) - 1);
    await app.getByRole("button", { name: "Cerrar ficha" }).click();
    await expect(ficha(app)).toHaveCount(0);
  });

  test("en pantallas medianas y celular no se queda abierta al recargar", async ({ app }) => {
    test.skip(hayColumna(app), "La columna fija sí se recuerda");
    await abrirChat(app);
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    await app.reload();
    await expect(botonFicha(app)).toBeVisible();
    await expect(ficha(app)).toHaveCount(0);
  });
});

test.describe("Encabezado del chat", () => {
  test("no corta el nombre ni la cuenta (Word, punto 1)", async ({ app }) => {
    test.skip(ancho(app) < 1024, "En el celular el encabezado comparte el ancho con los botones");
    await abrirChat(app);
    const nombre = app.locator('header a[href^="/contactos/"]');
    const cuenta = app.locator("header p[title] span");
    await expect(nombre).toContainText("Carlos Andrés Pérez");
    for (const el of [nombre, cuenta]) {
      const exceso = await el.evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(exceso).toBeLessThanOrEqual(0);
    }
  });

  test("tampoco con la ficha abierta en pantallas anchas", async ({ app }) => {
    test.skip(!hayColumna(app), "La ficha fija solo existe desde 1280 px");
    await abrirChat(app);
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    const nombre = app.locator('header a[href^="/contactos/"]');
    const cuenta = app.locator("header p[title] span");
    for (const el of [nombre, cuenta]) {
      const exceso = await el.evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(exceso).toBeLessThanOrEqual(0);
    }
  });

  test("la cuenta no repite la plataforma («WhatsApp · WhatsApp Ventas»)", async ({ app }) => {
    await abrirChat(app);
    const texto = await app.locator("header p[title]").getAttribute("title");
    expect(texto).not.toMatch(/WhatsApp · WhatsApp/);
  });
});

test.describe("Menú lateral", () => {
  test.beforeEach(async ({ app }) => {
    await vistaDelServidor(app);
  });

  const lateral = (page: Page) => page.locator("aside").first();

  test("se contrae a íconos y se expande, sin perder los nombres para quien usa lector de pantalla", async ({ app }) => {
    test.skip(esMovil(app), "El celular usa la barra inferior");
    await abrir(app, "/inicio");
    await expect(lateral(app)).toHaveCSS("width", "248px");
    await app.getByRole("button", { name: "Contraer menú" }).click();
    await expect(lateral(app)).toHaveCSS("width", "68px");
    await expect(app.getByRole("link", { name: "Contactos" })).toBeVisible();
    await app.getByRole("button", { name: "Expandir menú" }).click();
    await expect(lateral(app)).toHaveCSS("width", "248px");
  });

  test("lo que elige la persona se recuerda al recargar", async ({ app }) => {
    test.skip(esMovil(app), "El celular usa la barra inferior");
    await abrir(app, "/inicio");
    await app.getByRole("button", { name: "Contraer menú" }).click();
    await app.reload();
    await expect(lateral(app)).toHaveCSS("width", "68px");
    await app.getByRole("button", { name: "Expandir menú" }).click();
  });

  test("al abrir la ficha en una pantalla ancha pero no amplia, el menú se contrae solo para que el chat respire", async ({ app }) => {
    test.skip(!hayColumna(app) || ancho(app) >= 1500, "Solo entre 1280 y 1499 px");
    await abrirChat(app);
    await expect(lateral(app)).toHaveCSS("width", "248px");
    await botonFicha(app).click();
    await expect(lateral(app)).toHaveCSS("width", "68px");
    await botonFicha(app).click();
    await expect(lateral(app)).toHaveCSS("width", "248px");
  });

  test("en la Bandeja se contrae solo cuando la pantalla no es ancha, para dar sitio al chat", async ({ app }) => {
    test.skip(esMovil(app), "El celular usa la barra inferior");
    await abrir(app, "/bandeja");
    await expect(lateral(app)).toHaveCSS("width", hayColumna(app) ? "248px" : "68px");
  });
});

test.describe("Barra inferior del celular", () => {
  test("se ve en la lista y se oculta dentro del chat", async ({ app }) => {
    test.skip(!esMovil(app), "Solo en el celular");
    await abrir(app, "/bandeja?vista=todas");
    await expect(app.getByRole("link", { name: "Contactos" })).toBeVisible();
    await fila(app, /Carlos Andrés Pérez/).click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    await expect(app.getByRole("link", { name: "Contactos" })).toHaveCount(0);
    // La escritura queda pegada abajo y se puede volver a la lista.
    await expect(app.getByRole("link", { name: "Volver" })).toBeVisible();
  });
});

test.describe("Vista guardada en el servidor (P0-6b)", () => {
  test("lo que la persona eligió en otro equipo se aplica al entrar", async ({ app }) => {
    test.skip(esMovil(app), "El celular usa la barra inferior");
    await app.addInitScript(() => window.localStorage.removeItem("redzy.vista"));
    await vistaDelServidor(app, { ficha: null, menuCompacto: true });
    await abrir(app, "/inicio");
    await expect(app.locator("aside").first()).toHaveCSS("width", "68px");
  });

  test("cada cambio se envía al servidor y solo lo que cambió", async ({ app }) => {
    test.skip(esMovil(app), "El celular usa la barra inferior");
    const enviados = await vistaDelServidor(app, { ficha: false, menuCompacto: false });
    await abrir(app, "/inicio");
    await app.getByRole("button", { name: "Contraer menú" }).click();
    await expect.poll(() => enviados.length).toBe(1);
    expect(enviados[0]).toEqual({ menuCompacto: true });
  });
});
