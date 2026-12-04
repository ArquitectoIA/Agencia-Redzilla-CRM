import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P1-6 etapa 2 en pantalla: grabar con el micrófono, escuchar y enviar como nota de voz. El micrófono es el falso de
 * Chromium (suena un pitido) y el servidor se simula para no mandar nada a WhatsApp.
 */
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["microphone"],
});

const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const microfono = (page: Page) => page.getByRole("button", { name: "Grabar una nota de voz" });

/** Ver `adjuntar-archivo.spec.ts`: los datos de demostración envejecen y la ventana de 24 h se simula abierta. */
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
  // Se anota cada pista del micrófono que se abre, para comprobar después que todas se cerraron.
  await page.addInitScript(() => {
    const w = window as unknown as { __pistas: MediaStreamTrack[] };
    w.__pistas = [];
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const flujo = await original(c);
      w.__pistas.push(...flujo.getTracks());
      return flujo;
    };
  });
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
}

const pistasAbiertas = (page: Page) => page.evaluate(() => (window as unknown as { __pistas: MediaStreamTrack[] }).__pistas.filter((p) => p.readyState === "live").length);

function mensajeDeVoz() {
  return {
    id: "voz-1",
    conversationId: "x",
    direction: "OUTBOUND",
    senderType: "USER",
    senderUserId: "u",
    type: "AUDIO",
    body: null,
    mediaUrl: null,
    templateName: null,
    status: "SENT",
    error: null,
    aiModel: null,
    createdAt: new Date().toISOString(),
    attachment: { id: "att-voz", kind: "AUDIO", mimeType: "audio/ogg", fileName: "nota-de-voz.ogg" },
  };
}

/** Graba un par de segundos y termina; deja el reproductor a la vista. */
async function grabarYTerminar(page: Page, segundos = 1.3) {
  await microfono(page).click();
  await expect(page.getByTestId("grabando-voz")).toBeVisible();
  await page.waitForTimeout(segundos * 1000);
  await page.getByRole("button", { name: "Terminar la grabación" }).click();
  await expect(page.getByTestId("voz-lista")).toBeVisible();
}

