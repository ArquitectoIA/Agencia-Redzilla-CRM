import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** Sobre cada mensaje enviado por una persona del equipo sale su nombre (como «Agente de IA» en los del bot). Solo pantalla. */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);

test("el mensaje que escribo sale con mi nombre sobre el texto", async ({ app }) => {
  // El envío se deja colgado: la burbuja «optimista» ya lleva a quien la escribió.
  const enviados: { body?: string }[] = [];
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    enviados.push(route.request().postDataJSON());
    await new Promise(() => {});
  });
  await abrir(app, "/bandeja?vista=todas");
  await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
  await caja(app).fill("Hola, te escribe el equipo");
  await app.getByRole("button", { name: "Enviar", exact: true }).click();
  const burbuja = app.locator("div.group\\/burbuja").filter({ hasText: "Hola, te escribe el equipo" });
  await expect(burbuja).toBeVisible();
  await expect(burbuja.getByText("Laura Martínez", { exact: true })).toBeVisible();
  await expect(burbuja.getByText("Redzy", { exact: true })).toHaveCount(0);
  // El nombre es solo de pantalla: al servidor (y al cliente) va únicamente el texto escrito.
  await expect.poll(() => enviados.length).toBe(1);
  expect(enviados[0].body).toBe("Hola, te escribe el equipo");
});

test.describe("Quien escribe sin estar en la lista del equipo (administrador de la plataforma o de la agencia)", () => {
  const base = { conversationId: "x", direction: "OUTBOUND", senderType: "USER", senderUserId: "usuario-fuera-del-equipo", senderName: "Edwin Plataforma", mediaUrl: null, payload: null, templateName: null, status: "SENT", error: null, aiModel: null, attachment: null };
  test("su nombre sale en el mensaje y en la nota interna, tomado del propio mensaje", async ({ app }) => {
    const ahora = new Date().toISOString();
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            json: [
              { ...base, id: "m-fuera", type: "TEXT", body: "Te escribo desde la plataforma", createdAt: ahora },
              { ...base, id: "n-fuera", type: "NOTE", body: "Nota de quien no es del equipo", createdAt: ahora },
            ],
          })
        : route.fallback(),
    );
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
    const burbuja = app.locator("div.group\\/burbuja").filter({ hasText: "Te escribo desde la plataforma" });
    await expect(burbuja.getByText("Edwin Plataforma", { exact: true })).toBeVisible();
    await expect(app.getByText("Nota interna · Edwin Plataforma")).toBeVisible();
    await expect(app.getByText("Nota interna · Equipo")).toHaveCount(0);
  });
});
