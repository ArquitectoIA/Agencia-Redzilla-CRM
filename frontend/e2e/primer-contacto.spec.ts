import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * C3 · Aviso de primer contacto: el chat distingue «aún no te ha escrito» de «ventana cerrada», y en el primer caso deja
 * iniciar con una plantilla o con un flujo. La ventana y los flujos se simulan; que la plantilla salga de verdad y que
 * otra empresa no entre se prueba en el servidor (`backend/test/primer-contacto.e2e-spec.ts`).
 */
type Ventana = { applies: boolean; expiresAt: string | null; isOpen: boolean };
const NUNCA: Ventana = { applies: true, expiresAt: null, isOpen: false };
const CERRADA = (): Ventana => ({ applies: true, expiresAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), isOpen: false });
const FLUJOS = [
  { id: "f1", name: "Bienvenida a clientes nuevos" },
  { id: "f2", name: "Seguimiento de una cotización con un nombre bastante largo para ver que baja de línea" },
];

const escribeHola = (page: Page) => page.getByPlaceholder(/Escribe un mensaje/);
const aviso = (page: Page) => page.getByRole("status").filter({ hasText: /te ha escrito|ventana de 24 horas/ });
const esCelular = (page: Page) => page.viewportSize()!.width < 640;

async function abrirChat(page: Page, ventana: Ventana, opciones: { flujos?: typeof FLUJOS; fallo?: string } = {}) {
  const lanzados: string[] = [];
  if (page.viewportSize()!.width < 640) await page.setViewportSize({ width: 375, height: 812 });
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.channel = { ...json.channel, type: "WHATSAPP" };
        json.send = { canSend: true, reason: "WINDOW_CLOSED" };
        json.window = ventana;
        json.draft = null;
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró mientras llegaba la respuesta: no hay a quién contestarle.
    }
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/first-contact\/flows$/, (route) => route.fulfill({ json: opciones.flujos ?? FLUJOS }));
  await page.route(/\/api\/conversations\/[a-z0-9]+\/first-contact\/flows\/[a-z0-9]+$/, (route) => {
    lanzados.push(route.request().url().split("/").pop()!);
    return opciones.fallo ? route.fulfill({ status: 422, json: { message: opciones.fallo } }) : route.fulfill({ json: { ok: true } });
  });
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(aviso(page)).toBeVisible();
  return lanzados;
}

const alto = async (page: Page, nombre: string) => (await page.getByRole("button", { name: nombre, exact: true }).boundingBox())!.height;

test("quien nunca escribió ve «Aún no te ha escrito», con plantilla o flujo, sin desplazarse de lado", async ({ app }, testInfo) => {
  await abrirChat(app, NUNCA);
  await expect(aviso(app)).toContainText("Aún no te ha escrito");
  await expect(app.getByText(/ventana de 24 horas está cerrada/i)).toHaveCount(0);
  await expect(app.getByText("Ventana cerrada")).toHaveCount(0);
  await expect(escribeHola(app)).toHaveCount(0);
  const plantilla = app.getByRole("button", { name: "Elegir plantilla", exact: true });
  await expect(plantilla).toBeVisible();
  await expect(app.getByRole("button", { name: "Iniciar con un flujo", exact: true })).toBeVisible();
  if (esCelular(app)) {
    // A todo el ancho (quedan los márgenes de la zona) y con área táctil suficiente.
    expect((await plantilla.boundingBox())!.width).toBeGreaterThanOrEqual(app.viewportSize()!.width - 32);
    expect(await alto(app, "Elegir plantilla")).toBeGreaterThanOrEqual(44);
    expect(await alto(app, "Iniciar con un flujo")).toBeGreaterThanOrEqual(44);
    expect(await alto(app, "Nota interna")).toBeGreaterThanOrEqual(44);
  }
  expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  await app.screenshot({ path: testInfo.outputPath("aun-no-te-ha-escrito.png") });
  await plantilla.click();
  await expect(app.getByRole("dialog", { name: "Plantillas" })).toBeVisible();
});

test("con la ventana cerrada (ya había escrito) sigue el aviso de siempre y no se ofrece lanzar un flujo", async ({ app }) => {
  await abrirChat(app, CERRADA());
  await expect(aviso(app)).toContainText("La ventana de 24 horas está cerrada");
  await expect(app.getByText("Aún no te ha escrito")).toHaveCount(0);
  await expect(app.getByRole("button", { name: "Elegir plantilla" })).toBeVisible();
  await expect(app.getByRole("button", { name: "Iniciar con un flujo" })).toHaveCount(0);
});

test("se elige un flujo y sale al momento", async ({ app }, testInfo) => {
  const lanzados = await abrirChat(app, NUNCA);
  await app.getByRole("button", { name: "Iniciar con un flujo" }).click();
  const ventana = app.getByRole("dialog", { name: "Iniciar con un flujo" });
  const iniciar = ventana.getByRole("button", { name: "Iniciar flujo", exact: true });
  await expect(iniciar).toBeDisabled();
  await ventana.getByRole("radio", { name: FLUJOS[1]!.name }).click();
  if (esCelular(app)) {
    // Sube desde abajo, ocupa el ancho y tiene un botón claro para cerrarla.
    await expect.poll(async () => {
      const caja = (await ventana.boundingBox())!;
      return [Math.round(caja.x), Math.round(caja.width), Math.round(caja.y + caja.height)];
    }).toEqual([0, 375, 812]);
    expect((await iniciar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await ventana.getByRole("button", { name: "Cancelar" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await ventana.getByRole("radio", { name: FLUJOS[0]!.name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await ventana.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await app.screenshot({ path: testInfo.outputPath("iniciar-con-un-flujo.png") });
  await iniciar.click();
  await expect(ventana).toHaveCount(0);
  expect(lanzados).toEqual(["f2"]);
  // Sin aviso flotante: taparía los botones; la plantilla que sale ya aparece en el chat.
});

test("si no hay flujos que sirvan, se explica qué falta", async ({ app }) => {
  await abrirChat(app, NUNCA, { flujos: [] });
  await app.getByRole("button", { name: "Iniciar con un flujo" }).click();
  await expect(app.getByRole("dialog")).toContainText("Ningún flujo activo empieza con una plantilla");
});

test("si la plantilla del flujo no sale, se dice por qué y la ventana sigue abierta", async ({ app }) => {
  await abrirChat(app, NUNCA, { fallo: "No se pudo entregar: número inválido" });
  await app.getByRole("button", { name: "Iniciar con un flujo" }).click();
  const ventana = app.getByRole("dialog", { name: "Iniciar con un flujo" });
  await ventana.getByRole("radio", { name: FLUJOS[0]!.name }).click();
  await ventana.getByRole("button", { name: "Iniciar flujo", exact: true }).click();
  await expect(app.getByText("No se pudo entregar: número inválido")).toBeVisible();
  await expect(ventana).toBeVisible();
});
