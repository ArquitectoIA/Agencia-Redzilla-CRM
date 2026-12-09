import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirFiltros } from "./ayudas-filtros";

/**
 * Archivar chats: el menú de la fila trae «Archivar chat», el chat sale de la bandeja y aparece en «Archivadas»,
 * donde se puede desarchivar, y un botón devuelve a la bandeja. Es personal de cada persona del equipo.
 * Se usa el clic derecho porque funciona en los cinco anchos. La prueba deja todo como estaba.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const laura = /Laura Gómez/;

async function abrirMenu(page: Page, nombre: RegExp) {
  await fila(page, nombre).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
}

test.describe("Archivar chats", () => {
  test("archivar saca el chat de la bandeja, se ve en «Archivadas» y se puede desarchivar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(fila(app, laura)).toBeVisible();

    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Archivar chat" }).click();
    await expect(fila(app, laura)).toHaveCount(0);

    await abrirFiltros(app);

    await app.getByRole("button", { name: "Archivadas" }).click();
    await expect(app).toHaveURL(/archivadas=1/);
    try {
      await expect(fila(app, laura)).toBeVisible();
      // En la vista de archivadas ya no se ofrece fijar, y el menú invita a desarchivar.
      await abrirMenu(app, laura);
      await expect(app.getByRole("menuitem", { name: "Fijar chat" })).toHaveCount(0);
      await app.getByRole("menuitem", { name: "Desarchivar chat" }).click();
      await expect(fila(app, laura)).toHaveCount(0);
    } finally {
      // Si algo falló a medias, no dejar el chat archivado para las demás pruebas.
      if ((await fila(app, laura).count()) > 0) {
        await abrirMenu(app, laura);
        await app.getByRole("menuitem", { name: "Desarchivar chat" }).click();
      }
    }

    await app.getByRole("button", { name: /Volver a la bandeja/ }).click();
    await expect(app).not.toHaveURL(/archivadas=1/);
    await expect(fila(app, laura)).toBeVisible();
  });

  test("lo archivado sigue archivado al recargar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Archivar chat" }).click();
    try {
      await app.reload();
      await expect(fila(app, laura)).toHaveCount(0);
    } finally {
      await abrir(app, "/bandeja?vista=todas&archivadas=1");
      await abrirMenu(app, laura);
      await app.getByRole("menuitem", { name: "Desarchivar chat" }).click();
    }
  });

  test("el aviso de archivado permite deshacer", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Archivar chat" }).click();
    await expect(fila(app, laura)).toHaveCount(0);
    await app.getByRole("button", { name: "Deshacer" }).click();
    await expect(fila(app, laura)).toBeVisible();
  });

  test("«Archivadas» muestra una burbuja con cuántos chats hay archivados y se apaga al desarchivar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(app.getByLabel(/\d+ archivados/)).toHaveCount(0);

    await abrirMenu(app, laura);
    await app.getByRole("menuitem", { name: "Archivar chat" }).click();
    try {
      await abrirFiltros(app);
      await expect(app.getByLabel("1 archivados")).toHaveText("1");
      await app.reload();
      await abrirFiltros(app);
      await expect(app.getByLabel("1 archivados")).toBeVisible();
    } finally {
      await abrir(app, "/bandeja?vista=todas&archivadas=1");
      await abrirMenu(app, laura);
      await app.getByRole("menuitem", { name: "Desarchivar chat" }).click();
    }
    await app.getByRole("button", { name: /Volver a la bandeja/ }).click();
    await expect(app.getByLabel(/\d+ archivados/)).toHaveCount(0);
  });

  test("sin chats archivados la vista lo dice con claridad", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas&archivadas=1");
    await expect(app.getByText("No tienes chats archivados")).toBeVisible();
    await expect(app.getByRole("button", { name: /Volver a la bandeja/ })).toBeVisible();
  });
});
