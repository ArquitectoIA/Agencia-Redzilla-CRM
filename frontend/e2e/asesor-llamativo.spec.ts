import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * El asesor asignado se ve a primera vista: en la fila de la lista, una pastilla con su foto (y «Tú» si el chat es mío);
 * en el encabezado, un botón azul con su foto, o con borde discontinuo ámbar si no tiene asesor. Cada prueba deja todo
 * como estaba.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const maria = /María Fernanda López/;
const botonAsesor = (page: Page) => page.locator("header").getByRole("button", { name: /^(Asignada|Asignar$)/ });
const chip = (page: Page) => fila(page, maria).first().getByTestId("asesor-de-la-fila");

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, maria).first().click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await expect(botonAsesor(page)).toBeVisible();
}

const estilo = (page: Page) =>
  botonAsesor(page).evaluate((e) => {
    const s = getComputedStyle(e);
    return { borde: s.borderTopStyle, ancho: parseFloat(s.borderTopWidth), fondo: s.backgroundColor };
  });

test.describe("Asesor asignado a la vista", () => {
  test("la fila muestra una pastilla con foto y nombre; los chats de otros no dicen «Tú»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const pastillas = app.getByTestId("asesor-de-la-fila");
    await expect(pastillas.first()).toBeVisible();
    const n = await pastillas.count();
    for (let i = 0; i < n; i++) {
      const p = pastillas.nth(i);
      const texto = ((await p.innerText()) ?? "").trim();
      expect(texto.length).toBeGreaterThan(0);
      // Foto o iniciales dentro de la pastilla, y fondo con color (no texto suelto).
      expect(await p.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
      if (texto !== "Tú" && texto !== "Asignada") await expect(p.locator("span").first()).toBeVisible();
    }
  });

  test("sin asesor el botón del encabezado pide atención (discontinuo, ámbar); con asesor es azul y sólido; en la fila, «Tú» si es mío", async ({ app }) => {
    test.setTimeout(120_000);
    // Aunque yo no aparezca en la lista del equipo, mis chats dicen «Tú».
    await app.route(/\/api\/members(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { members: [], invitations: [] } }) : route.fallback()));
    await abrirChat(app);
    const original = (await botonAsesor(app).getAttribute("aria-label"))!;
    try {
      await botonAsesor(app).click();
      await app.getByRole("menuitem", { name: /Sin asignar/ }).click();
      await expect(botonAsesor(app)).toHaveAttribute("aria-label", "Asignar");
      const sin = await estilo(app);
      expect(sin.borde).toBe("dashed");
      expect(sin.ancho).toBeGreaterThanOrEqual(1);
      await expect(chip(app)).toHaveCount(0);

      await botonAsesor(app).click();
      await app.getByRole("menuitem", { name: /Quedármela yo/ }).click();
      await expect(botonAsesor(app)).toHaveAttribute("aria-label", /^Asignada a /);
      const con = await estilo(app);
      expect(con.borde).toBe("solid");
      expect(con.fondo).not.toBe(sin.fondo);
      await expect(chip(app)).toContainText("Tú");
      await expect(chip(app)).not.toContainText("Asignada");
      await expect(chip(app)).toHaveAttribute("title", /^Asignada a ti/);
    } finally {
      await app.unroute(/\/api\/members(\?.*)?$/);
      await app.reload();
      await expect(botonAsesor(app)).toBeVisible();
      const dueno = original.replace(/^Asignada a /, "");
      await botonAsesor(app).click();
      const suyo = app.getByRole("menuitem").filter({ hasText: dueno });
      if (original !== "Asignar" && original !== "Asignada" && (await suyo.count())) await suyo.first().click();
      else if (original === "Asignar") {
        const sin = app.getByRole("menuitem", { name: /Sin asignar/ });
        if ((await sin.getAttribute("aria-disabled")) !== "true") await sin.click();
        else await app.keyboard.press("Escape");
      } else await app.keyboard.press("Escape");
    }
  });
});
