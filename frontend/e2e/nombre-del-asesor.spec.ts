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
  await app.getByRole("button", { name: "Enviar" }).click();
  const burbuja = app.locator("div.group\\/burbuja").filter({ hasText: "Hola, te escribe el equipo" });
  await expect(burbuja).toBeVisible();
  await expect(burbuja.getByText("Laura Martínez", { exact: true })).toBeVisible();
  await expect(burbuja.getByText("Agente de IA")).toHaveCount(0);
  // El nombre es solo de pantalla: al servidor (y al cliente) va únicamente el texto escrito.
  await expect.poll(() => enviados.length).toBe(1);
  expect(enviados[0].body).toBe("Hola, te escribe el equipo");
});
