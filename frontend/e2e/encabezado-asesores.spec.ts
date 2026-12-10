import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Encabezado del chat: el chat favorito marcado junto al nombre, el cronómetro que dice que es la ventana de 24 h, y el selector
 * de asesores (yo, el equipo con su estado y sus chats abiertos reales, y «Sin asignar»). Cada prueba deja todo como estaba.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const maria = /María Fernanda López/;
const cab = (page: Page) => page.locator("header").filter({ has: page.locator('a[href^="/contactos/"]') });
const botonAsesor = (page: Page) => cab(page).getByRole("button", { name: /^(Asignada|Asignar$)/ });

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, maria).first().click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await expect(botonAsesor(page)).toBeVisible();
}

test.describe("Encabezado del chat: favoritos y cronómetro", () => {
  test("no hay estrella suelta: favoritos se maneja desde el menú ⋮ y el chat favorito lo muestra con una estrellita junto al nombre", async ({ app }) => {
    await abrirChat(app);
    await expect(cab(app).getByRole("button", { name: /favoritos/i })).toHaveCount(0);
    await expect(cab(app).getByRole("img", { name: "Chat favorito" })).toHaveCount(0);
    const mas = cab(app).getByRole("button", { name: "Más opciones del chat" });
    try {
      await mas.click();
      await app.getByRole("menuitem", { name: "Agregar a favoritos" }).click();
      await expect(cab(app).getByRole("img", { name: "Chat favorito" })).toBeVisible();
      // En el celular la lista queda tapada por el chat: la fila solo se ve en pantallas anchas.
      if ((app.viewportSize()?.width ?? 1280) >= 768) await expect(fila(app, maria).getByRole("img", { name: "Favorita" })).toBeVisible();
    } finally {
      await mas.click();
      const quitar = app.getByRole("menuitem", { name: "Quitar de favoritos" });
      if (await quitar.count()) await quitar.click();
      else await app.keyboard.press("Escape");
    }
    await expect(cab(app).getByRole("img", { name: "Chat favorito" })).toHaveCount(0);
    if ((app.viewportSize()?.width ?? 1280) >= 768) await expect(fila(app, maria).getByRole("img", { name: "Favorita" })).toHaveCount(0);
  });

  test("el cronómetro dice «Ventana» para que se entienda que es la ventana de 24 horas", async ({ app }) => {
    const expira = new Date(Date.now() + (22 * 60 + 36) * 60_000 + 30_000).toISOString();
    await app.route(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const res = await route.fetch();
      const json = (await res.json()) as { person?: unknown; window?: Record<string, unknown> };
      if (!json.person) return route.fulfill({ response: res, json });
      await route.fulfill({ response: res, json: { ...json, window: { ...json.window, applies: true, isOpen: true, expiresAt: expira } } });
    });
    await abrirChat(app);
    const reloj = app.getByText(/Ventana\s*·\s*22 h 3\d min/).filter({ visible: true });
    await expect(reloj.first()).toBeVisible();
    await expect(reloj).toHaveCount(1);
  });
});

