import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Al cambiar de asesor queda una nota del sistema en el chat, con una tarjeta propia (azul, con icono y título) que se
 * ve más que una nota normal. La de punta a punta cambia el asesor de verdad y lo deja como estaba.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const maria = /María Fernanda López/;
const tarjeta = (page: Page) => page.getByRole("note", { name: "Cambio de asesor" });
const botonAsesor = (page: Page) => page.locator("header").getByRole("button", { name: /^(Asignada|Asignar$)/ });

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, maria).first().click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await expect(botonAsesor(page)).toBeVisible();
}

test.describe("Nota del sistema al cambiar de asesor", () => {
  test("se dibuja como tarjeta llamativa, sin emoji, con título, icono y hora; la nota normal sigue igual", async ({ app }) => {
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const res = await route.fetch();
      const mensajes = (await res.json()) as Record<string, unknown>[];
      const base = mensajes[0] ?? {};
      const nueva = (id: string, body: string, payload: unknown) => ({ ...base, id, direction: "OUTBOUND", senderType: "SYSTEM", type: "NOTE", body, status: "SENT", payload, createdAt: new Date().toISOString(), attachment: null, reactions: [] });
      await route.fulfill({ response: res, json: [...mensajes, nueva("n-asesor", "🔁 Laura cambió el chat de Camilo a Valentina.", { kind: "assignment" }), nueva("n-normal", "⏸️ Laura desactivó el bot en este chat.", null)] });
    });
    await abrirChat(app);
    // La base de pruebas ya puede tener tarjetas reales de otras corridas: aquí cuenta solo la simulada.
    const t = tarjeta(app).filter({ hasText: "Laura cambió el chat de Camilo a Valentina." });
    await expect(t).toHaveCount(1);
    await t.scrollIntoViewIfNeeded();
    await expect(t).toContainText("Cambio de asesor");
    await expect(t).toContainText("Laura cambió el chat de Camilo a Valentina.");
    // El emoji del texto lo reemplaza el icono.
    await expect(t).not.toContainText("🔁");
    await expect(t.locator("svg")).toHaveCount(1);
    // Se ve más que una nota normal: borde grueso y de color propio.
    expect(await t.evaluate((e) => parseFloat(getComputedStyle(e).borderTopWidth))).toBeGreaterThanOrEqual(2);
    // La nota normal del sistema no se convierte en tarjeta.
    const normal = app.getByText("Laura desactivó el bot en este chat.");
    await expect(normal).toBeVisible();
    await expect(tarjeta(app).filter({ hasText: "desactivó el bot" })).toHaveCount(0);
  });

  test("al cambiar el asesor de verdad queda la nota en el chat; todo vuelve como estaba", async ({ app }) => {
    test.setTimeout(90_000);
    await abrirChat(app);
    const original = (await botonAsesor(app).getAttribute("aria-label"))!;
    const dueno = original.replace(/^Asignada a /, "");
    const antes = await tarjeta(app).count();
    try {
      await botonAsesor(app).click();
      await app.getByRole("menuitem", { name: /Sin asignar/ }).click();
      await expect(tarjeta(app)).toHaveCount(antes + 1);
      await expect(tarjeta(app).last()).toContainText(/dejó el chat sin asignar/);
      await tarjeta(app).last().scrollIntoViewIfNeeded();
      await expect(tarjeta(app).last()).toBeVisible();
    } finally {
      if (original !== "Asignar" && original !== "Asignada") {
        await botonAsesor(app).click();
        const suyo = app.getByRole("menuitem").filter({ hasText: dueno });
        if (await suyo.count()) await suyo.first().click();
        else await app.keyboard.press("Escape");
      } else {
        await app.keyboard.press("Escape");
      }
    }
    // Devolverlo también deja su nota (según quién lo tenía: «asignó a…», «se asignó» o «tomó»).
    await expect(tarjeta(app)).toHaveCount(antes + 2);
    await expect(tarjeta(app).last()).toContainText(/asignó el chat|se asignó el chat|tomó el chat/);
    await expect(botonAsesor(app)).toHaveAttribute("aria-label", original);
  });
});
