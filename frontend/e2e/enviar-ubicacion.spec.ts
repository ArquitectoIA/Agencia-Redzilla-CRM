import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Enviar una ubicación desde la bandeja: el clip ofrece «Ubicación»; se usa la posición del navegador o se pegan las
 * coordenadas; el mensaje enviado se ve como las ubicaciones que llegan. El servidor se simula: no se manda nada a WhatsApp.
 */
test.use({ geolocation: { latitude: 4.6533, longitude: -74.0836 }, permissions: ["geolocation"] });

const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const clip = (page: Page) => page.getByRole("button", { name: "Adjuntar un archivo" });
const dialogo = (page: Page) => page.getByRole("dialog", { name: "Enviar ubicación" });
const coordenadas = (page: Page) => dialogo(page).getByLabel("Coordenadas");
const enviar = (page: Page) => dialogo(page).getByRole("button", { name: "Enviar ubicación" });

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

/** Lo que el servidor devuelve al enviar una ubicación: el mensaje ya guardado, con el formato de las que llegan. */
function ubicacionEnviada(payload: Record<string, unknown>, body: string | null) {
  return {
    id: "loc-1",
    conversationId: "x",
    direction: "OUTBOUND",
    senderType: "USER",
    senderUserId: "u",
    type: "LOCATION",
    body,
    mediaUrl: null,
    payload,
    templateName: null,
    status: "SENT",
    error: null,
    aiModel: null,
    createdAt: new Date().toISOString(),
  };
}

const rutaDeEnvio = /\/api\/conversations\/[a-z0-9]+\/messages$/;

test.describe("Enviar una ubicación", () => {
  test("el clip ofrece «Ubicación» y abre el diálogo", async ({ app }) => {
    await abrirChat(app);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await expect(dialogo(app)).toBeVisible();
    await expect(enviar(app)).toBeDisabled();
  });

  test("«Usar mi ubicación actual» llena las coordenadas y se envía con ellas", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      pedido = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.6533, lng: -74.0836 }, null) });
    });
    await abrirChat(app);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await dialogo(app).getByRole("button", { name: "Usar mi ubicación actual" }).click();
    await expect(coordenadas(app)).toHaveValue("4.653300, -74.083600");
    await enviar(app).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(pedido).toBeTruthy();
    expect(pedido!.postDataJSON()).toMatchObject({ type: "LOCATION", latitude: 4.6533, longitude: -74.0836 });
    expect(pedido!.postDataJSON().clientId).toBeTruthy();
    // En el chat se ve como una ubicación, con su enlace al mapa.
    await expect(app.getByRole("link", { name: /Abrir en el mapa/ })).toHaveAttribute("href", "https://www.google.com/maps?q=4.6533,-74.0836");
  });

  test("con coordenadas pegadas, nombre y dirección: viajan al servidor y se ven en el mensaje", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      pedido = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.7, lng: -74.1, name: "Oficina Redzilla", address: "Calle 1 # 2-3" }, "Oficina Redzilla · Calle 1 # 2-3") });
    });
    await abrirChat(app);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await coordenadas(app).fill("4.7, -74.1");
    await dialogo(app).getByLabel("Nombre del lugar (opcional)").fill("  Oficina Redzilla ");
    await dialogo(app).getByLabel("Dirección (opcional)").fill("Calle 1 # 2-3");
    await enviar(app).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(pedido!.postDataJSON()).toMatchObject({ type: "LOCATION", latitude: 4.7, longitude: -74.1, name: "Oficina Redzilla", address: "Calle 1 # 2-3" });
    await expect(app.getByText("Oficina Redzilla").last()).toBeVisible();
  });

  test("unas coordenadas que no se entienden se explican y no dejan enviar", async ({ app }) => {
    let enviado = false;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() === "POST") enviado = true;
      return route.fallback();
    });
    await abrirChat(app);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await coordenadas(app).fill("mi casa");
    await expect(dialogo(app).getByText(/No entendí esas coordenadas/)).toBeVisible();
    await expect(enviar(app)).toBeDisabled();
    await coordenadas(app).fill("95, 10");
    await expect(enviar(app)).toBeDisabled();
    await coordenadas(app).fill("4.65, -74.08");
    await expect(dialogo(app).getByText(/No entendí esas coordenadas/)).toHaveCount(0);
    await expect(enviar(app)).toBeEnabled();
    expect(enviado).toBe(false);
  });

  test("si el servidor rechaza el envío, se avisa y el diálogo queda abierto para reintentar", async ({ app }) => {
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({ status: 422, json: { message: "No se envió porque la ventana de 24 h cerró. Envía una plantilla.", code: "WINDOW_CLOSED" } });
    });
    await abrirChat(app);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await coordenadas(app).fill("4.65, -74.08");
    await enviar(app).click();
    await expect(app.getByText(/La ventana de 24 h cerró/)).toBeVisible();
    await expect(dialogo(app)).toBeVisible();
  });

  test("al cerrar y volver a abrir, el diálogo empieza vacío", async ({ app }) => {
    await abrirChat(app);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await coordenadas(app).fill("4.65, -74.08");
    await dialogo(app).getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo(app)).toHaveCount(0);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await expect(coordenadas(app)).toHaveValue("");
  });
});

test.describe("Sin permiso para ver la ubicación", () => {
  test.use({ permissions: [] });

  test("se explica en palabras simples y se puede escribir a mano", async ({ app }) => {
    await abrirChat(app);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await dialogo(app).getByRole("button", { name: "Usar mi ubicación actual" }).click();
    await expect(dialogo(app).getByRole("alert").filter({ hasText: /permiso/ })).toBeVisible();
    await coordenadas(app).fill("4.65, -74.08");
    await expect(enviar(app)).toBeEnabled();
  });
});