test.describe("Encabezado del chat: selector de asesores", () => {
  test("al abrirlo se ve «Asignármela a mí», el equipo con su estado y sus chats reales, y «Sin asignar»", async ({ app }) => {
    const conteos = app.waitForResponse((r) => r.url().includes("/conversations/counts/assignees") && r.ok());
    await abrirChat(app);
    await botonAsesor(app).click();
    const reales = Object.values((await (await conteos).json()) as Record<string, number>);
    const menu = app.getByRole("menu");
    await expect(menu.getByText("Asignar conversación")).toBeVisible();
    await expect(menu.getByText("Equipo", { exact: true })).toBeVisible();
    const filas = menu.getByRole("menuitem");
    // Yo, al menos un compañero y «Sin asignar».
    expect(await filas.count()).toBeGreaterThanOrEqual(3);
    await expect(filas.first()).toContainText("Tú");
    await expect(filas.first()).toContainText("Quedármela yo");
    await expect(filas.last()).toContainText("Sin asignar");
    const estados = await menu.getByText(/^(Conectado|Ocupado|Desconectado) · (Asesor|Gerente)$/).count();
    expect(estados).toBeGreaterThanOrEqual(1);
    // Cada cifra de chats es real: sale del servidor, no inventada.
    const cifras = (await menu.getByText(/^(Sin chats|\d+ chats?)$/).allInnerTexts()).map((t) => (t === "Sin chats" ? 0 : Number(t.match(/\d+/)![0])));
    expect(cifras.length).toBeGreaterThanOrEqual(2);
    for (const n of cifras) if (n > 0) expect(reales).toContain(n);
    // Si el servidor dice que algún asesor lleva chats, la lista tiene que enseñarlo (no puede salir todo en «Sin chats»).
    if (reales.some((n) => n > 0)) expect(cifras.some((n) => n > 0)).toBe(true);
    await app.keyboard.press("Escape");
  });

  test("si el equipo no llega, «Sin asignar» sigue activo mientras el chat tenga asesor", async ({ app }) => {
    await app.route(/\/api\/members(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { members: [], invitations: [] } }) : route.fallback()));
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, maria).first().click();
    await expect(botonAsesor(app)).toBeVisible();
    await botonAsesor(app).click();
    const sin = app.getByRole("menuitem", { name: /Sin asignar/ });
    await expect(sin).toBeVisible();
    await expect(sin).not.toHaveAttribute("aria-disabled", "true");
    await expect(sin.getByLabel("Sin asignar")).toHaveCount(0);
    await app.keyboard.press("Escape");
  });

  test("al asignármela a mí sale mi nombre en el botón, aunque yo no aparezca en la lista del equipo", async ({ app }) => {
    test.setTimeout(90_000);
    const sinEquipo = /\/api\/members(\?.*)?$/;
    await app.route(sinEquipo, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { members: [], invitations: [] } }) : route.fallback()));
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, maria).first().click();
    await expect(botonAsesor(app)).toBeVisible();
    const antes = await botonAsesor(app).getAttribute("aria-label");
    try {
      await botonAsesor(app).click();
      const miFila = app.getByRole("menuitem", { name: /Quedármela yo/ });
      // El texto de la fila empieza por las iniciales del avatar: el nombre es la primera línea más larga.
      const yo = ((await miFila.innerText()).split("\n").map((l) => l.trim()).find((l) => l.length > 3 && l !== "Tú" && !/Quedármela/.test(l)) ?? "").trim();
      expect(yo).not.toBe("");
      await miFila.click();
      await expect(botonAsesor(app)).toHaveAttribute("aria-label", `Asignada a ${yo}`);
    } finally {
      // Todo vuelve a como estaba: con el equipo real otra vez, se devuelve a quien lo tenía.
      await app.unroute(sinEquipo);
      await app.reload();
      await expect(botonAsesor(app)).toBeVisible();
      const dueno = (antes ?? "").replace(/^Asignada a /, "");
      await botonAsesor(app).click();
      const suyo = app.getByRole("menuitem").filter({ hasText: dueno });
      if (dueno && antes !== "Asignar" && antes !== "Asignada" && (await suyo.count())) await suyo.first().click();
      else await app.keyboard.press("Escape");
    }
  });

  test("«Asignármela a mí» y «Sin asignar» cambian el chat y el botón lo dice; todo vuelve como estaba", async ({ app }) => {
    test.setTimeout(90_000);
    await abrirChat(app);
    const original = (await botonAsesor(app).getAttribute("aria-label"))!;
    const duenio = original.replace(/^Asignada a /, "");
    try {
      await botonAsesor(app).click();
      await app.getByRole("menuitem", { name: /Quedármela yo/ }).click();
      await expect(botonAsesor(app)).toHaveAttribute("aria-label", /^Asignada a .+/);

      await botonAsesor(app).click();
      // La marca de «asignada» está en mi fila.
      await expect(app.getByRole("menuitem", { name: /Quedármela yo/ }).getByLabel("Asignada")).toBeVisible();
      await app.getByRole("menuitem", { name: /Sin asignar/ }).click();
      await expect(botonAsesor(app)).toHaveAttribute("aria-label", "Asignar");

      await botonAsesor(app).click();
      await expect(app.getByRole("menuitem", { name: /Sin asignar/ }).getByLabel("Sin asignar")).toBeVisible();
      await expect(app.getByRole("menuitem", { name: /Sin asignar/ })).toHaveAttribute("aria-disabled", "true");
      await app.keyboard.press("Escape");
    } finally {
      if (original !== "Asignar") {
        await botonAsesor(app).click();
        const suyo = app.getByRole("menuitem").filter({ hasText: duenio });
        if (await suyo.count()) await suyo.first().click();
        else await app.keyboard.press("Escape");
      } else {
        await botonAsesor(app).click();
        const sin = app.getByRole("menuitem", { name: /Sin asignar/ });
        if ((await sin.getAttribute("aria-disabled")) !== "true") await sin.click();
        else await app.keyboard.press("Escape");
      }
    }
    await expect(botonAsesor(app)).toHaveAttribute("aria-label", original);
  });
});
