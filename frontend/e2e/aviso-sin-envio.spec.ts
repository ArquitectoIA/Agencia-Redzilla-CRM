import { abrir, expect, test } from "./fixtures";

/** P0-7 (problema E7): el chat web ya no deja escribir para fallar después; y el visitante de la demo sí puede recibir respuesta. */
test.describe("Avisar antes de enviar", () => {
  test("el visitante del chat web de la demo se puede responder", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
    // Sin nada escrito, el botón de la derecha es el micrófono; al escribir se cambia por «Enviar».
    await expect(app.getByRole("button", { name: "Grabar una nota de voz" })).toBeVisible();
    await app.getByPlaceholder(/Escribe un mensaje/).fill("Hola");
    await expect(app.getByRole("button", { name: "Enviar", exact: true })).toBeVisible();
    await expect(app.getByRole("alert").filter({ hasText: /No se puede responder/ })).toHaveCount(0);
  });

  test("si no se puede responder, lo dice antes de escribir y deja la nota interna", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      await route.fulfill({ response: res, json: { ...json, send: { canSend: false, reason: "NO_RECIPIENT" } } });
    });
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(app.getByRole("alert").filter({ hasText: /no tiene un identificador/ })).toBeVisible();
    await app.getByRole("button", { name: "Nota interna" }).click();
    await expect(app.getByRole("alert").filter({ hasText: /No se puede responder/ })).toHaveCount(0);
  });
});
