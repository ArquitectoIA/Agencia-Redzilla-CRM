import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, esperarListaAparte } from "./ayudas-filtros";

/**
 * Ya no existe «Resolver»: el botón de arriba del chat es «Archivar» (manda el chat a «Archivadas», que es personal) y
 * en el menú ⋯ de la fila, debajo de «Bloquear contacto», hay un «Vaciar chat» rojo que limpia el chat (con
 * confirmación). El borrado de verdad se prueba en el servidor; aquí la petición se intercepta para no perder chats de la
 * demostración. Se usa el clic derecho porque funciona en los cinco anchos.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés/;
const laura = /Laura Gómez/;

const enCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
/** «Archivar» o «Desarchivar» del chat abierto: en el celular vive dentro del ⋮; en pantallas anchas es un botón del encabezado. */
async function botonDeArchivo(page: Page, accion: "Archivar" | "Desarchivar") {
  if (!enCelular(page)) return page.getByRole("button", { name: accion, exact: true });
  await page.getByRole("button", { name: "Más opciones del chat" }).click();
  return page.getByRole("menuitem", { name: `${accion} chat` });
}

test.describe("Sin «Resolver»", () => {
  test("no hay vista «Resueltas» ni botón «Resolver» y el chat trae «Archivar»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(fila(app, carlos)).toBeVisible();
    await expect(app.getByRole("button", { name: /^Resueltas/ })).toHaveCount(0);
    await fila(app, carlos).click();
    // Antes de abrir el ⋮: con el menú abierto, los botones de detrás no se ven y la comprobación no diría nada.
    await expect(app.getByRole("button", { name: /^(Resolver|Reabrir)/ })).toHaveCount(0);
    await expect(await botonDeArchivo(app, "Archivar")).toBeVisible();
    await expect(app.getByRole("menuitem", { name: /^(Resolver|Reabrir)/ })).toHaveCount(0);
  });

  test("«Archivar» arriba del chat lo manda a «Archivadas»", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, laura).click();
    try {
      const boton = await botonDeArchivo(app, "Archivar");
      const guardado = app.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith("/archive"));
      await boton.click();
      // El botón del encabezado devuelve a la lista; desde el ⋮ del celular el chat sigue abierto y se sale a mano.
      if (enCelular(app)) {
        await guardado;
        await abrir(app, "/bandeja?vista=todas");
      } else await expect(app).toHaveURL(/\/bandeja(\?|$)/);
      await expect(fila(app, laura)).toHaveCount(0);
      await abrirFiltros(app);
      await app.getByRole("button", { name: "Archivadas" }).click();
      await expect(fila(app, laura)).toBeVisible();
    } finally {
      await abrir(app, "/bandeja?vista=todas&archivadas=1");
      // Se espera a que la lista termine de cargar antes de mirar si Laura sigue archivada.
      await esperarListaAparte(app, "Archivadas");
      await app.waitForLoadState("networkidle");
      if ((await fila(app, laura).count()) > 0) {
        await fila(app, laura).click({ button: "right" });
        await app.getByRole("menuitem", { name: "Desarchivar chat" }).click();
        await expect(fila(app, laura)).toHaveCount(0);
      }
    }
  });
});

test.describe("Archivar y desarchivar desde el chat", () => {
  test("en «Archivadas» el botón de arriba del chat dice «Desarchivar» y lo devuelve a la bandeja", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, laura).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Archivar chat" }).click();
    await expect(fila(app, laura)).toHaveCount(0);
    try {
      await abrirFiltros(app);
      await app.getByRole("button", { name: "Archivadas" }).click();
      await expect(fila(app, laura)).toBeVisible();
      await fila(app, laura).click();
      const desarchivar = await botonDeArchivo(app, "Desarchivar");
      await expect(desarchivar).toBeVisible();
      await expect(app.getByRole(enCelular(app) ? "menuitem" : "button", { name: enCelular(app) ? "Archivar chat" : "Archivar", exact: true })).toHaveCount(0);
      await desarchivar.click();
      await expect(app.getByText("Chat devuelto a la bandeja")).toBeVisible();
      await abrir(app, "/bandeja?vista=todas");
      await expect(fila(app, laura)).toBeVisible();
    } finally {
      await abrir(app, "/bandeja?vista=todas&archivadas=1");
      await esperarListaAparte(app, "Archivadas");
      await app.waitForLoadState("networkidle");
      if ((await fila(app, laura).count()) > 0) {
        await fila(app, laura).click({ button: "right" });
        await app.getByRole("menuitem", { name: "Desarchivar chat" }).click();
        await expect(fila(app, laura)).toHaveCount(0);
      }
    }
  });
});

