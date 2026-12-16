import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Quién escribió cada burbuja se distingue por color (IA azul, asesor verde, cliente blanco) y por el nombre de arriba;
 * las notas del sistema tienen su propio color y las notas se pueden ocultar; «Añadir a mis stickers» guarda el sticker del chat.
 * La API de mensajes se simula para controlar qué hay en el chat.
 */
const AHORA = Date.now();
const base = { conversationId: "x", senderUserId: null, mediaUrl: null, payload: null, templateName: null, error: null, aiModel: null, reactions: [], attachment: null };
const MENSAJES = [
  { ...base, id: "m1", direction: "INBOUND", senderType: "CONTACT", type: "TEXT", body: "Hola, quiero precios", status: "RECEIVED", createdAt: new Date(AHORA - 60_000 * 9).toISOString() },
  { ...base, id: "m2", direction: "OUTBOUND", senderType: "AI", type: "TEXT", body: "Claro, te cuento los planes", status: "SENT", createdAt: new Date(AHORA - 60_000 * 8).toISOString() },
  { ...base, id: "m3", direction: "OUTBOUND", senderType: "USER", senderUserId: "u1", senderName: "Laura Martínez", type: "TEXT", body: "Yo te ayudo con el pago", status: "SENT", createdAt: new Date(AHORA - 60_000 * 7).toISOString() },
  { ...base, id: "n1", direction: "OUTBOUND", senderType: "USER", senderUserId: "u1", senderName: "Laura Martínez", type: "NOTE", body: "Cliente interesado en el plan alto", status: "SENT", createdAt: new Date(AHORA - 60_000 * 6).toISOString() },
  { ...base, id: "n2", direction: "OUTBOUND", senderType: "SYSTEM", type: "NOTE", body: "Laura Martínez desactivó a Redzy en este chat.", status: "SENT", createdAt: new Date(AHORA - 60_000 * 5).toISOString() },
  { ...base, id: "s1", direction: "INBOUND", senderType: "CONTACT", type: "IMAGE", body: null, status: "RECEIVED", payload: { kind: "sticker" }, attachment: { id: "a-s1", kind: "IMAGE", mimeType: "image/webp", fileName: null }, createdAt: new Date(AHORA - 60_000 * 4).toISOString() },
];
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function abrirChat(page: Page) {
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: MENSAJES }) : route.fallback()));
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages\/s1\/media$/, (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
  await expect(page.getByText("Hola, quiero precios")).toBeVisible();
}
const burbuja = (page: Page, texto: string) => page.locator("div.group\\/burbuja").filter({ hasText: texto });
const fondo = (l: ReturnType<typeof burbuja>) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
const color = (l: ReturnType<typeof burbuja>) => l.evaluate((el) => getComputedStyle(el).color);

