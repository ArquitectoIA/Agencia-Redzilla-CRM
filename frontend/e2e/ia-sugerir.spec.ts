import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * El botón «Sugerir» y la respuesta propuesta por la IA, vistos por la persona: la propuesta siempre se ve (también con
 * la ventana de 24 h cerrada, donde no hay cuadro de texto), nunca pisa lo que ya escribió, se puede pedir otra y dice
 * cuándo está pensando. El servidor de la IA se simula; nada se envía al cliente.
 */
const carlos = /Carlos Andrés Pérez/;
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const panel = (page: Page) => page.getByTestId("propuesta-ia");
const textoDelPanel = (page: Page) => page.getByTestId("propuesta-ia-texto");
const sugerir = (page: Page) => page.getByRole("button", { name: /^(Sugerir|Pensando)/ });
const P1 = "Hola Carlos, con gusto te ayudo con tu pedido.";
const P2 = "Hola Carlos, ¿te paso el enlace de pago ahora mismo?";

interface Estado {
  propuesta: { id: string; text: string } | null;
  pedidos: number;
  descartes: number;
  envios: number;
  demoraMs: number;
}

async function preparar(page: Page, estado: Estado, opciones: { ventanaAbierta: boolean }) {
  if (opciones.ventanaAbierta) {
    // La conversación de demostración tiene la ventana cerrada: aquí se simula una abierta, donde sí hay cuadro de texto.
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
        // La página se cerró con una petición en vuelo.
      }
    });
  }
  await page.route(/\/api\/ai\/conversations\/[a-z0-9]+\/suggestion$/, async (route) => {
    if (route.request().method() === "DELETE") {
      estado.descartes += 1;
      estado.propuesta = null;
      return route.fulfill({ status: 204 });
    }
    await route.fulfill({ json: estado.propuesta ? { ...estado.propuesta, model: "mock", source: "BUTTON" } : {} });
  });
  await page.route(/\/api\/ai\/conversations\/[a-z0-9]+\/suggest$/, async (route) => {
    estado.pedidos += 1;
    if (estado.demoraMs) await new Promise((r) => setTimeout(r, estado.demoraMs));
    const text = estado.pedidos === 1 ? P1 : P2;
    estado.propuesta = { id: `s-${estado.pedidos}`, text };
    await route.fulfill({ json: { id: estado.propuesta.id, text, model: "mock", isFallback: false } });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages$/, async (route) => {
    if (route.request().method() === "POST") estado.envios += 1;
    await route.fallback();
  });
}

/** El borrador vive en el servidor: una corrida anterior pudo dejar texto. Cada prueba parte de un cuadro vacío. */
async function vaciarCaja(page: Page) {
  if ((await caja(page).inputValue()) === "") return;
  const guardado = page.waitForResponse((r) => r.url().includes("/draft") && r.request().method() === "PUT" && r.ok());
  await caja(page).fill("");
  await guardado;
}

async function abrirChat(page: Page, conCaja: boolean) {
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: carlos }).click();
  if (conCaja) {
    await expect(caja(page)).toBeVisible();
    await vaciarCaja(page);
  } else await expect(sugerir(page)).toBeVisible();
}

const nuevo = (extra: Partial<Estado> = {}): Estado => ({ propuesta: null, pedidos: 0, descartes: 0, envios: 0, demoraMs: 0, ...extra });

test.describe("Sugerir: la propuesta siempre se ve", () => {
  test("con la ventana de 24 h cerrada la propuesta se lee entera y se puede copiar, sin cuadro de texto", async ({ app }) => {
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const estado = nuevo({ propuesta: { id: "s-previa", text: P1 } });
    await preparar(app, estado, { ventanaAbierta: false });
    await abrirChat(app, false);
    await expect(panel(app)).toBeVisible();
    await expect(textoDelPanel(app)).toHaveText(P1);
    await expect(caja(app)).toHaveCount(0);
    await expect(panel(app)).toContainText("ventana");
    await expect(panel(app).getByRole("button", { name: "Usar esta respuesta" })).toHaveCount(0);
    await panel(app).getByRole("button", { name: "Copiar" }).click();
    await expect(app.getByText("Respuesta copiada")).toBeVisible();
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe(P1);
    expect(estado.envios).toBe(0);
  });

  test("al pulsar «Sugerir» con la ventana cerrada la propuesta aparece a la vista", async ({ app }) => {
    const estado = nuevo();
    await preparar(app, estado, { ventanaAbierta: false });
    await abrirChat(app, false);
    await expect(panel(app)).toHaveCount(0);
    await sugerir(app).click();
    await expect(textoDelPanel(app)).toHaveText(P1);
    expect(estado.pedidos).toBe(1);
  });
});

