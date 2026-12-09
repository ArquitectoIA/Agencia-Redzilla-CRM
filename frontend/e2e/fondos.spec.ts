import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** P1-1: el fondo del chat se elige desde la Bandeja, cambia de verdad detrás de los mensajes y se recuerda. */
const esMovil = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const imagenDelChat = (page: Page) => page.locator("div.chat-pattern").first().evaluate((el) => getComputedStyle(el).backgroundImage);
const colorDelChat = (page: Page) => page.locator("div.chat-pattern").first().evaluate((el) => getComputedStyle(el).backgroundColor);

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
async function elegir(page: Page, nombre: string) {
  const panel = await abrirPanel(page, "Fondo del chat");
  await panel.getByRole("button", { name: nombre, exact: true }).click();
}

test.describe("Fondo del chat", () => {
  test("cada fondo cambia lo que se ve detrás de los mensajes y se recuerda al recargar", async ({ app }) => {
    test.skip(esMovil(app), "En el celular la lista y el chat son pantallas separadas: se elige en la lista y se ve en el chat");
    test.setTimeout(90_000);
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(app.locator("div.chat-pattern").first()).toBeVisible();

    await expect.poll(() => imagenDelChat(app)).toContain("radial-gradient");
    const puntos = await imagenDelChat(app);

    await elegir(app, "Liso");
    await expect(app.locator("html")).toHaveAttribute("data-fondo", "liso");
    await expect.poll(() => imagenDelChat(app)).toBe("none");

    const colorLiso = await colorDelChat(app);
    await elegir(app, "Color de la marca");
    await expect.poll(() => colorDelChat(app)).not.toBe(colorLiso);
    await expect.poll(() => imagenDelChat(app)).toBe("none");

    await elegir(app, "Beige");
    await expect.poll(() => colorDelChat(app)).not.toBe(colorLiso);
    const colorBeige = await colorDelChat(app);
    await elegir(app, "Verde suave");
    await expect.poll(() => colorDelChat(app)).not.toBe(colorBeige);

    await elegir(app, "Ondas");
    await expect.poll(() => imagenDelChat(app)).toContain("radial-gradient");
    expect(await imagenDelChat(app)).not.toBe(puntos);

    await elegir(app, "Cuadrícula");
    await expect.poll(() => imagenDelChat(app)).toContain("linear-gradient");

    await elegir(app, "Diagonales");
    await expect.poll(() => imagenDelChat(app)).toContain("repeating-linear-gradient");

    await app.reload();
    // Al recargar la web pide renovar la sesión antes de dibujar la aplicación: se le da margen.
    await expect(app.locator("html")).toHaveAttribute("data-fondo", "diagonales", { timeout: 20_000 });
    await elegir(app, "Puntos");
    await expect(app.locator("html")).toHaveAttribute("data-fondo", "puntos");
  });

  test("la tuerca muestra tres botones y cada uno lleva a sus opciones, con flecha para volver", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.getByRole("button", { name: "Configuración de la bandeja" }).click();
    const panel = app.getByRole("dialog", { name: "Configuración de la bandeja" });
    for (const nombre of ["Fondo del chat", "Densidad de la lista"]) {
      await expect(panel.getByRole("button", { name: new RegExp(`^${nombre}`) })).toBeVisible();
    }
    // La lista es de botones, no un desplegable: las opciones no están a la vista hasta entrar.
    await expect(panel.getByRole("radio")).toHaveCount(0);
    await panel.getByRole("button", { name: /^Fondo del chat/ }).click();
    for (const nombre of ["Puntos", "Liso", "Beige", "Verde suave", "Color de la marca", "Ondas", "Cuadrícula", "Diagonales", "Mi imagen", "Color propio"]) {
      await expect(panel.getByRole("button", { name: nombre, exact: true })).toBeVisible();
    }
    await panel.getByRole("button", { name: "Volver" }).click();
    await panel.getByRole("button", { name: /^Densidad de la lista/ }).click();
    await expect(panel.getByRole("radio")).toHaveCount(3);
    await app.keyboard.press("Escape");
    // Al volver a abrir, arranca otra vez en la lista de botones.
    await app.getByRole("button", { name: "Configuración de la bandeja" }).click();
    await expect(panel.getByRole("button", { name: /^Fondo del chat/ })).toBeVisible();
    await app.keyboard.press("Escape");
  });

  test("con una imagen propia, «Quitar» se lee entero y la quita", async ({ app }) => {
    test.skip(esMovil(app), "Basta con comprobarlo en escritorio");
    await abrir(app, "/bandeja?vista=todas");
    const panel = await abrirPanel(app, "Fondo del chat");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    await app.locator('input[type="file"][aria-label="Subir imagen de fondo"]').setInputFiles({ name: "fondo.png", mimeType: "image/png", buffer: png });
    const quitar = panel.getByRole("button", { name: "Quitar mi imagen" });
    await expect(quitar).toBeVisible();
    await expect(quitar).toHaveText("Quitar");
    const caja = (await quitar.boundingBox())!;
    const marco = (await panel.boundingBox())!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(marco.x + marco.width);
    await quitar.click();
    await expect(panel.getByRole("button", { name: "Quitar mi imagen" })).toHaveCount(0);
    await app.keyboard.press("Escape");
  });

  test("un color propio pinta el fondo del chat y se recuerda al recargar", async ({ app }) => {
    test.skip(esMovil(app), "En el celular la lista y el chat son pantallas separadas");
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(app.locator("div.chat-pattern").first()).toBeVisible();
    const panel = await abrirPanel(app, "Fondo del chat");
    await panel.getByLabel("Código del color de fondo").fill("#336699");
    await expect(app.locator("html")).toHaveAttribute("data-fondo", "color");
    await expect.poll(() => colorDelChat(app)).toBe("rgb(51, 102, 153)");
    await expect.poll(() => imagenDelChat(app)).toBe("none");
    await app.reload();
    await expect(app.locator("html")).toHaveAttribute("data-fondo", "color", { timeout: 20_000 });
    await expect.poll(() => colorDelChat(app)).toBe("rgb(51, 102, 153)");
    await elegir(app, "Puntos");
  });

  test("un código de color que no vale no cambia el fondo", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const antes = await app.locator("html").getAttribute("data-fondo");
    const panel = await abrirPanel(app, "Fondo del chat");
    await panel.getByLabel("Código del color de fondo").fill("#12");
    await expect(app.locator("html")).toHaveAttribute("data-fondo", antes ?? "beige");
  });

  test("sin ningún chat abierto no se pinta el fondo del chat: solo se ve dentro de una conversación", async ({ app }) => {
    test.skip(esMovil(app), "En el celular no hay pantalla vacía");
    await abrir(app, "/bandeja");
    await expect(app.getByText("Elige una conversación")).toBeVisible();
    await expect(app.locator("div.chat-pattern")).toHaveCount(0);
  });
});
