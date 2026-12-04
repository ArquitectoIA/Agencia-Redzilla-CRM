import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P1-6 etapa 1 (adjuntar archivos) en pantalla: elegir un archivo, ver su vista previa, enviarlo con su texto y poder
 * cancelarlo. El servidor se simula para no mandar nada a WhatsApp; se comprueba qué se le pide y qué se ve.
 */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const clip = (page: Page) => page.getByRole("button", { name: "Adjuntar un archivo" });
const selector = (page: Page) => page.getByLabel("Elegir un archivo");
const tarjeta = (page: Page) => page.getByTestId("adjunto-pendiente");

// PNG de 1x1 píxel: el contenido real de una imagen mínima.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/**
 * Los datos de la demostración envejecen y la ventana de 24 h de WhatsApp termina cerrándose: sin ella no hay caja para
 * escribir. Se simula abierta; lo que se prueba es el adjuntar, no la ventana.
 */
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
      // La página se cerró con una petición en vuelo (fin de la prueba): no hay nada que simular.
    }
  });
}

async function abrirChat(page: Page) {
  await permitirEscribir(page);
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
}

function mensajeEnviado(tipo: string, extra: Record<string, unknown> = {}) {
  return {
    id: "real-archivo-1",
    conversationId: "x",
    direction: "OUTBOUND",
    senderType: "USER",
    senderUserId: "u",
    type: tipo,
    body: null,
    mediaUrl: null,
    templateName: null,
    status: "SENT",
    error: null,
    aiModel: null,
    createdAt: new Date().toISOString(),
    attachment: { id: "att1", kind: tipo, mimeType: "image/png", fileName: "foto.png" },
    ...extra,
  };
}

