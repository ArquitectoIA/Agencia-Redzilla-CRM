import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Stickers en el selector de emojis: pestaña propia, ayuda clara de que deben ser WebP, subir, enviar y borrar.
 * El servidor de stickers se simula; no se manda nada a WhatsApp.
 */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const botonEmojis = (page: Page) => page.getByRole("button", { name: "Emojis y stickers" });
const pestanaStickers = (page: Page) => page.getByRole("tab", { name: "Stickers" });

// WebP de 1×1 píxel: el contenido real de una imagen mínima.
const WEBP = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");

const STICKERS = [
  { id: "s-gato", fileName: "gato.webp", sizeBytes: 20480, createdAt: "2026-12-03T10:00:00.000Z" },
  { id: "s-baile", fileName: "baile.webp", sizeBytes: 40960, createdAt: "2026-12-02T10:00:00.000Z" },
];

async function permitirEscribir(page: Page) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: null, isOpen: true };
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró con una petición en vuelo (fin de la prueba).
    }
  });
}

async function abrirChat(page: Page, stickers: unknown[] = STICKERS) {
  await permitirEscribir(page);
  await page.route(/\/api\/stickers$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: stickers }) : route.fallback()));
  await page.route(/\/api\/stickers\/[a-z-]+\/file$/, (route) => route.fulfill({ status: 200, contentType: "image/webp", body: WEBP }));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
}

async function abrirStickers(page: Page) {
  await botonEmojis(page).click();
  await pestanaStickers(page).click();
  await expect(page.getByTestId("panel-de-stickers")).toBeVisible();
}

function mensajeSticker(id = "m-sticker") {
  return {
    id,
    conversationId: "x",
    direction: "OUTBOUND",
    senderType: "USER",
    senderUserId: "u",
    type: "IMAGE",
    body: null,
    mediaUrl: null,
    payload: { kind: "sticker" },
    templateName: null,
    status: "SENT",
    error: null,
    aiModel: null,
    createdAt: new Date().toISOString(),
    attachment: { id: "att-st", kind: "IMAGE", mimeType: "image/webp", fileName: "gato.webp" },
  };
}

