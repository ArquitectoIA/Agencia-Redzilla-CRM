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
    await expect(carlos.getByText(/^Redzy:/)).toBeVisible();
    await expect(carlos.getByRole("img", { name: /^(Enviado|Entregado|Leído|Enviando|No se pudo enviar)$/ })).toBeVisible();
  });

  test("si el último mensaje es de la persona no hay palomitas ni prefijo", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const maria = fila(app, /María Fernanda López/);
    await expect(maria).toBeVisible();
    await expect(maria.getByRole("img", { name: /Enviado|Entregado|Leído|Enviando/ })).toHaveCount(0);
    await expect(maria.getByText(/^(Tú|Redzy):/)).toHaveCount(0);
  });

  test("el prefijo dice quién escribió: «IA», «Bot», el nombre del asesor o «Tú» si no se sabe", async ({ app }) => {
    const casos = [
      { senderType: "USER", senderName: "Camilo Rojas" },
      { senderType: "SYSTEM", senderName: null },
      { senderType: "AI", senderName: null },
      { senderType: "USER", senderName: null },
    ];
    await app.route((url) => url.pathname.endsWith("/api/conversations") && url.search.length > 0, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      // Sin borradores: otra prueba puede haber dejado uno escrito y la fila mostraría «Borrador:» en lugar de quien habló.
      json.items = json.items.map((c: Record<string, unknown>, i: number) => (casos[i] ? { ...c, draft: null, lastMessage: { ...((c.lastMessage as object | null) ?? { type: "TEXT", status: "SENT" }), direction: "OUTBOUND", ...casos[i] } } : c));
      await route.fulfill({ response: res, json });
    });
    await abrir(app, "/bandeja?vista=todas");
    const filas = app.locator('a[href^="/bandeja/"]');
    await expect(filas.nth(0).getByText(/^Camilo:/)).toBeVisible();
    await expect(filas.nth(0).getByText(/^Camilo Rojas/)).toHaveCount(0);
    await expect(filas.nth(1).getByText(/^Bot:/)).toBeVisible();
    await expect(filas.nth(2).getByText(/^Redzy:/)).toBeVisible();
    await expect(filas.nth(3).getByText(/^Tú:/)).toBeVisible();
  });

  test("los adjuntos no se muestran como «[image]»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(app.locator('a[href^="/bandeja/"]').filter({ hasText: /\[(image|audio|video|document)\]/ })).toHaveCount(0);
  });
});
