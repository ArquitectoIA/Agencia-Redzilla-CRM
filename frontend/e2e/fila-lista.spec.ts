import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Fila de la lista como en WhatsApp (P0-3): quién habló último, palomitas con su estado, hora u «Ayer».
 * Datos de la demo: el último mensaje de «Carlos Andrés Pérez» lo escribió la IA; el de «María Fernanda López», la persona.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });

test.describe("Fila de la lista", () => {
  test("si el último mensaje lo envió el equipo o la IA muestra quién y las palomitas", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const carlos = fila(app, /Carlos Andrés Pérez/);
    await expect(carlos.getByText(/^IA:/)).toBeVisible();
    await expect(carlos.getByRole("img", { name: /^(Enviado|Entregado|Leído|Enviando|No se pudo enviar)$/ })).toBeVisible();
  });

  test("si el último mensaje es de la persona no hay palomitas ni prefijo", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const maria = fila(app, /María Fernanda López/);
    await expect(maria).toBeVisible();
    await expect(maria.getByRole("img", { name: /Enviado|Entregado|Leído|Enviando/ })).toHaveCount(0);
    await expect(maria.getByText(/^(Tú|IA):/)).toHaveCount(0);
  });

  test("los adjuntos no se muestran como «[image]»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(app.locator('a[href^="/bandeja/"]').filter({ hasText: /\[(image|audio|video|document)\]/ })).toHaveCount(0);
  });
});
