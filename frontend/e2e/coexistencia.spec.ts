import type { Locator, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * B2 · Coexistencia con la app WhatsApp Business del teléfono. La marca «Desde el teléfono» se distingue bien en la burbuja
 * (icono y texto, no solo color), el mensaje borrado desde el teléfono se explica y el avance del historial se ve en Canales.
 * La API se simula para controlar qué hay en el chat y en los canales. Se prueba a 375 px (celular) y a 1366 px (computador)
 * porque la configuración corre los dos tamaños, además de los demás.
 */
const AHORA = Date.now();
const base = { conversationId: "x", senderUserId: null, mediaUrl: null, payload: null, templateName: null, error: null, aiModel: null, reactions: [], attachment: null };
const MENSAJES = [
  { ...base, id: "m1", direction: "INBOUND", senderType: "CONTACT", type: "TEXT", body: "Hola, ¿cuánto cuesta el plan?", status: "RECEIVED", createdAt: new Date(AHORA - 60_000 * 9).toISOString() },
  { ...base, id: "m2", direction: "OUTBOUND", senderType: "USER", fromPhone: true, type: "TEXT", body: "Cuesta 50.000 al mes, ¿te lo separo ahora mismo desde el teléfono con mucho gusto?", status: "SENT", createdAt: new Date(AHORA - 60_000 * 8).toISOString() },
  { ...base, id: "m3", direction: "OUTBOUND", senderType: "USER", senderUserId: "u1", senderName: "Laura Martínez", type: "TEXT", body: "Yo te ayudo con el pago desde Redzy", status: "SENT", createdAt: new Date(AHORA - 60_000 * 7).toISOString() },
  { ...base, id: "m4", direction: "OUTBOUND", senderType: "USER", fromPhone: true, type: "TEXT", body: null, payload: { revoked: true }, status: "SENT", createdAt: new Date(AHORA - 60_000 * 6).toISOString() },
  { ...base, id: "m5", direction: "INBOUND", senderType: "CONTACT", type: "TEXT", body: "Del historial", imported: true, status: "RECEIVED", createdAt: new Date(AHORA - 60_000 * 5).toISOString() },
];

async function abrirChat(page: Page) {
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: MENSAJES }) : route.fallback()));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
  await expect(page.getByText("Hola, ¿cuánto cuesta el plan?")).toBeVisible();
}
const burbuja = (page: Page, texto: string) => page.locator("div.group\\/burbuja").filter({ hasText: texto });

