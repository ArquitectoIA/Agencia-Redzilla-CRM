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

  test("se abre y se cierra con su botón y muestra el resumen (las etiquetas ya no van en la ficha)", async ({ app }) => {
    await abrirChat(app);
    await expect(ficha(app)).toHaveCount(0);
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    await expect(ficha(app).getByText("Resumen de Redzy")).toBeVisible();
    await expect(ficha(app).getByText("Etiquetas", { exact: true })).toHaveCount(0);
    await cerrarFicha(app);
    await expect(ficha(app)).toHaveCount(0);
  });

  test("arranca cerrada, también en pantallas amplias, si la persona no ha elegido nada", async ({ app }) => {
    await app.setViewportSize({ width: 1600, height: 900 });
    await abrirChat(app);
    await expect(ficha(app)).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Ver ficha" })).toBeVisible();
  });

  test("la flecha no lleva nombre, está pegada al borde derecho del chat y se ve a simple vista", async ({ app }) => {
    test.skip(!hayColumna(app), "La flecha junto a la columna fija se mide en pantallas anchas");
    await abrirChat(app);
    const flecha = botonFicha(app);
    await expect(flecha).toHaveText("");
    await expect(app.locator("header").getByRole("button", { name: /ficha/i })).toHaveCount(0);
    const caja = (await flecha.boundingBox())!;
    const ancho = app.viewportSize()!.width;
    // Chica a propósito (16 × 56 px): se ve, pero no tapa el chat.
    expect(caja.width).toBeGreaterThanOrEqual(14);
    expect(caja.width).toBeLessThanOrEqual(20);
    expect(caja.height).toBeGreaterThanOrEqual(48);
    // Cerrada, queda pegada al borde derecho del chat (que llega al borde de la pantalla salvo la barra de desplazamiento del sistema).
    const bordeDelChat = await flecha.evaluate((el) => Math.round(((el as HTMLElement).offsetParent as HTMLElement).getBoundingClientRect().right));
    expect(Math.round(caja.x + caja.width)).toBe(bordeDelChat);
    expect(bordeDelChat).toBeGreaterThan(ancho - 30);
    // Con el color de la marca, no gris.
    const color = await flecha.evaluate((el) => getComputedStyle(el).color);
    expect(color).not.toBe("rgb(0, 0, 0)");
    // Al abrir la ficha, la flecha sigue ahí, pegada al borde de la ficha, y cambia de sentido.
    await flecha.click();
    await expect(ficha(app)).toBeVisible();
    const abierta = (await botonFicha(app).boundingBox())!;
    const columna = (await ficha(app).boundingBox())!;
    expect(Math.round(abierta.x + abierta.width)).toBe(Math.round(columna.x));
    await expect(app.getByRole("button", { name: "Ocultar ficha" })).toBeVisible();
    await botonFicha(app).click();
    await expect(ficha(app)).toHaveCount(0);
  });

  test("la ficha entra cerrada la primera vez; en columna recuerda cómo se dejó tras recargar, y en medianas y celular vuelve a cerrada", async ({ app }) => {
    await abrirChat(app);
    await expect(app.getByRole("button", { name: "Ver ficha" })).toBeVisible();
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    await app.reload();
    await expect(botonFicha(app)).toBeVisible();
    if (hayColumna(app)) {
      await expect(ficha(app)).toBeVisible();
      await botonFicha(app).click();
    } else {
      await expect(ficha(app)).toHaveCount(0);
      await expect(app.getByRole("button", { name: "Ver ficha" })).toBeVisible();
    }
  });

  test("en pantallas anchas se queda como la dejó la persona al cambiar de contacto", async ({ app }) => {
    test.skip(!hayColumna(app), "La columna fija solo existe desde 1280 px");
    await abrirChat(app);
    // Abierta: cambiar de contacto no la oculta.
    await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    await fila(app, /Laura Gómez/).click();
    await expect(app).toHaveURL(/[/]bandeja[/][a-z0-9]+/);
    await expect(ficha(app)).toBeVisible();
    await expect(ficha(app)).toContainText("Laura");
    // Cerrada con la flecha: sigue cerrada al cambiar de contacto.
    await botonFicha(app).click();
    await expect(ficha(app)).toHaveCount(0);
    await fila(app, /Carlos Andrés Pérez/).click();
    await expect(app.getByRole("button", { name: "Ver ficha" })).toBeVisible();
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
    await expect(nombre).toContainText("Carlos Andrés Pérez");
    const exceso = await nombre.evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(exceso).toBeLessThanOrEqual(0);
    // Los datos del cliente (teléfono, ID) no empujan el encabezado: si no caben, su fila se desliza de lado y el encabezado mide lo mismo.
    expect((await app.locator("header").filter({ has: app.locator('a[href^="/contactos/"]') }).boundingBox())!.height).toBeLessThanOrEqual(65);
  });

  test("tampoco con la ficha abierta en pantallas anchas", async ({ app }) => {
    test.skip(!hayColumna(app), "La ficha fija solo existe desde 1280 px");
    await abrirChat(app);
    // La ficha abierta o cerrada se guarda en el servidor y otras pruebas pueden haberla dejado abierta: se abre solo si hace falta.
    if (await app.getByRole("button", { name: "Ver ficha" }).isVisible()) await botonFicha(app).click();
    await expect(ficha(app)).toBeVisible();
    const nombre = app.locator('header a[href^="/contactos/"]');
    // El menú lateral se contrae con una transición corta: se espera a que termine para medir.
    await expect.poll(() => nombre.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  });

  test("la cuenta no repite la plataforma («WhatsApp · WhatsApp Ventas»)", async ({ app }) => {
    await abrirChat(app);
    const texto = await app.getByTestId("cuenta-del-chat").getAttribute("title");
    expect(texto).toBeTruthy();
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

  test("abrir o cerrar la ficha no mueve el menú lateral (en la Bandeja entra contraído)", async ({ app }) => {
    test.skip(!hayColumna(app), "La columna fija solo existe desde 1280 px");
    await abrirChat(app);
    await expect(lateral(app)).toHaveCSS("width", "68px");
    await botonFicha(app).click();
    await expect(lateral(app)).toHaveCSS("width", "68px");
    await botonFicha(app).click();
    await expect(lateral(app)).toHaveCSS("width", "68px");
  });

  test("en la Bandeja el menú entra contraído (Modo Compacto de fábrica), en cualquier ancho", async ({ app }) => {
    test.skip(esMovil(app), "El celular usa la barra inferior");
    await abrir(app, "/bandeja");
    await expect(lateral(app)).toHaveCSS("width", "68px");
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
