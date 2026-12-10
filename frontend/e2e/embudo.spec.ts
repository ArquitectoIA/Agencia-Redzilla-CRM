import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Embudo de ventas: varios embudos, filtros, tarjeta con canal y asesor, arrastre desde cualquier parte,
 * chat en un panel al lado (sin salir) y vuelta al embudo desde un contacto. Usa la base de demostración.
 */
const tarjetas = (page: Page) => page.locator("[data-card]");
const conChat = (page: Page) => tarjetas(page).filter({ has: page.getByRole("button", { name: /Ver chat|Chat abierto/ }) });

async function abrirEmbudo(page: Page) {
  await abrir(page, "/pipeline");
  await expect(tarjetas(page).first()).toBeVisible();
}

test.describe("Embudo de ventas", () => {
  test.use({ rol: "propietario" });

  test("cada tarjeta muestra canal y asesor, y las columnas se distinguen del fondo", async ({ app }) => {
    await abrirEmbudo(app);
    const tarjeta = conChat(app).first();
    await expect(tarjeta.getByText(/WhatsApp|Instagram|Messenger|Telegram|TikTok|Chat web/).first()).toBeVisible();
    await expect(tarjeta.getByTitle(/Asesor:|Sin asesor asignado/)).toBeVisible();
    await expect(app.locator("[data-columna]").first()).toBeVisible();
  });

  test("«Ver chat» abre el chat en un panel al lado y se cierra sin salir del embudo", async ({ app }) => {
    await abrirEmbudo(app);
    const url = new URL(app.url());
    await conChat(app).first().getByRole("button", { name: "Ver chat" }).click();
    const panel = app.locator("[data-panel-chat]");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("button", { name: "Cerrar el chat" })).toBeVisible();
    expect(new URL(app.url()).pathname).toBe(url.pathname);
    await panel.getByRole("button", { name: "Cerrar el chat" }).click();
    await expect(panel).toHaveCount(0);
  });

  test("la tarjeta se arrastra agarrándola por el centro", async ({ app, isMobile }) => {
    // En el celular se arrastra con el dedo (mantener pulsado un momento) y la columna de destino queda fuera de la pantalla.
    test.skip(isMobile, "el arrastre con ratón es de escritorio");
    const movimientos: string[] = [];
    await app.route(/\/api\/pipeline\/opportunities\/[a-z0-9]+\/stage$/, (route) => {
      movimientos.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: {} });
    });
    await abrirEmbudo(app);
    const origen = tarjetas(app).first();
    const caja = (await origen.boundingBox())!;
    const columnas = app.locator("[data-columna]");
    // La columna de «Proceso de cierre» (o la siguiente abierta) está a la derecha: se suelta dentro de ella.
    const destino = (await columnas.nth(3).boundingBox())!;
    await app.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
    await app.mouse.down();
    await app.mouse.move(caja.x + caja.width / 2 + 20, caja.y + caja.height / 2 + 20, { steps: 4 });
    await app.mouse.move(destino.x + destino.width / 2, destino.y + 200, { steps: 12 });
    await app.mouse.up();
    await expect.poll(() => movimientos.length).toBeGreaterThan(0);
  });

  test("filtrar por canal lo manda al servidor y queda en la dirección", async ({ app }) => {
    await abrirEmbudo(app);
    const pedido = app.waitForRequest((r) => r.url().includes("/api/pipeline/board") && r.url().includes("channel=WHATSAPP"));
    await app.getByLabel("Canal").selectOption("WHATSAPP");
    await pedido;
    await expect(app).toHaveURL(/canal=WHATSAPP/);
  });

  test("los filtros de fecha (creada, última interacción, última vez que escribió) piden las fechas al servidor", async ({ app }) => {
    await abrirEmbudo(app);
    await app.getByRole("button", { name: /^Filtros/ }).click();
    const pedido = app.waitForRequest((r) => {
      const u = r.url();
      return u.includes("/api/pipeline/board") && u.includes("interactionTo=") && u.includes("seenFrom=");
    });
    await app.getByLabel("Última interacción").selectOption("mas7");
    await app.getByLabel("Última vez que escribió el cliente").selectOption("30d");
    await pedido;
    await expect(app.getByRole("button", { name: /^Filtros \(2\)/ })).toBeVisible();
    await app.keyboard.press("Escape");
    await app.getByRole("button", { name: "Limpiar" }).click();
    await expect(app).not.toHaveURL(/interaccion=/);
  });

  test("al abrir un contacto desde el embudo, la flecha de arriba regresa al embudo con sus filtros", async ({ app }) => {
    await abrirEmbudo(app);
    await app.getByLabel("Canal").selectOption("WHATSAPP");
    await expect(app).toHaveURL(/canal=WHATSAPP/);
    await expect(tarjetas(app).first()).toBeVisible();
    await tarjetas(app).first().getByRole("link").first().click();
    await expect(app).toHaveURL(/\/contactos\/[a-z0-9]+\?volver=/);
    await app.getByRole("link", { name: /Embudo de ventas/ }).click();
    await expect(app).toHaveURL(/\/pipeline\?.*canal=WHATSAPP/);
  });

  test("se crea un embudo nuevo, aparece como pestaña y se puede borrar", async ({ app }) => {
    await abrirEmbudo(app);
    const nombre = `Prueba ${Date.now() % 100000}`;
    await app.getByRole("button", { name: "Nuevo embudo" }).click();
    await app.getByPlaceholder(/Postventa/).fill(nombre);
    await app.getByRole("button", { name: "Crear", exact: true }).click();
    const pestana = app.getByRole("tab", { name: nombre });
    await expect(pestana).toHaveAttribute("aria-selected", "true");
    await expect(app.locator("[data-columna]").first()).toBeVisible();
    await app.getByRole("button", { name: "Opciones del embudo" }).click();
    await app.getByRole("menuitem", { name: "Borrar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
  });

  test("la rueda del ratón fuera de las columnas mueve el tablero de lado; sobre una columna no", async ({ app, isMobile }) => {
    test.skip(isMobile, "la rueda es de escritorio");
    await abrirEmbudo(app);
    const franja = app.locator("[data-franja-tablero]");
    const posicion = () => franja.evaluate((e) => e.scrollLeft);
    const columnas = app.locator("[data-columna]");
    const primera = (await columnas.nth(0).boundingBox())!;
    const segunda = (await columnas.nth(1).boundingBox())!;
    // El hueco entre la primera y la segunda columna.
    const hueco = { x: (primera.x + primera.width + segunda.x) / 2, y: primera.y + 200 };
    expect(segunda.x - (primera.x + primera.width)).toBeGreaterThanOrEqual(24);
    // La franja libre entre los filtros y las columnas también desplaza de lado (sobre la primera columna, justo encima de ella).
    await app.mouse.move(primera.x + primera.width / 2, primera.y - 25);
    await app.mouse.wheel(0, 200);
    await expect.poll(posicion).toBeGreaterThan(100);
    await app.mouse.wheel(0, -400);
    await expect.poll(posicion).toBe(0);
    await app.mouse.move(hueco.x, hueco.y);
    await app.mouse.wheel(0, 300);
    await expect.poll(posicion).toBeGreaterThan(100);
    const tras = await posicion();
    // Tras desplazarse, el hueco está en otro sitio: se busca de nuevo antes de rodar hacia arriba (hacia la izquierda).
    const a = (await columnas.nth(1).boundingBox())!;
    const b = (await columnas.nth(2).boundingBox())!;
    await app.mouse.move((a.x + a.width + b.x) / 2, a.y + 200);
    await app.mouse.wheel(0, -200);
    await expect.poll(posicion).toBeLessThan(tras);
    const antes = await posicion();
    const dentro = (await columnas.nth(1).boundingBox())!;
    await app.mouse.move(dentro.x + dentro.width / 2, dentro.y + 200);
    await app.mouse.wheel(0, 300);
    await app.waitForTimeout(300);
    expect(await posicion()).toBe(antes);
  });

  test("el chat ocupa toda la derecha con la misma medida y se oculta con el botón del borde", async ({ app, isMobile }) => {
    test.skip(isMobile, "en el celular el chat cubre la pantalla");
    await abrirEmbudo(app);
    await conChat(app).first().getByRole("button", { name: "Ver chat" }).click();
    const panel = app.locator("[data-panel-chat]");
    await expect(panel).toBeVisible();
    const alto = app.viewportSize()!.height;
    const caja = (await panel.boundingBox())!;
    expect(caja.y).toBe(0);
    expect(Math.round(caja.height)).toBe(alto);
    expect(Math.round(caja.x + caja.width)).toBe(app.viewportSize()!.width);
    // La página no crece ni se desplaza por el chat.
    expect(await app.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);
    const ocultar = panel.getByRole("button", { name: "Ocultar el chat" });
    const boton = (await ocultar.boundingBox())!;
    expect(Math.abs(boton.y + boton.height / 2 - alto / 2)).toBeLessThan(4);
    await ocultar.click();
    await expect(panel).toHaveCount(0);
  });
});
