import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** Los documentos recibidos se descargan con su nombre al tocarlos; nada se pide antes y nada se abre dentro de la página. */
function mensaje(n: number, extra: Record<string, unknown>) {
  return {
    id: `d${n}`,
    conversationId: "x",
    direction: "INBOUND",
    senderType: "CONTACT",
    senderUserId: null,
    type: "TEXT",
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
const DOC = (id: string, fileName: string | null) => ({ id, kind: "DOCUMENT", mimeType: "application/pdf", fileName });

const HISTORIAL = [
  mensaje(1, { body: "Les mando los papeles" }),
  mensaje(2, { type: "DOCUMENT", body: "Mi cédula", attachment: DOC("a2", "cedula.pdf") }),
  mensaje(3, { type: "DOCUMENT", attachment: DOC("a3", "caducado.pdf") }),
  mensaje(4, { type: "DOCUMENT" }),
];

async function abrirConDocumentos(page: Page, pedidos: string[]) {
  await abrir(page, "/bandeja?vista=todas");
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: HISTORIAL });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages\/d\d+\/media$/, async (route) => {
    const id = route.request().url().match(/messages\/(d\d+)\/media/)![1];
    pedidos.push(id);
    if (id === "d3") return route.fulfill({ status: 404, json: { message: "El archivo ya no está disponible en WhatsApp" } });
    await route.fulfill({ status: 200, contentType: "application/pdf", body: Buffer.from("%PDF-1.4\n%%EOF") });
  });
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByText("Les mando los papeles")).toBeVisible();
}

test.describe("Documentos recibidos", () => {
  test("se ve el nombre del archivo y su texto, y no se pide nada hasta tocarlo", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConDocumentos(app, pedidos);
    await expect(app.getByRole("button", { name: "Descargar cedula.pdf" })).toBeVisible();
    await expect(app.getByText("Mi cédula")).toBeVisible();
    await app.waitForTimeout(500);
    expect(pedidos).toEqual([]);
  });

  test("al tocarlo se descarga con su nombre", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConDocumentos(app, pedidos);
    const descarga = app.waitForEvent("download");
    await app.getByRole("button", { name: "Descargar cedula.pdf" }).click();
    expect((await descarga).suggestedFilename()).toBe("cedula.pdf");
    expect(pedidos).toEqual(["d2"]);
  });

  test("si WhatsApp ya no lo tiene, lo dice y deja reintentar", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConDocumentos(app, pedidos);
    await app.getByRole("button", { name: "Descargar caducado.pdf" }).click();
    await expect(app.getByText("El archivo ya no está disponible en WhatsApp. Se ve en WhatsApp.")).toBeVisible();
    await app.getByRole("button", { name: "Reintentar" }).click();
    await expect.poll(() => pedidos.filter((p) => p === "d3").length).toBe(2);
  });

  test("un documento de antes de guardar el archivo conserva el aviso", async ({ app }) => {
    await abrirConDocumentos(app, []);
    await expect(app.getByText("📄 Documento · todavía no se muestra aquí")).toBeVisible();
  });
});