test.describe("Sugerir con el cuadro de texto", () => {
  test("con el cuadro vacío la respuesta queda escrita y el panel dice que ya está en el mensaje", async ({ app }) => {
    const estado = nuevo();
    await preparar(app, estado, { ventanaAbierta: true });
    await abrirChat(app, true);
    await sugerir(app).click();
    await expect(caja(app)).toHaveValue(P1);
    await expect(textoDelPanel(app)).toHaveText(P1);
    await expect(panel(app)).toContainText("Ya está en tu mensaje");
    expect(estado.envios).toBe(0);
  });

  test("si la persona ya escribió algo, «Sugerir» no le pisa el texto y ofrece «Usar esta respuesta»", async ({ app }) => {
    const estado = nuevo();
    await preparar(app, estado, { ventanaAbierta: true });
    await abrirChat(app, true);
    await caja(app).fill("Mi propio texto");
    await sugerir(app).click();
    await expect(textoDelPanel(app)).toHaveText(P1);
    await expect(caja(app)).toHaveValue("Mi propio texto");
    await panel(app).getByRole("button", { name: "Usar esta respuesta" }).click();
    await expect(caja(app)).toHaveValue(P1);
    await expect(panel(app)).toContainText("Ya está en tu mensaje");
    expect(estado.envios).toBe(0);
  });

  test("«Pedir otra» cambia la propuesta y, si la persona no había tocado el texto, también el cuadro", async ({ app }) => {
    const estado = nuevo();
    await preparar(app, estado, { ventanaAbierta: true });
    await abrirChat(app, true);
    await sugerir(app).click();
    await expect(caja(app)).toHaveValue(P1);
    await panel(app).getByRole("button", { name: "Pedir otra" }).click();
    await expect(textoDelPanel(app)).toHaveText(P2);
    await expect(caja(app)).toHaveValue(P2);
    expect(estado.pedidos).toBe(2);
  });

  test("«Pedir otra» no pisa un texto que la persona ya corrigió", async ({ app }) => {
    const estado = nuevo();
    await preparar(app, estado, { ventanaAbierta: true });
    await abrirChat(app, true);
    await sugerir(app).click();
    await expect(caja(app)).toHaveValue(P1);
    await caja(app).fill(`${P1} Gracias.`);
    await panel(app).getByRole("button", { name: "Pedir otra" }).click();
    await expect(textoDelPanel(app)).toHaveText(P2);
    await expect(caja(app)).toHaveValue(`${P1} Gracias.`);
    await expect(panel(app).getByRole("button", { name: "Usar esta respuesta" })).toBeVisible();
  });

  test("«Descartar» quita el panel y, si el texto era el propuesto, vacía el cuadro", async ({ app }) => {
    const estado = nuevo();
    await preparar(app, estado, { ventanaAbierta: true });
    await abrirChat(app, true);
    await sugerir(app).click();
    await expect(caja(app)).toHaveValue(P1);
    await panel(app).getByRole("button", { name: "Descartar" }).click();
    await expect(panel(app)).toHaveCount(0);
    await expect(caja(app)).toHaveValue("");
    expect(estado.descartes).toBe(1);
  });

  test("mientras la IA piensa el botón lo dice y no se puede pulsar dos veces", async ({ app }) => {
    const estado = nuevo({ demoraMs: 1500 });
    await preparar(app, estado, { ventanaAbierta: true });
    await abrirChat(app, true);
    await sugerir(app).click();
    await expect(app.getByRole("button", { name: /^Pensando/ })).toBeDisabled();
    await expect(caja(app)).toHaveValue(P1, { timeout: 8000 });
    await expect(app.getByRole("button", { name: /^Sugerir/ })).toBeEnabled();
    expect(estado.pedidos).toBe(1);
  });
});