test.describe("Adjuntar un archivo", () => {
  test("elegir una imagen muestra su vista previa con nombre y tamaño, y se puede quitar", async ({ app }) => {
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await expect(tarjeta(app)).toBeVisible();
    await expect(tarjeta(app).getByText("foto.png")).toBeVisible();
    await expect(tarjeta(app).locator("img")).toBeVisible();
    await tarjeta(app).getByRole("button", { name: "Quitar el archivo" }).click();
    await expect(tarjeta(app)).toHaveCount(0);
  });

  test("lo envía tal cual, con su nombre, su texto de pie y un identificador de envío", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, async (route) => {
      pedido = route.request();
      await route.fulfill({ status: 201, json: mensajeEnviado("IMAGE", { body: "Mira esto" }) });
    });
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "foto catálogo.png", mimeType: "image/png", buffer: PNG });
    await caja(app).fill("Mira esto");
    await app.getByRole("button", { name: "Enviar", exact: true }).click();

    await expect(tarjeta(app)).toHaveCount(0);
    await expect(caja(app)).toHaveValue("");
    expect(pedido).toBeTruthy();
    const cabeceras = pedido!.headers();
    expect(cabeceras["content-type"]).toBe("image/png");
    expect(decodeURIComponent(cabeceras["x-file-name"])).toBe("foto catálogo.png");
    expect(decodeURIComponent(cabeceras["x-caption"])).toBe("Mira esto");
    expect(cabeceras["x-client-id"].length).toBeGreaterThanOrEqual(8);
    expect(pedido!.postDataBuffer()?.equals(PNG)).toBe(true);
  });

  test("un documento se envía sin texto y no pide nada más", async ({ app }) => {
    let cabeceras: Record<string, string> = {};
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, async (route) => {
      cabeceras = route.request().headers();
      await route.fulfill({ status: 201, json: mensajeEnviado("DOCUMENT", { attachment: { id: "a2", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "catalogo.pdf" } }) });
    });
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "catalogo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") });
    await expect(tarjeta(app).getByText("catalogo.pdf")).toBeVisible();
    await caja(app).press("Enter");
    await expect(tarjeta(app)).toHaveCount(0);
    expect(cabeceras["content-type"]).toBe("application/pdf");
    expect(cabeceras["x-caption"]).toBeUndefined();
  });

  test("un tipo que WhatsApp no acepta se rechaza al elegirlo, con aviso claro", async ({ app }) => {
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "dibujo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
    await expect(app.getByText(/dibujo\.svg.*no se puede enviar por WhatsApp/)).toBeVisible();
    await expect(tarjeta(app)).toHaveCount(0);
  });

  test("una imagen de más de 5 MB se rechaza al elegirla", async ({ app }) => {
    await abrirChat(app);
    const grande = Buffer.alloc(5 * 1024 * 1024 + 1);
    PNG.copy(grande);
    await selector(app).setInputFiles({ name: "enorme.png", mimeType: "image/png", buffer: grande });
    await expect(app.getByText(/enorme\.png.*pesa demasiado.*5 MB/)).toBeVisible();
    await expect(tarjeta(app)).toHaveCount(0);
  });

  test("si el servidor lo rechaza, avisa y el archivo se queda para reintentar", async ({ app }) => {
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, (route) => route.fulfill({ status: 422, json: { message: "WhatsApp rechazó el archivo", code: "X" } }));
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await app.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(app.getByText("WhatsApp rechazó el archivo")).toBeVisible();
    await expect(tarjeta(app)).toBeVisible();
    await expect(app.getByRole("button", { name: "Enviar", exact: true })).toBeEnabled();
  });

  test("mientras se envía se puede cancelar: se corta la subida, el archivo se quita y no aparece ningún mensaje", async ({ app }) => {
    let liberar: () => void = () => undefined;
    const retenido = new Promise<void>((r) => (liberar = r));
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, async (route) => {
      await retenido;
      await route.abort().catch(() => undefined);
    });
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await app.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(tarjeta(app).getByRole("progressbar", { name: "Avance del envío" })).toBeVisible();
    await tarjeta(app).getByRole("button", { name: "Cancelar el envío" }).click();
    await expect(tarjeta(app)).toHaveCount(0);
    await expect(caja(app)).toBeEditable();
    liberar();
    await app.waitForTimeout(300);
    await expect(app.getByText("foto.png")).toHaveCount(0);
  });

  test("el mensaje enviado aparece en la conversación con su texto y su imagen", async ({ app }) => {
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, (route) => route.fulfill({ status: 201, json: mensajeEnviado("IMAGE", { body: "Texto único del archivo" }) }));
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages\/real-archivo-1\/media$/, (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await caja(app).fill("Texto único del archivo");
    await app.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(app.getByText("Texto único del archivo", { exact: true })).toHaveCount(1);
    await expect(app.getByRole("img", { name: "Texto único del archivo" })).toBeVisible();
  });

  test("tras un fallo, reintentar repite el mismo identificador de envío (no se manda dos veces)", async ({ app }) => {
    const ids: string[] = [];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, (route) => {
      ids.push(route.request().headers()["x-client-id"]);
      if (ids.length === 1) return route.fulfill({ status: 500, json: { message: "Algo falló" } });
      return route.fulfill({ status: 201, json: mensajeEnviado("IMAGE") });
    });
    await abrirChat(app);
    await selector(app).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await app.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(app.getByText("Algo falló")).toBeVisible();
    await app.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(tarjeta(app)).toHaveCount(0);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  test("en una nota interna no hay clip: las notas no llevan archivos", async ({ app }) => {
    await abrirChat(app);
    await expect(clip(app)).toBeVisible();
    await app.getByRole("button", { name: "Nota interna" }).click();
    await expect(clip(app)).toHaveCount(0);
  });
});

test.describe("Quien solo mira no adjunta", () => {
  test.use({ rol: "observador" });
  test("no ve el clip", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await expect(app.getByText("Tienes acceso de solo lectura.")).toBeVisible();
    await expect(clip(app)).toHaveCount(0);
  });
});
