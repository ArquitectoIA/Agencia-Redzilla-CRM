import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirFiltros } from "./ayudas-filtros";

/**
 * Bloquear contacto: la opción roja del menú de la fila (con confirmación) saca a la persona de la bandeja y la manda a
 * «Bloqueados», donde se puede desbloquear. En el CRM siempre queda hecho; en el canal se intenta y, si no se puede
 * (aquí los canales son de demostración), se avisa. Se usa el clic derecho porque funciona en los cinco anchos.
 * Cada prueba deja a la persona desbloqueada.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const laura = /Laura Gómez/;

async function abrirMenu(page: Page, nombre: RegExp) {
  await fila(page, nombre).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
}

async function bloquear(page: Page, nombre: RegExp) {
  await abrirMenu(page, nombre);
  await page.getByRole("menuitem", { name: "Bloquear contacto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Bloquear contacto" }).click();
  await expect(fila(page, nombre)).toHaveCount(0);
}

/** Deja a la persona como estaba, pase lo que pase en la prueba. */
async function desbloquearSiHaceFalta(page: Page, nombre: RegExp) {
  await abrir(page, "/bandeja?vista=todas&bloqueados=1");
  // Se espera a que la lista cargue (con la persona o con el aviso de vacío); si no, «count» vería 0 y no desbloquearía.
  await expect(fila(page, nombre).or(page.getByText("No tienes contactos bloqueados"))).toBeVisible();
  if ((await fila(page, nombre).count()) > 0) {
    await abrirMenu(page, nombre);
    await page.getByRole("menuitem", { name: "Desbloquear contacto" }).click();
    await expect(fila(page, nombre)).toHaveCount(0);
  }
}

test.describe("Bloquear contacto", () => {
  // Bloquear y deshacer recorre varias pantallas: más holgura que los 30 s de siempre.
  test.setTimeout(60_000);

  test("pide confirmación, saca el chat de la bandeja y lo muestra en «Bloqueados»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(fila(app, laura)).toBeVisible();
    try {
      await bloquear(app, laura);
      await expect(app.getByText(/Contacto bloqueado en el CRM/)).toBeVisible();

      await abrirFiltros(app);

      await app.getByRole("button", { name: /Bloqueados/ }).click();
      await expect(app).toHaveURL(/bloqueados=1/);
      await expect(fila(app, laura)).toBeVisible();
      await expect(app.getByRole("button", { name: /Volver a la bandeja/ })).toBeVisible();

      await abrirMenu(app, laura);
      await app.getByRole("menuitem", { name: "Desbloquear contacto" }).click();
      await expect(fila(app, laura)).toHaveCount(0);
      await app.getByRole("button", { name: /Volver a la bandeja/ }).click();
      await expect(fila(app, laura)).toBeVisible();
    } finally {
      await desbloquearSiHaceFalta(app, laura);
    }
  });

  test("cancelar la confirmación no bloquea a nadie", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Bloquear contacto" }).click();
    await expect(app.getByRole("dialog")).toContainText("¿Bloquear a Laura Gómez?");
    await app.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    await expect(app.getByRole("dialog")).toHaveCount(0);
    await expect(fila(app, laura)).toBeVisible();
  });

  test("si no se puede bloquear en el canal lo dice, y en el CRM queda bloqueado igual", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      await bloquear(app, laura);
      await expect(app.getByText(/No se pudo en/)).toBeVisible();
      await app.reload();
      await expect(fila(app, laura)).toHaveCount(0);
    } finally {
      await desbloquearSiHaceFalta(app, laura);
    }
  });

  test("el número de «Bloqueados» sube al bloquear y baja al desbloquear", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      await bloquear(app, laura);
      await abrirFiltros(app);
      await expect(app.getByLabel(/\d+ bloqueados/)).toBeVisible();
      await app.getByRole("button", { name: /Bloqueados/ }).click();
      await abrirMenu(app, laura);
      await app.getByRole("menuitem", { name: "Desbloquear contacto" }).click();
      await app.getByRole("button", { name: /Volver a la bandeja/ }).click();
      await expect(fila(app, laura)).toBeVisible();
      await expect(app.getByLabel(/\d+ bloqueados/)).toHaveCount(0);
    } finally {
      await desbloquearSiHaceFalta(app, laura);
    }
  });

  test("a un bloqueado no se le puede escribir: el chat lo avisa", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      await bloquear(app, laura);
      await abrirFiltros(app);
      await app.getByRole("button", { name: /Bloqueados/ }).click();
      await fila(app, laura).click();
      await expect(app.getByRole("alert").filter({ hasText: "Este contacto está bloqueado" })).toBeVisible();
    } finally {
      await desbloquearSiHaceFalta(app, laura);
    }
  });

  test("la vista de bloqueados vacía lo explica", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&bloqueados=1");
    await expect(app.getByText("No tienes contactos bloqueados")).toBeVisible();
  });
});

test.describe("Bloquear contacto: quien solo puede mirar", () => {
  test.use({ rol: "observador" });

  test("no ve la opción de bloquear", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(fila(app, laura)).toBeVisible();
    await abrirMenu(app, laura);
    await expect(app.getByRole("menuitem", { name: "Bloquear contacto" })).toHaveCount(0);
  });
});
