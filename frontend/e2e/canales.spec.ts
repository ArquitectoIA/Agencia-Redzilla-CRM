import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * Cambiar la cuenta de mensajes o el token de un número real. La demo solo tiene números simulados: el canal real se
 * inventa en el navegador y el cambio se contesta ahí mismo. Que guardar una cosa no borre la otra está en
 * backend/src/modules/channels/channels.service.spec.ts.
 */
const real = { id: "e2e_real", type: "WHATSAPP", name: "WhatsApp Meta", externalId: "1405754995962741", displayIdentifier: "+1 555 152 4842", status: "CONNECTED", settings: { simulated: false }, lastMessageAt: null, hasCredentials: true, hasServiceWindow: true, wabaId: "1145969935083691" };

async function prepararCanales(page: Page) {
  const cambios: Record<string, unknown>[] = [];
  await page.route("**/api/channels", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const respuesta = await route.fetch();
    await route.fulfill({ response: respuesta, json: [...(await respuesta.json()), real] });
  });
  await page.route("**/api/channels/e2e_real", async (route) => {
    cambios.push(route.request().postDataJSON());
    await route.fulfill({ json: real });
  });
  await abrir(page, "/ajustes");
  await page.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
  return cambios;
}

const editar = (page: Page) => page.getByRole("button", { name: "Editar WhatsApp Meta" });
const ventana = (page: Page) => page.getByRole("dialog", { name: "Editar canal" });

test.describe("Editar un canal (propietario)", () => {
  test.use({ rol: "propietario" });

  test("muestra el ID guardado y cambiarlo no manda ningún token", async ({ app }) => {
    const cambios = await prepararCanales(app);
    await editar(app).click();
    const id = ventana(app).getByLabel("ID de la cuenta de mensajes");
    await expect(id).toHaveValue("1145969935083691");
    await expect(ventana(app).getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    expect(await ventana(app).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await id.fill(" 2333366284060313 ");
    await ventana(app).getByRole("button", { name: "Guardar cambios" }).click();
    await expect(ventana(app)).toHaveCount(0);
    expect(cambios).toEqual([{ id: "e2e_real", wabaId: "2333366284060313" }]);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("un token nuevo se manda solo, queda oculto y no se conserva al cerrar", async ({ app }) => {
    const cambios = await prepararCanales(app);
    await editar(app).click();
    const token = ventana(app).getByLabel("Token de acceso nuevo");
    await expect(token).toHaveAttribute("type", "password");
    await token.fill("token-de-prueba");
    await app.keyboard.press("Escape");
    await editar(app).click();
    await expect(token).toHaveValue("");
    await token.fill("token-de-prueba");
    await ventana(app).getByRole("button", { name: "Guardar cambios" }).click();
    await expect(ventana(app)).toHaveCount(0);
    expect(cambios).toEqual([{ id: "e2e_real", accessToken: "token-de-prueba" }]);
  });

  test("un ID que no son números, o vacío, no se puede guardar y se explica", async ({ app }) => {
    const cambios = await prepararCanales(app);
    await editar(app).click();
    const id = ventana(app).getByLabel("ID de la cuenta de mensajes");
    const guardar = ventana(app).getByRole("button", { name: "Guardar cambios" });
    await ventana(app).getByLabel("Token de acceso nuevo").fill("token-de-prueba");
    for (const valor of ["EAAGm0token", ""]) {
      await id.fill(valor);
      await expect(ventana(app).getByRole("alert")).toContainText("solo números");
      await expect(guardar).toBeDisabled();
    }
    expect(cambios).toEqual([]);
  });

  test("a un número de prueba solo se le cambia el nombre: no tiene cuenta ni token", async ({ app }) => {
    await prepararCanales(app);
    await app.getByRole("button", { name: "Editar WhatsApp Ventas" }).click();
    await expect(ventana(app).getByLabel("Nombre del canal")).toHaveValue("WhatsApp Ventas");
    await expect(ventana(app).getByLabel("Token de acceso nuevo")).toHaveCount(0);
    await expect(ventana(app).getByLabel("ID de la cuenta de mensajes")).toHaveCount(0);
  });
});

test.describe("Editar un canal (gerente)", () => {
  test("quien no es propietario ni administrador no ve el botón", async ({ app }) => {
    await prepararCanales(app);
    await expect(app.getByText("WhatsApp Meta", { exact: true })).toBeVisible();
    await expect(app.getByRole("button", { name: /^Editar / })).toHaveCount(0);
  });
});