/** Proporción de contraste entre el color del texto y el fondo de la burbuja que lo contiene (WCAG). */
async function contraste(marca: Locator): Promise<number> {
  return marca.evaluate((el) => {
    const canal = (c: string) => {
      const [r, g, b] = (c.match(/[\d.]+/g) ?? []).map(Number);
      return [r, g, b].map((v) => {
        const s = (v ?? 0) / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
    };
    const luz = (c: string) => {
      const [r, g, b] = canal(c) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const fondoReal = (n: Element | null): string => {
      for (let e = n; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        const alfa = c.startsWith("rgba") ? Number(c.match(/[\d.]+/g)![3]) : 1;
        if (alfa > 0.9) return c;
      }
      return "rgb(255,255,255)";
    };
    const a = luz(getComputedStyle(el).color);
    const b = luz(fondoReal(el.parentElement));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

test.describe("«Desde el teléfono» en la burbuja", () => {
  test("el mensaje enviado desde el teléfono lleva la marca con icono y texto; el de Redzy y el del cliente no", async ({ app }) => {
    await abrirChat(app);
    const delTelefono = burbuja(app, "Cuesta 50.000 al mes");
    await expect(delTelefono.getByText("Desde el teléfono", { exact: true })).toBeVisible();
    await expect(delTelefono.locator("svg").first()).toBeVisible();
    await expect(burbuja(app, "Yo te ayudo con el pago desde Redzy").getByText("Desde el teléfono")).toHaveCount(0);
    await expect(burbuja(app, "Hola, ¿cuánto cuesta el plan?").getByText("Desde el teléfono")).toHaveCount(0);
    // Un mensaje que vino del historial no se marca por eso: solo lo escrito desde el teléfono.
    await expect(burbuja(app, "Del historial").getByText("Desde el teléfono")).toHaveCount(0);
  });

  test("la marca se lee bien (contraste AA), no se corta ni se monta con el texto y nada se desplaza de lado", async ({ app }) => {
    await abrirChat(app);
    const delTelefono = burbuja(app, "Cuesta 50.000 al mes");
    const marca = delTelefono.getByText("Desde el teléfono", { exact: true });
    expect(await contraste(marca)).toBeGreaterThanOrEqual(4.5);
    const cajaMarca = (await marca.locator("..").boundingBox())!;
    const cajaBurbuja = (await delTelefono.boundingBox())!;
    const ancho = app.viewportSize()!.width;
    // La marca queda dentro de su burbuja y la burbuja dentro de la pantalla.
    expect(cajaMarca.x).toBeGreaterThanOrEqual(cajaBurbuja.x - 1);
    expect(cajaMarca.x + cajaMarca.width).toBeLessThanOrEqual(cajaBurbuja.x + cajaBurbuja.width + 1);
    expect(cajaBurbuja.x + cajaBurbuja.width).toBeLessThanOrEqual(ancho + 1);
    // El texto de la marca va en una sola línea legible (no se parte letra por letra) y está arriba del mensaje.
    expect(cajaMarca.height).toBeLessThan(32);
    const cajaTexto = (await delTelefono.getByText("Cuesta 50.000 al mes").boundingBox())!;
    expect(cajaMarca.y + cajaMarca.height).toBeLessThanOrEqual(cajaTexto.y + 1);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("la marca se distingue de un vistazo: su burbuja se diferencia de la del cliente y trae el rótulo propio", async ({ app }) => {
    await abrirChat(app);
    const fondo = (l: Locator) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
    const telefono = burbuja(app, "Cuesta 50.000 al mes");
    expect(await fondo(telefono)).not.toBe(await fondo(burbuja(app, "Hola, ¿cuánto cuesta el plan?")));
    await expect(telefono.getByText("Desde el teléfono", { exact: true })).toBeVisible();
  });

  test("un mensaje borrado desde el teléfono dice que se eliminó, sin dejar texto", async ({ app }) => {
    await abrirChat(app);
    await expect(app.getByText("Se eliminó desde el teléfono")).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});

const canal = (history: unknown, extra: Record<string, unknown> = {}) => ({ id: "e2e_coex", type: "WHATSAPP", name: "Mi Negocio", externalId: "1405754995962741", displayIdentifier: "+57 300 123 4567", status: "CONNECTED", settings: { simulated: false, mode: "COEXISTENCE", ...(history ? { history } : {}) }, lastMessageAt: null, hasCredentials: true, hasServiceWindow: true, wabaId: "1145969935083691", ...extra });

async function abrirCanales(page: Page, historial: unknown) {
  await page.route("**/api/channels", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const respuesta = await route.fetch();
    await route.fulfill({ response: respuesta, json: [...(await respuesta.json()), canal(historial)] });
  });
  await abrir(page, "/ajustes");
  await page.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
  await expect(page.getByText("Mi Negocio", { exact: true })).toBeVisible();
}

test.describe("Historial del teléfono en Canales", () => {
  test("mientras se trae, muestra el porcentaje y una barra de avance", async ({ app }) => {
    await abrirCanales(app, { estado: "EN_CURSO", progreso: 40, omitidas: 0 });
    await expect(app.getByText("Trayendo tu historial… 40 %")).toBeVisible();
    await expect(app.getByRole("progressbar", { name: "Avance del historial" })).toHaveAttribute("aria-valuenow", "40");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("al terminar avisa que quedó listo y cuenta a quienes dejó fuera el tope del plan", async ({ app }) => {
    await abrirCanales(app, { estado: "LISTO", progreso: 100, omitidas: 3 });
    await expect(app.getByText("Historial de tu teléfono traído")).toBeVisible();
    await expect(app.getByText("3 personas quedaron fuera por el límite de contactos de tu plan.")).toBeVisible();
    await expect(app.getByRole("progressbar")).toHaveCount(0);
  });

  test("si el negocio no lo comparte, lo dice claro", async ({ app }) => {
    await abrirCanales(app, { estado: "NO_COMPARTIDO", progreso: 0, omitidas: 0 });
    await expect(app.getByText(/No se trajo el historial: elegiste no compartirlo/)).toBeVisible();
  });

  test("si no se pudo pedir, manda a asistencia", async ({ app }) => {
    await abrirCanales(app, { estado: "ERROR", progreso: 0, omitidas: 0 });
    await expect(app.getByText(/No pudimos pedir el historial de tu teléfono/)).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("un canal sin coexistencia o sin historial no muestra nada de esto", async ({ app }) => {
    await abrirCanales(app, null);
    await expect(app.getByTestId("estado-historial")).toHaveCount(0);
  });
});
