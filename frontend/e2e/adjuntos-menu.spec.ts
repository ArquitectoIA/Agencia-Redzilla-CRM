import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Mejoras de la bandeja sobre adjuntos: el clip separa foto/video, audio y documento; lo que envía el equipo se ve en el
 * chat; la grabación se puede pausar y enviar de un toque. El servidor se simula; no se manda nada a WhatsApp.
 */
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["microphone"],
});

const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const clip = (page: Page) => page.getByRole("button", { name: "Adjuntar un archivo" });
const tarjeta = (page: Page) => page.getByTestId("adjunto-pendiente");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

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

async function abrirChat(page: Page) {
  await permitirEscribir(page);
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
}

function saliente(id: string, tipo: string, adjunto: { mimeType: string; fileName: string }, extra: Record<string, unknown> = {}) {
  return {
    id,
    conversationId: "x",
    direction: "OUTBOUND",
    senderType: "USER",
    senderUserId: "u",
    type: tipo,
    body: null,
    mediaUrl: null,
    templateName: null,
    status: "DELIVERED",
    error: null,
    aiModel: null,
    createdAt: new Date().toISOString(),
    attachment: { id: `att-${id}`, kind: tipo, ...adjunto },
    ...extra,
  };
}

test.describe("El clip separa foto o video, audio y documento", () => {
  test("ofrece las tres opciones", async ({ app }) => {
    await abrirChat(app);
    await clip(app).click();
    await expect(app.getByRole("menuitem", { name: /Foto o video/ })).toBeVisible();
    await expect(app.getByRole("menuitem", { name: /Audio/ })).toBeVisible();
    await expect(app.getByRole("menuitem", { name: /Documento/ })).toBeVisible();
  });

  test("cada opción abre el selector filtrado a lo suyo", async ({ app }) => {
    await abrirChat(app);
    const aceptados = async (opcion: RegExp) => {
      await clip(app).click();
      const [selector] = await Promise.all([app.waitForEvent("filechooser"), app.getByRole("menuitem", { name: opcion }).click()]);
      return selector.element().getAttribute("accept");
    };
    const multimedia = await aceptados(/Foto o video/);
    expect(multimedia).toContain("image/png");
    expect(multimedia).toContain("video/mp4");
    expect(multimedia).not.toContain("application/pdf");
    expect(multimedia).not.toContain("audio/");
    const audio = await aceptados(/Audio/);
    expect(audio).toContain("audio/mpeg");
    expect(audio).not.toContain("image/");
    const documento = await aceptados(/Documento/);
    expect(documento).toContain("application/pdf");
    expect(documento).not.toContain("image/");
  });

  test("un documento elegido en «Audio» se rechaza con una explicación", async ({ app }) => {
    await abrirChat(app);
    await clip(app).click();
    const [selector] = await Promise.all([app.waitForEvent("filechooser"), app.getByRole("menuitem", { name: /Audio/ }).click()]);
    await selector.setFiles({ name: "catalogo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") });
    await expect(app.getByText(/Elegiste audio, pero ese archivo es un documento/)).toBeVisible();
    await expect(tarjeta(app)).toHaveCount(0);
  });

  test("una foto elegida en «Foto o video» queda lista para enviar", async ({ app }) => {
    await abrirChat(app);
    await clip(app).click();
    const [selector] = await Promise.all([app.waitForEvent("filechooser"), app.getByRole("menuitem", { name: /Foto o video/ }).click()]);
    await selector.setFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await expect(tarjeta(app).getByText("foto.png")).toBeVisible();
  });

  test("un audio adjuntado se envía como audio, no como nota de voz", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, (route) => {
      pedido = route.request();
      return route.fulfill({ status: 201, json: saliente("a1", "AUDIO", { mimeType: "audio/mpeg", fileName: "saludo.mp3" }) });
    });
    await abrirChat(app);
    await clip(app).click();
    const [selector] = await Promise.all([app.waitForEvent("filechooser"), app.getByRole("menuitem", { name: /Audio/ }).click()]);
    await selector.setFiles({ name: "saludo.mp3", mimeType: "audio/mpeg", buffer: Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0, 1, 2]) });
    await app.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(tarjeta(app)).toHaveCount(0);
    expect(pedido).toBeTruthy();
    expect(pedido!.headers()["content-type"]).toBe("audio/mpeg");
    expect(pedido!.headers()["x-voice-note"]).toBeUndefined();
  });
});