test.describe("Vaciar chat", () => {
  test("va debajo de «Bloquear contacto», en rojo, y pide confirmar antes de borrar", async ({ app }) => {
    let borrados = 0;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/clear$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      borrados++;
      await route.fulfill({ json: { ok: true } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, carlos).click({ button: "right" });
    const items = app.getByRole("menuitem");
    const bloquear = items.filter({ hasText: "Bloquear contacto" });
    const eliminar = items.filter({ hasText: "Vaciar chat" });
    await expect(eliminar).toBeVisible();
    const [yB, yE] = [(await bloquear.boundingBox())!.y, (await eliminar.boundingBox())!.y];
    expect(yE).toBeGreaterThan(yB);
    expect(await eliminar.evaluate((el) => getComputedStyle(el).color)).toBe(await bloquear.evaluate((el) => getComputedStyle(el).color));
    // «Eliminar chat» va justo debajo de «Vaciar chat» y también en rojo.
    const quitar = items.filter({ hasText: "Eliminar chat" });
    expect((await quitar.boundingBox())!.y).toBeGreaterThan(yE);
    expect(await quitar.evaluate((el) => getComputedStyle(el).color)).toBe(await bloquear.evaluate((el) => getComputedStyle(el).color));

    // Cancelar no borra nada.
    await eliminar.click();
    const ventana = app.getByRole("dialog", { name: /¿Vaciar el chat con/ });
    await expect(ventana).toContainText("El contacto NO se elimina");
    await expect(ventana).toContainText("sigue en la bandeja");
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await expect(ventana).toHaveCount(0);
    expect(borrados).toBe(0);

    // Confirmar manda el borrado de ese chat.
    await fila(app, carlos).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Vaciar chat" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Vaciar chat" }).click();
    await expect(app.getByText("Chat vaciado")).toBeVisible();
    expect(borrados).toBe(1);
  });
});

test.describe("Eliminar chat", () => {
  test("pide confirmar, manda el borrado de ese chat y deja claro que el contacto se queda", async ({ app }) => {
    const metodos: string[] = [];
    await app.route((url) => /[/]api[/]conversations[/][a-z0-9]+$/.test(url.pathname), async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      metodos.push("DELETE");
      await route.fulfill({ json: { ok: true } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, carlos).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar chat" }).click();
    const ventana = app.getByRole("dialog", { name: /¿Eliminar el chat con/ });
    await expect(ventana).toContainText("El contacto NO se elimina");
    await expect(ventana).toContainText("nombre o número");
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    expect(metodos).toHaveLength(0);

    await fila(app, carlos).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar chat" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar chat" }).click();
    await expect(app.getByText("Chat eliminado de la bandeja")).toBeVisible();
    expect(metodos).toHaveLength(1);
  });
});

test.describe("Vaciar chat: quien solo puede mirar", () => {
  test.use({ rol: "observador" });

  test("no ve la opción", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(fila(app, carlos)).toBeVisible();
    await fila(app, carlos).click({ button: "right" });
    await expect(app.getByRole("menu")).toBeVisible();
    await expect(app.getByRole("menuitem", { name: "Vaciar chat" })).toHaveCount(0);
    await expect(app.getByRole("menuitem", { name: "Eliminar chat" })).toHaveCount(0);
  });
});

test.describe("Vaciar chat: un asesor", () => {
  test.use({ rol: "asesor" });

  test("tampoco: eliminar chats es de quien gestiona el equipo", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const filas = app.locator('a[href^="/bandeja/"]');
    await expect(filas.first()).toBeVisible();
    await filas.first().click({ button: "right" });
    await expect(app.getByRole("menu")).toBeVisible();
    await expect(app.getByRole("menuitem", { name: "Vaciar chat" })).toHaveCount(0);
  });
});