test.describe("Colores de las burbujas, nombres y notas", () => {
  test("la IA, el asesor y el cliente tienen cada uno su color de burbuja y de nombre, y el cliente lleva su nombre arriba", async ({ app }) => {
    await abrirChat(app);
    const cliente = burbuja(app, "Hola, quiero precios");
    const ia = burbuja(app, "Claro, te cuento los planes");
    const asesor = burbuja(app, "Yo te ayudo con el pago");
    const fondos = [await fondo(cliente), await fondo(ia), await fondo(asesor)];
    expect(new Set(fondos).size).toBe(3);
    // Los nombres de arriba: cada uno de un color.
    await expect(cliente.getByText("Visitante web", { exact: true })).toBeVisible();
    await expect(ia.getByText("Redzy", { exact: true })).toBeVisible();
    await expect(asesor.getByText("Laura Martínez", { exact: true })).toBeVisible();
    const nombres = [await color(cliente.getByText("Visitante web", { exact: true }).locator("..")), await color(ia.getByText("Redzy", { exact: true }).locator("..")), await color(asesor.getByText("Laura Martínez", { exact: true }).locator(".."))];
    expect(new Set(nombres).size).toBe(3);
    // La IA, azul: más azul que rojo.
    const [r, , b] = nombres[1]!.match(/[0-9.]+/g)!.map(Number);
    expect(b! > r!).toBe(true);
  });

  test("las notas del sistema tienen un color distinto al de las notas internas", async ({ app }) => {
    await abrirChat(app);
    const interna = app.locator("div.mx-auto").filter({ hasText: "Nota interna · Laura Martínez" });
    const sistema = app.locator("div.mx-auto").filter({ hasText: "Nota del sistema" });
    await expect(interna).toBeVisible();
    await expect(sistema).toBeVisible();
    expect(await fondo(interna)).not.toBe(await fondo(sistema));
  });

  test("«Ocultar notas», a la izquierda de «Plantillas», despliega dos casillas que se pueden marcar a la vez", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) < 640, "En el celular «Ocultar notas» está en el menú ⋮ del encabezado");
    await abrirChat(app);
    await expect(app.getByText("Cliente interesado en el plan alto")).toBeVisible();
    await expect(app.getByText("desactivó a Redzy en este chat")).toBeVisible();

    const boton = app.getByRole("button", { name: "Ocultar notas", exact: true });
    // Está en la barra de la caja de respuesta, junto a «Sugerir» (y a la izquierda de «Plantillas» cuando esta se ofrece).
    const sugerir = app.getByRole("button", { name: /Sugerir/ });
    expect((await boton.boundingBox())!.x).toBeLessThan((await sugerir.boundingBox())!.x);
    await boton.click();
    const asesores = app.getByRole("checkbox", { name: "Ocultar notas de asesores" });
    const sistema = app.getByRole("checkbox", { name: "Ocultar notas del sistema" });
    await asesores.click();
    await expect(app.getByText("Cliente interesado en el plan alto")).toHaveCount(0);
    await expect(app.getByText("desactivó a Redzy en este chat")).toBeVisible();
    await expect(burbuja(app, "Yo te ayudo con el pago")).toBeVisible();

    // Las dos a la vez: el desplegable sigue abierto.
    await sistema.click();
    await expect(asesores).toHaveAttribute("aria-checked", "true");
    await expect(sistema).toHaveAttribute("aria-checked", "true");
    await expect(app.getByText("desactivó a Redzy en este chat")).toHaveCount(0);

    // Se recuerda al recargar y se vuelven a mostrar al desmarcar.
    await app.reload();
    await expect(app.getByText("Hola, quiero precios")).toBeVisible();
    await expect(app.getByText("Cliente interesado en el plan alto")).toHaveCount(0);
    await boton.click();
    await asesores.click();
    await sistema.click();
    await expect(app.getByText("Cliente interesado en el plan alto")).toBeVisible();
    await expect(app.getByText("desactivó a Redzy en este chat")).toBeVisible();
  });

  test("un sticker del chat se añade a mis stickers desde el menú del mensaje", async ({ app }) => {
    const pedidos: unknown[] = [];
    await app.route(/\/api\/stickers\/from-message$/, (route) => {
      pedidos.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: { id: "s-nuevo", fileName: "sticker-s1.webp", sizeBytes: 9, createdAt: new Date().toISOString(), yaEstaba: false } });
    });
    await abrirChat(app);
    const sticker = app.locator("div.group\\/burbuja").filter({ has: app.locator("img") }).last();
    await sticker.hover();
    await sticker.getByRole("button", { name: "Acciones del mensaje" }).click();
    await app.getByRole("button", { name: "Añadir a mis stickers" }).click();
    await expect(app.getByText("Sticker añadido a tus stickers")).toBeVisible();
    expect(pedidos).toHaveLength(1);
    expect((pedidos[0] as { messageId: string }).messageId).toBe("s1");
  });

  test("un mensaje de texto no ofrece añadir a stickers", async ({ app }) => {
    await abrirChat(app);
    const texto = burbuja(app, "Hola, quiero precios");
    await texto.hover();
    // Con la ventana cerrada un mensaje de texto ni siquiera tiene menú; si lo tiene, no ofrece stickers.
    const menu = texto.getByRole("button", { name: "Acciones del mensaje" });
    if (await menu.count()) await menu.click();
    await expect(app.getByRole("button", { name: "Añadir a mis stickers" })).toHaveCount(0);
  });
});

test.describe("Fondo del chat por defecto", () => {
  test("arranca en beige", async ({ app }) => {
    await abrirChat(app);
    await expect(app.locator("html")).toHaveAttribute("data-fondo", "beige");
  });
});

test.describe("Punta de la burbuja", () => {
  const msg = (id: string, minutos: number, extra: Record<string, unknown>) => ({ ...base, id, type: "TEXT", status: "SENT", createdAt: new Date(AHORA - 60_000 * minutos).toISOString(), ...extra });
  const cliente = (id: string, minutos: number, body: string) => msg(id, minutos, { direction: "INBOUND", senderType: "CONTACT", status: "RECEIVED", body });
  const asesor = (id: string, minutos: number, body: string) => msg(id, minutos, { direction: "OUTBOUND", senderType: "USER", senderUserId: "u1", senderName: "Laura Martínez", body });
  const RACHAS = [cliente("p1", 9, "Cliente uno"), cliente("p2", 8, "Cliente dos"), cliente("p3", 7, "Cliente tres"), asesor("p4", 6, "Asesor uno"), asesor("p5", 5, "Asesor dos"), cliente("p6", 4, "Cliente cuatro")];
  const tienePunta = (l: ReturnType<typeof burbuja>) => l.evaluate((el) => getComputedStyle(el, "::before").content !== "none");

  test("solo el primer mensaje de una racha del mismo autor lleva punta; cuando el otro habla, vuelve a salir", async ({ app }) => {
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: RACHAS }) : route.fallback()));
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
    await expect(app.getByText("Cliente cuatro")).toBeVisible();
    const esperado: [string, boolean][] = [["Cliente uno", true], ["Cliente dos", false], ["Cliente tres", false], ["Asesor uno", true], ["Asesor dos", false], ["Cliente cuatro", true]];
    for (const [texto, punta] of esperado) expect(await tienePunta(burbuja(app, texto)), texto).toBe(punta);
  });
});