test.describe("Grabar una nota de voz", () => {
  test("graba, se puede escuchar, y se envía marcada como nota de voz con el audio real", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, async (route) => {
      pedido = route.request();
      await route.fulfill({ status: 201, json: mensajeDeVoz() });
    });
    await abrirChat(app);
    await microfono(app).click();
    await expect(app.getByTestId("grabando-voz")).toBeVisible();
    await expect(app.getByRole("timer", { name: "Tiempo grabado" })).toBeVisible();
    expect(await pistasAbiertas(app)).toBeGreaterThan(0);
    await app.waitForTimeout(1400);
    await app.getByRole("button", { name: "Terminar la grabación" }).click();

    await expect(app.getByTestId("voz-lista")).toBeVisible();
    await expect(app.getByLabel("Escuchar la grabación")).toBeVisible();
    // Al terminar de grabar, el micrófono se suelta (se apaga el indicador del navegador).
    expect(await pistasAbiertas(app)).toBe(0);

    await app.getByRole("button", { name: "Enviar la nota de voz" }).click();
    await expect(app.getByTestId("voz-lista")).toHaveCount(0);
    await expect(caja(app)).toBeVisible();
    expect(pedido).toBeTruthy();
    const cabeceras = pedido!.headers();
    expect(cabeceras["x-voice-note"]).toBe("1");
    expect(cabeceras["content-type"]).toMatch(/^audio\/(webm|ogg|mp4)/);
    expect(decodeURIComponent(cabeceras["x-file-name"])).toMatch(/^nota-de-voz\.(webm|ogg|m4a)$/);
    expect(cabeceras["x-client-id"].length).toBeGreaterThanOrEqual(8);
    expect(cabeceras["x-caption"]).toBeUndefined();
    expect(pedido!.postDataBuffer()!.byteLength).toBeGreaterThan(500);
  });

  test("descartar tira la grabación: no se envía nada y el micrófono se suelta", async ({ app }) => {
    let pedidos = 0;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, (route) => {
      pedidos += 1;
      return route.fulfill({ status: 201, json: mensajeDeVoz() });
    });
    await abrirChat(app);
    await grabarYTerminar(app);
    await app.getByRole("button", { name: "Descartar la grabación" }).click();
    await expect(app.getByTestId("voz-lista")).toHaveCount(0);
    await expect(caja(app)).toBeVisible();
    expect(pedidos).toBe(0);
    expect(await pistasAbiertas(app)).toBe(0);
  });

  test("descartar mientras graba también corta el micrófono y no deja nada", async ({ app }) => {
    await abrirChat(app);
    await microfono(app).click();
    await expect(app.getByTestId("grabando-voz")).toBeVisible();
    await app.getByRole("button", { name: "Descartar la grabación" }).click();
    await expect(app.getByTestId("grabando-voz")).toHaveCount(0);
    await expect(app.getByTestId("voz-lista")).toHaveCount(0);
    await expect(caja(app)).toBeVisible();
    expect(await pistasAbiertas(app)).toBe(0);
  });

  test("una grabación de menos de 1 segundo se descarta con un aviso", async ({ app }) => {
    await abrirChat(app);
    await microfono(app).click();
    await expect(app.getByTestId("grabando-voz")).toBeVisible();
    await app.getByRole("button", { name: "Terminar la grabación" }).click();
    await expect(app.getByText(/La grabación fue muy corta/)).toBeVisible();
    await expect(app.getByTestId("voz-lista")).toHaveCount(0);
    await expect(caja(app)).toBeVisible();
  });

  test("sin permiso del micrófono avisa con claridad y la caja sigue funcionando", async ({ app }) => {
    await app.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denegado", "NotAllowedError"));
    });
    await abrirChat(app);
    await microfono(app).click();
    await expect(app.getByText(/no diste permiso/)).toBeVisible();
    await expect(app.getByTestId("grabando-voz")).toHaveCount(0);
    await expect(caja(app)).toBeEditable();
  });

  test("si el servidor rechaza el envío, avisa y la grabación se queda para reintentar con el mismo identificador", async ({ app }) => {
    const ids: string[] = [];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, (route) => {
      ids.push(route.request().headers()["x-client-id"]);
      if (ids.length === 1) return route.fulfill({ status: 503, json: { message: "Este servidor todavía no puede convertir grabaciones en notas de voz. Avisa al equipo técnico." } });
      return route.fulfill({ status: 201, json: mensajeDeVoz() });
    });
    await abrirChat(app);
    await grabarYTerminar(app);
    await app.getByRole("button", { name: "Enviar la nota de voz" }).click();
    await expect(app.getByText(/todavía no puede convertir grabaciones/)).toBeVisible();
    await expect(app.getByTestId("voz-lista")).toBeVisible();
    await expect(app.getByRole("button", { name: "Enviar la nota de voz" })).toBeEnabled();
    await app.getByRole("button", { name: "Enviar la nota de voz" }).click();
    await expect(app.getByTestId("voz-lista")).toHaveCount(0);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  test("mientras se envía se puede cancelar: se corta la subida y no aparece ningún mensaje", async ({ app }) => {
    let liberar: () => void = () => undefined;
    const retenido = new Promise<void>((r) => (liberar = r));
    await app.route(/\/api\/conversations\/[a-z0-9]+\/attachments$/, async (route) => {
      await retenido;
      await route.abort().catch(() => undefined);
    });
    await abrirChat(app);
    await grabarYTerminar(app);
    await app.getByRole("button", { name: "Enviar la nota de voz" }).click();
    await expect(app.getByRole("progressbar", { name: "Avance del envío" })).toBeVisible();
    await app.getByRole("button", { name: "Cancelar el envío" }).click();
    await expect(app.getByTestId("voz-lista")).toHaveCount(0);
    await expect(caja(app)).toBeVisible();
    liberar();
    await app.waitForTimeout(300);
    await expect(app.getByText("nota-de-voz")).toHaveCount(0);
  });

  test("en una nota interna no hay micrófono", async ({ app }) => {
    await abrirChat(app);
    await expect(microfono(app)).toBeVisible();
    await app.getByRole("button", { name: "Nota interna" }).click();
    await expect(microfono(app)).toHaveCount(0);
  });

  test("con un archivo ya elegido no se puede grabar a la vez: el botón es «Enviar»", async ({ app }) => {
    await abrirChat(app);
    await app.getByLabel("Elegir un archivo").setInputFiles({ name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") });
    await expect(app.getByTestId("adjunto-pendiente")).toBeVisible();
    await expect(microfono(app)).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Enviar", exact: true })).toBeEnabled();
  });

  test("el micrófono está a la derecha y al escribir se cambia por «Enviar» (y vuelve al borrar)", async ({ app }) => {
    await abrirChat(app);
    await caja(app).fill("");
    await expect(microfono(app)).toBeVisible();
    await expect(app.getByRole("button", { name: "Enviar", exact: true })).toHaveCount(0);
    // A la derecha de la caja de texto, no entre los botones de la izquierda.
    const [m, c] = [await microfono(app).boundingBox(), await caja(app).boundingBox()];
    expect(m!.x).toBeGreaterThan(c!.x + c!.width - 4);
    await caja(app).fill("Hola");
    await expect(microfono(app)).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Enviar", exact: true })).toBeVisible();
    await caja(app).fill("");
    await expect(microfono(app)).toBeVisible();
  });
});

test.describe("Quien solo mira no graba", () => {
  test.use({ rol: "observador" });
  test("no ve el micrófono", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await expect(app.getByText("Tienes acceso de solo lectura.")).toBeVisible();
    await expect(microfono(app)).toHaveCount(0);
  });
});
