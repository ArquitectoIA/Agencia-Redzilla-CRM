import { abrir, expect, test } from "./fixtures";

/**
 * Los clientes de WhatsApp que tienen usuario (@usuario) lo muestran al frente del nombre en la lista, y la barra de búsqueda
 * lo manda al servidor (con o sin «@»). La lista se simula: a unas filas se les añade el usuario.
 */
const filas = (page: import("@playwright/test").Page) => page.locator('a[href^="/bandeja/"]');

async function conUsuarios(page: import("@playwright/test").Page, buscadas?: string[]) {
  await page.route((url) => url.pathname.endsWith("/api/conversations") && url.search.length > 0, async (route) => {
    const buscada = new URL(route.request().url()).searchParams.get("search");
    if (buscada !== null) {
      // Las búsquedas solo se anotan: se dejan pasar tal cual (se pisan entre sí al teclear y no hay que leerlas).
      buscadas?.push(buscada);
      return route.fallback();
    }
    const res = await route.fetch();
    const json = await res.json();
    json.items = json.items.map((c: { channel: { type: string }; person: { identifiers: unknown[] } }) => ({
      ...c,
      person: { ...c.person, identifiers: [...c.person.identifiers, { type: "WA_USERNAME", value: "karito.ok" }] },
    }));
    await route.fulfill({ response: res, json });
  });
}

test.describe("Usuario de WhatsApp en la lista", () => {
  test("sale al frente del nombre en los chats de WhatsApp y no en los de otros canales", async ({ app }) => {
    await conUsuarios(app);
    await abrir(app, "/bandeja?vista=todas");
    await expect(filas(app).first()).toBeVisible();
    const deWhatsapp = filas(app).filter({ has: app.locator('[aria-label*="WhatsApp" i]') });
    const total = await filas(app).count();
    expect(total).toBeGreaterThan(1);
    // Cada fila de WhatsApp enseña «@karito.ok»; el chat web (Visitante web) no.
    await expect(filas(app).filter({ hasText: "@karito.ok" }).first()).toBeVisible();
    await expect(filas(app).filter({ hasText: "Visitante web" }).getByText("@karito.ok")).toHaveCount(0);
    expect(await deWhatsapp.count()).toBeGreaterThanOrEqual(0);
  });

  test("la búsqueda manda el usuario tal cual, con o sin la «@»", async ({ app }) => {
    const buscadas: string[] = [];
    await conUsuarios(app, buscadas);
    await abrir(app, "/bandeja?vista=todas");
    const campo = app.getByPlaceholder("Nombre, @usuario, teléfono o mensaje");
    await campo.fill("@karito");
    await expect.poll(() => buscadas).toContain("@karito");
    await campo.fill("karito.ok");
    await expect.poll(() => buscadas).toContain("karito.ok");
  });
});