test.describe("Stickers en el selector de emojis", () => {
  test("el selector trae las pestañas Emojis y Stickers, y los emojis siguen funcionando", async ({ app }) => {
    await abrirChat(app);
    await botonEmojis(app).click();
    await expect(app.getByRole("tab", { name: "Emojis" })).toHaveAttribute("aria-selected", "true");
    await expect(pestanaStickers(app)).toBeVisible();
    await app.getByRole("option").first().click();
    await expect(caja(app)).not.toHaveValue("");
  });

  test("la pestaña de stickers deja claro que deben ser WebP, con sus límites", async ({ app }) => {
    await abrirChat(app);
    await abrirStickers(app);
    const ayuda = app.getByTestId("ayuda-stickers");
    await expect(ayuda).toContainText("WebP (.webp)");
    await expect(ayuda).toContainText("100 KB");
    await expect(ayuda).toContainText("512 × 512");
    await expect(ayuda).toContainText("500 KB");
    await expect(ayuda).toContainText("PNG o JPG");
    await expect(app.getByRole("button", { name: "Subir un sticker WebP" })).toBeVisible();
  });

  test("sin stickers lo dice y ofrece subir el primero", async ({ app }) => {
    await abrirChat(app, []);
    await abrirStickers(app);
    await expect(app.getByTestId("stickers-vacio")).toBeVisible();
    await expect(app.getByRole("button", { name: "Subir un sticker WebP" })).toBeVisible();
  });

  test("muestra las miniaturas de los stickers guardados", async ({ app }) => {
    await abrirChat(app);
    await abrirStickers(app);
    await expect(app.getByRole("button", { name: "Enviar el sticker gato.webp" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Enviar el sticker baile.webp" })).toBeVisible();
    await expect(app.getByRole("img", { name: "gato.webp" })).toBeVisible();
  });

  test("tocar un sticker lo envía por su identificador, sin texto, y cierra el selector", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/sticker-messages$/, (route) => {
      pedido = route.request();
      return route.fulfill({ status: 201, json: mensajeSticker() });
    });
    await abrirChat(app);
    await abrirStickers(app);
    await app.getByRole("button", { name: "Enviar el sticker gato.webp" }).click();
    await expect(app.getByTestId("panel-de-stickers")).toHaveCount(0);
    expect(pedido).toBeTruthy();
    const cuerpo = pedido!.postDataJSON();
    expect(cuerpo.stickerId).toBe("s-gato");
    expect(cuerpo.clientId.length).toBeGreaterThanOrEqual(8);
    expect(cuerpo.caption).toBeUndefined();
  });

  test("si falla el envío avisa, el selector se queda y el reintento usa el mismo identificador", async ({ app }) => {
    const ids: string[] = [];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/sticker-messages$/, (route) => {
      ids.push(route.request().postDataJSON().clientId);
      if (ids.length === 1) return route.fulfill({ status: 404, json: { message: "Ese sticker ya no existe" } });
      return route.fulfill({ status: 201, json: mensajeSticker() });
    });
    await abrirChat(app);
    await abrirStickers(app);
    await app.getByRole("button", { name: "Enviar el sticker gato.webp" }).click();
    await expect(app.getByText("Ese sticker ya no existe")).toBeVisible();
    await expect(app.getByTestId("panel-de-stickers")).toBeVisible();
    await app.getByRole("button", { name: "Enviar el sticker gato.webp" }).click();
    await expect(app.getByTestId("panel-de-stickers")).toHaveCount(0);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  test("subir un WebP lo guarda con su tipo y su nombre, sin enviarlo a nadie", async ({ app }) => {
    let subida: Request | undefined;
    let envios = 0;
    await app.route(/\/api\/stickers$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subida = route.request();
      return route.fulfill({ status: 201, json: { id: "s-nuevo", fileName: "nuevo.webp", sizeBytes: WEBP.byteLength, createdAt: new Date().toISOString() } });
    });
    await app.route(/\/api\/conversations\/[a-z0-9]+\/sticker-messages$/, (route) => {
      envios += 1;
      return route.fulfill({ status: 201, json: mensajeSticker() });
    });
    await abrirChat(app);
    await abrirStickers(app);
    await app.getByLabel("Elegir un sticker WebP").setInputFiles({ name: "nuevo.webp", mimeType: "image/webp", buffer: WEBP });
    await expect(app.getByText("Sticker guardado")).toBeVisible();
    expect(subida!.headers()["content-type"]).toBe("image/webp");
    expect(decodeURIComponent(subida!.headers()["x-file-name"])).toBe("nuevo.webp");
    expect(subida!.postDataBuffer()?.equals(WEBP)).toBe(true);
    expect(envios).toBe(0);
  });

  test("un archivo que no es WebP se rechaza en la pantalla con la explicación y no se sube", async ({ app }) => {
    let subidas = 0;
    await app.route(/\/api\/stickers$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subidas += 1;
      return route.fulfill({ status: 201, json: STICKERS[0] });
    });
    await abrirChat(app);
    await abrirStickers(app);
    await app.getByLabel("Elegir un sticker WebP").setInputFiles({ name: "perro.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]) });
    await expect(app.getByText(/«perro.png» no es WebP/)).toBeVisible();
    await expect(app.getByText(/Convierte tu imagen a WebP/)).toBeVisible();
    expect(subidas).toBe(0);
  });

  test("un WebP demasiado pesado se rechaza antes de subirlo", async ({ app }) => {
    await abrirChat(app);
    await abrirStickers(app);
    await app.getByLabel("Elegir un sticker WebP").setInputFiles({ name: "enorme.webp", mimeType: "image/webp", buffer: Buffer.alloc(600 * 1024, 1) });
    await expect(app.getByText(/pesa demasiado: un sticker puede pesar hasta 500 KB/)).toBeVisible();
  });

  test("quien gestiona el equipo borra un sticker", async ({ app }) => {
    let borrado: string | undefined;
    await app.route(/\/api\/stickers\/[a-z-]+$/, (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      borrado = route.request().url();
      return route.fulfill({ json: { ok: true } });
    });
    await abrirChat(app);
    await abrirStickers(app);
    await app.getByRole("button", { name: "Borrar el sticker baile.webp" }).click();
    await expect.poll(() => borrado).toMatch(/\/api\/stickers\/s-baile$/);
  });

  test("un sticker enviado desde el CRM se ve como sticker en el chat, no como aviso", async ({ app }) => {
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: [mensajeSticker()] }) : route.fallback()));
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages\/m-sticker\/media$/, (route) => route.fulfill({ status: 200, contentType: "image/webp", body: WEBP }));
    await abrirChat(app);
    await expect(app.getByRole("img", { name: "Sticker" })).toBeVisible();
    await expect(app.getByText(/todavía no se muestra aquí/)).toHaveCount(0);
  });

  test("en una nota interna el selector es solo de emojis", async ({ app }) => {
    await abrirChat(app);
    await app.getByRole("button", { name: "Nota interna" }).click();
    await app.getByRole("button", { name: "Emojis", exact: true }).click();
    await expect(app.getByRole("tab", { name: "Stickers" })).toHaveCount(0);
  });
});

test.describe("Quien solo mira no envía stickers", () => {
  test.use({ rol: "observador" });
  test("no hay caja ni selector", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await expect(app.getByText("Tienes acceso de solo lectura.")).toBeVisible();
    await expect(botonEmojis(app)).toHaveCount(0);
  });
});
