import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Las imágenes y stickers que llegan por WhatsApp se ven en la burbuja. La API se simula para controlar qué archivos hay:
 * uno que carga, un sticker, una imagen que WhatsApp ya no tiene y una imagen vieja (de antes de guardar el archivo).
 */
function mensaje(n: number, extra: Record<string, unknown>) {
  return {
    id: `f${n}`,
    conversationId: "x",
    direction: "INBOUND",
    senderType: "CONTACT",
    senderUserId: null,
    type: "IMAGE",
    body: null,
    mediaUrl: null,
    payload: null,
    templateName: null,
    status: "RECEIVED",
    error: null,
    aiModel: null,
    createdAt: new Date(Date.UTC(2026, 10, 1, 8, n)).toISOString(),
    reactions: [],
    attachment: null,
    ...extra,
  };
}
const ADJUNTO = (id: string) => ({ id, kind: "IMAGE", mimeType: "image/png", fileName: null });

const HISTORIAL = [
  mensaje(1, { type: "TEXT", body: "Mira lo que te mando" }),
  mensaje(2, { body: "Foto del local", attachment: ADJUNTO("a2") }),
  mensaje(3, { payload: { kind: "sticker" }, attachment: ADJUNTO("a3") }),
  mensaje(4, { body: "Esta ya expiró", attachment: ADJUNTO("a4") }),
  mensaje(5, { body: "Foto de hace meses" }),
];

// PNG de 2×2 píxeles, para comprobar que el navegador la decodifica de verdad.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAr7M4HYAAAAASUVORK5CYII=", "base64");

async function abrirConArchivos(page: Page, pedidos: string[]) {
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: HISTORIAL });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages\/f\d+\/media$/, async (route) => {
    const id = route.request().url().match(/messages\/(f\d+)\/media/)![1];
    pedidos.push(id);
    if (id === "f4") return route.fulfill({ status: 404, json: { message: "El archivo ya no está disponible en WhatsApp" } });
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByText("Mira lo que te mando")).toBeVisible();
}

test.describe("Imágenes y stickers recibidos", () => {
  test("la imagen se ve de verdad, con su texto", async ({ app }) => {
    await abrirConArchivos(app, []);
    const imagen = app.getByRole("img", { name: "Foto del local" });
    await expect(imagen).toBeVisible();
    await expect.poll(() => imagen.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    await expect(app.getByText("Foto del local", { exact: true })).toBeVisible();
  });

  test("el sticker se ve como imagen, sin texto", async ({ app }) => {
    await abrirConArchivos(app, []);
    const sticker = app.getByRole("img", { name: "Sticker" });
    await expect(sticker).toBeVisible();
    await expect.poll(() => sticker.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  });

  test("si WhatsApp ya no tiene el archivo, lo dice y el resto sigue funcionando", async ({ app }) => {
    await abrirConArchivos(app, []);
    await expect(app.getByText("El archivo ya no está disponible en WhatsApp. Se ve en WhatsApp.")).toBeVisible();
    await expect(app.getByText("Esta ya expiró")).toBeVisible();
  });

  test("una imagen de antes de guardar el archivo conserva el aviso y no pide nada", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConArchivos(app, pedidos);
    await expect(app.getByText("📷 Imagen · todavía no se muestra aquí")).toBeVisible();
    await expect(app.getByText("Foto de hace meses")).toBeVisible();
    await expect.poll(() => pedidos.sort()).toEqual(["f2", "f3", "f4"]);
  });

  test("tocar la imagen la abre a pantalla completa y se cierra con Escape o con la X", async ({ app }) => {
    await abrirConArchivos(app, []);
    const ampliada = app.getByRole("dialog", { name: "Imagen ampliada" });
    await app.getByRole("img", { name: "Foto del local" }).click();
    await expect(ampliada).toBeVisible();
    await expect(ampliada.getByRole("img", { name: "Foto del local" })).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(ampliada).toHaveCount(0);

    await app.getByRole("img", { name: "Foto del local" }).click();
    await app.getByRole("button", { name: "Cerrar la imagen" }).click();
    await expect(ampliada).toHaveCount(0);
  });
});
