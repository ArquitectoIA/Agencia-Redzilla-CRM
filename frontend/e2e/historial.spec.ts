import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P1-2 (problema E8): el historial no salta. Abre en lo último, lo que llega mientras se lee más arriba no mueve la
 * pantalla, se pueden cargar mensajes anteriores sin perder el sitio, y se ve dónde empiezan los nuevos.
 * La API se simula para tener un historial largo y controlado.
 */
const TOTAL = 80;
const PAGINA = 60;

function mensaje(n: number, entrante = true) {
  return {
    id: `m${n}`,
    conversationId: "x",
    direction: entrante ? "INBOUND" : "OUTBOUND",
    senderType: entrante ? "CONTACT" : "USER",
    senderUserId: null,
    type: "TEXT",
    body: `Mensaje número ${n}`,
    mediaUrl: null,
    templateName: null,
    status: entrante ? "RECEIVED" : "SENT",
    error: null,
    aiModel: null,
    createdAt: new Date(Date.UTC(2026, 10, 1, 8, n)).toISOString(),
  };
}

/** Simula el historial: las 60 últimas, y las 20 anteriores cuando se piden con `before`. */
async function historialLargo(page: Page, sinLeer = 0) {
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const antes = new URL(route.request().url()).searchParams.get("before");
    const desde = antes ? 1 : TOTAL - PAGINA + 1;
    const hasta = antes ? TOTAL - PAGINA : TOTAL;
    const lista = Array.from({ length: hasta - desde + 1 }, (_, i) => mensaje(desde + i, (desde + i) % 2 === 1));
    return route.fulfill({ json: lista });
  });
  if (sinLeer) {
    await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
      try {
        const res = await route.fetch();
        const json = await res.json();
        await route.fulfill({ response: res, json: { ...json, unreadCount: sinLeer } });
      } catch {
        /* la prueba ya terminó y cerró la página */
      }
    });
  }
}

const zona = (page: Page) => page.locator("div.chat-pattern").first();
const alFinal = (page: Page) => zona(page).evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByText("Mensaje número 80")).toBeVisible();
}

test.describe("Historial del chat", () => {
  test("abre en el último mensaje", async ({ app }) => {
    await historialLargo(app);
    await abrirChat(app);
    expect(await alFinal(app)).toBeLessThanOrEqual(2);
    await expect(app.getByRole("button", { name: "Ir al último mensaje" })).toHaveCount(0);
  });

  // Las franjas de aviso llegan después de los mensajes y encogen la zona; aquí se encoge a propósito.
  test("si la zona de mensajes se encoge, sigue en el último; quien lee arriba no se mueve", async ({ app }) => {
    await historialLargo(app);
    await abrirChat(app);
    const { width, height } = app.viewportSize()!;
    await app.setViewportSize({ width, height: height - 200 });
    await expect.poll(() => alFinal(app)).toBeLessThanOrEqual(2);
    await zona(app).evaluate((el) => (el.scrollTop = 0));
    await expect(app.getByRole("button", { name: "Ir al último mensaje" })).toBeVisible();
    await app.setViewportSize({ width, height: height - 260 });
    await app.waitForTimeout(300);
    expect(await zona(app).evaluate((el) => el.scrollTop)).toBe(0);
  });

  test("al leer más arriba aparece «Ir al último» y lleva al final", async ({ app }) => {
    await historialLargo(app);
    await abrirChat(app);
    await zona(app).evaluate((el) => (el.scrollTop = 0));
    const ir = app.getByRole("button", { name: "Ir al último mensaje" });
    await expect(ir).toBeVisible();
    await ir.click();
    await expect.poll(() => alFinal(app)).toBeLessThanOrEqual(2);
    await expect(ir).toHaveCount(0);
  });

  test("cargar anteriores conserva lo que se estaba leyendo", async ({ app }) => {
    await historialLargo(app);
    await abrirChat(app);
    await expect(app.getByText("Mensaje número 20", { exact: true })).toHaveCount(0);
    await zona(app).evaluate((el) => (el.scrollTop = 0));
    const primero = app.getByText("Mensaje número 21", { exact: true });
    const yAntes = (await primero.boundingBox())!.y;
    await app.getByRole("button", { name: "Cargar mensajes anteriores" }).click();
    await expect(app.getByText("Mensaje número 20", { exact: true })).toHaveCount(1);
    const yDespues = (await primero.boundingBox())!.y;
    expect(Math.abs(yDespues - yAntes)).toBeLessThanOrEqual(3);
    // Ya no hay más: el botón desaparece.
    await expect(app.getByRole("button", { name: "Cargar mensajes anteriores" })).toHaveCount(0);
  });

  test("marca dónde empiezan los mensajes nuevos al abrir", async ({ app }) => {
    await historialLargo(app, 3);
    await abrirChat(app);
    // Los mensajes recibidos son los impares: 75, 77 y 79 son los tres últimos.
    const divisor = app.getByRole("separator").filter({ hasText: "3 mensajes nuevos" });
    await expect(divisor).toBeVisible();
    await expect(app.getByText("Mensaje número 75", { exact: true })).toBeVisible();
    // El separador va justo antes del primer mensaje nuevo, no después.
    const yDivisor = (await divisor.boundingBox())!.y;
    const yPrimero = (await app.getByText("Mensaje número 75", { exact: true }).boundingBox())!.y;
    expect(yDivisor).toBeLessThan(yPrimero);
  });
});
