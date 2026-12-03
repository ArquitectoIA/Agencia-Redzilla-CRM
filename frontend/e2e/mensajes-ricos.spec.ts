import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P1-4: lo que llega de WhatsApp y no es texto se ve en vez de quedar vacío: ubicación, sticker, archivos, respuesta a un
 * botón y lo no compatible; y la reacción del cliente se ve pegada a su mensaje. La API se simula para controlar los tipos.
 */
function mensaje(n: number, extra: Record<string, unknown>) {
  return {
    id: `r${n}`,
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
    ...extra,
  };
}

const HISTORIAL = [
  mensaje(1, { body: "Hola, mira esto" }),
  mensaje(2, { type: "LOCATION", body: "Oficina · Cra 43 #10", payload: { lat: 6.2442, lng: -75.5812, name: "Oficina", address: "Cra 43 #10" } }),
  mensaje(3, { type: "IMAGE", payload: { kind: "sticker" } }),
  mensaje(4, { type: "IMAGE", body: "Foto del local" }),
  mensaje(5, { type: "AUDIO" }),
  mensaje(6, { type: "DOCUMENT", body: "contrato.pdf" }),
  mensaje(7, { type: "INTERACTIVE", body: "Plan Pro", payload: { kind: "reply", chosenId: "l2" } }),
  mensaje(8, { type: "UNSUPPORTED" }),
  mensaje(9, { body: "Me encantó el precio", reactions: [{ emoji: "👍", actor: "CONTACT" }] }),
];

async function conHistorial(page: Page) {
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    await route.fulfill({ json: HISTORIAL });
  });
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByText("Me encantó el precio")).toBeVisible();
}

test.describe("Mensajes que no son texto", () => {
  test("la ubicación muestra nombre, dirección y un enlace al mapa", async ({ app }) => {
    await conHistorial(app);
    const enlace = app.getByRole("link", { name: /Oficina/ });
    await expect(enlace).toBeVisible();
    await expect(enlace).toContainText("Cra 43 #10");
    await expect(enlace).toHaveAttribute("href", "https://www.google.com/maps?q=6.2442,-75.5812");
  });

  test("el sticker, la imagen, el audio y el documento dicen qué llegó y conservan el texto que traen", async ({ app }) => {
    await conHistorial(app);
    await expect(app.getByText("Sticker · todavía no se muestra aquí")).toBeVisible();
    await expect(app.getByText("📷 Imagen · todavía no se muestra aquí")).toBeVisible();
    await expect(app.getByText("Foto del local")).toBeVisible();
    await expect(app.getByText("🎤 Audio · todavía no se muestra aquí")).toBeVisible();
    await expect(app.getByText("📄 Documento · todavía no se muestra aquí")).toBeVisible();
    await expect(app.getByText("contrato.pdf")).toBeVisible();
  });

  test("la respuesta a un botón muestra lo que eligió y lo no compatible lo avisa", async ({ app }) => {
    await conHistorial(app);
    await expect(app.getByText("Eligió: «Plan Pro»")).toBeVisible();
    await expect(app.getByText(/WhatsApp no entrega este tipo de mensaje a las aplicaciones conectadas/)).toBeVisible();
  });

  test("la reacción del cliente se ve pegada a su mensaje", async ({ app }) => {
    await conHistorial(app);
    const reaccion = app.getByRole("img", { name: "Reaccionó con 👍" });
    await expect(reaccion).toBeVisible();
    // Está en la burbuja que reaccionó, no en otra.
    const burbuja = app.locator("div.relative").filter({ hasText: "Me encantó el precio" }).filter({ has: reaccion }).first();
    await expect(burbuja).toBeVisible();
    await expect(app.getByRole("img", { name: /Reaccionó con/ })).toHaveCount(1);
  });
});