test.describe("Lo que envía el equipo se ve en el chat", () => {
  test("una foto, un audio y un documento enviados desde el CRM se muestran, no el aviso «se ve en WhatsApp»", async ({ app }) => {
    const mensajes = [
      saliente("m-img", "IMAGE", { mimeType: "image/png", fileName: "foto.png" }),
      saliente("m-aud", "AUDIO", { mimeType: "audio/ogg", fileName: "nota-de-voz.ogg" }),
      saliente("m-doc", "DOCUMENT", { mimeType: "application/pdf", fileName: "precios.pdf" }),
    ];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: mensajes }) : route.fallback()));
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages\/m-img\/media$/, (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));
    await abrirChat(app);
    await expect(app.getByRole("img", { name: "Imagen" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Reproducir audio" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Descargar precios.pdf" })).toBeVisible();
    await expect(app.getByText(/todavía no se muestra aquí/)).toHaveCount(0);
  });
});

test.describe("Grabar con pausa", () => {
  test("al pausar el contador se detiene, y al seguir continúa", async ({ app }) => {
    await abrirChat(app);
    await app.getByRole("button", { name: "Grabar una nota de voz" }).click();
    await expect(app.getByTestId("grabando-voz")).toBeVisible();
    await app.waitForTimeout(1300);
    await app.getByRole("button", { name: "Pausar la grabación" }).click();
    await expect(app.getByText("en pausa")).toBeVisible();
    const temporizador = app.getByRole("timer", { name: "Tiempo grabado" });
    const alPausar = await temporizador.innerText();
    await app.waitForTimeout(1500);
    expect(await temporizador.innerText()).toBe(alPausar);
    await app.getByRole("button", { name: "Seguir grabando" }).click();
    await expect(app.getByRole("button", { name: "Pausar la grabación" })).toBeVisible();
    await expect.poll(() => temporizador.innerText()).not.toBe(alPausar);
  });

  test("«Enviar ahora» termina y envía la nota de voz de un toque, también estando en pausa", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, (route) => {
      pedido = route.request();
      return route.fulfill({ status: 201, json: saliente("v1", "AUDIO", { mimeType: "audio/ogg", fileName: "nota-de-voz.ogg" }) });
    });
    await abrirChat(app);
    await app.getByRole("button", { name: "Grabar una nota de voz" }).click();
    await expect(app.getByTestId("grabando-voz")).toBeVisible();
    await app.waitForTimeout(1500);
    await app.getByRole("button", { name: "Pausar la grabación" }).click();
    await app.getByRole("button", { name: "Enviar ahora" }).click();
    await expect(app.getByTestId("grabando-voz")).toHaveCount(0);
    await expect(app.getByTestId("voz-lista")).toHaveCount(0);
    await expect(caja(app)).toBeVisible();
    expect(pedido).toBeTruthy();
    expect(pedido!.headers()["x-voice-note"]).toBe("1");
    expect(pedido!.postDataBuffer()!.byteLength).toBeGreaterThan(500);
  });

  test("la grabación terminada se puede escuchar con pausa y enviar", async ({ app }) => {
    await abrirChat(app);
    await app.getByRole("button", { name: "Grabar una nota de voz" }).click();
    await app.waitForTimeout(1400);
    await app.getByRole("button", { name: "Terminar la grabación" }).click();
    await expect(app.getByTestId("voz-lista")).toBeVisible();
    // El reproductor del navegador trae reproducir y pausar; el envío queda a un toque.
    await expect(app.getByLabel("Escuchar la grabación")).toBeVisible();
    await expect(app.getByRole("button", { name: "Enviar la nota de voz" })).toBeEnabled();
  });
});
