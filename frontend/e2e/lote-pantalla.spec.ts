import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P2-4 (acciones en lote): elegir varios chats en la lista y actuar sobre todos a la vez. Las acciones se simulan para no
 * tocar los datos de la demo; lo que se comprueba es qué se le pide al servidor y qué ve la persona.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const utilidades = (page: Page) => page.getByRole("button", { name: "Utilidades de la bandeja" });
/** «Elegir varios chats» vive en el menú de utilidades: se abre y se toca la opción. */
const alternarSeleccion = async (page: Page) => {
  await utilidades(page).click();
  await page.getByRole("menuitem", { name: /^(Elegir varios chats|Dejar de elegir)/ }).click();
};
const superior = (page: Page) => page.getByRole("toolbar", { name: "Elegir chats" });
const barra = (page: Page) => page.getByRole("toolbar", { name: "Acciones sobre los chats elegidos" });

/** Simula las acciones y anota a qué chats se las pidieron. `fallan` son chats a los que el servidor responde que no. */
async function simularAcciones(page: Page, fallan: RegExp[] = []) {
  const pedidos: string[] = [];
  const responder = async (route: import("@playwright/test").Route) => {
    const req = route.request();
    const url = new URL(req.url());
    pedidos.push(`${req.method()} ${url.pathname.replace(/^\/api\/conversations\//, "").replace(/^[a-z0-9]+/, "ID")}`);
    if (fallan.some((f) => f.test(url.pathname))) return route.fulfill({ status: 403, json: { message: "No tienes permiso" } });
    await route.fulfill({ status: 200, json: {} });
  };
  await page.route(/\/api\/conversations\/[a-z0-9]+\/(read|archive|status|assignee)$/, responder);
  return pedidos;
}

test.describe("Elegir varios chats", () => {
  test("el botón activa las casillas y tocar una fila la marca sin abrir el chat", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(app.getByRole("checkbox")).toHaveCount(0);
    await alternarSeleccion(app);
    await expect(app.getByRole("checkbox").first()).toBeVisible();
    await expect(app.getByRole("checkbox").first()).toBeVisible();
    const url = app.url();
    await fila(app, /Carlos Andrés Pérez/).click();
    await expect(app.getByRole("checkbox", { name: /Elegir Carlos Andrés Pérez/ })).toHaveAttribute("aria-checked", "true");
    expect(app.url()).toBe(url);
    await expect(superior(app).getByText("1 elegido")).toBeVisible();
  });

  test("«Elegir todos» marca los visibles y Escape sale sin hacer nada", async ({ app }) => {
    const pedidos = await simularAcciones(app);
    await abrir(app, "/bandeja?vista=todas");
    await alternarSeleccion(app);
    await superior(app).getByRole("button", { name: /^Elegir todos/ }).click();
    const casillas = app.getByRole("checkbox");
    const total = await casillas.count();
    expect(total).toBeGreaterThan(1);
    await expect(superior(app).getByText(`${total} elegidos`)).toBeVisible();
    // El mismo botón ahora quita la selección.
    await superior(app).getByRole("button", { name: "Quitar selección" }).click();
    await expect(superior(app).getByText("Elige chats")).toBeVisible();
    await superior(app).getByRole("button", { name: /^Elegir todos/ }).click();
    await app.keyboard.press("Escape");
    await expect(barra(app)).toHaveCount(0);
    await expect(superior(app)).toHaveCount(0);
    await expect(app.getByRole("checkbox")).toHaveCount(0);
    expect(pedidos).toEqual([]);
  });

  test("las acciones esperan a que haya chats elegidos", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await alternarSeleccion(app);
    await expect(superior(app).getByText("Elige chats")).toBeVisible();
    await expect(barra(app).getByRole("button", { name: /Archivar/ })).toBeDisabled();
  });

  test("marcar leídos y archivar piden a cada chat elegido lo suyo y avisan el resultado", async ({ app }) => {
    const pedidos = await simularAcciones(app);
    await abrir(app, "/bandeja?vista=todas");
    await alternarSeleccion(app);
    await fila(app, /Carlos Andrés Pérez/).click();
    await fila(app, /Laura Gómez/).click();
    await barra(app).getByRole("button", { name: /Marcar leídos/ }).click();
    await expect(app.getByText("Marcaste como leídos 2 chats")).toBeVisible();
    expect(pedidos.sort()).toEqual(["POST ID/read", "POST ID/read"]);
    // Al terminar sale solo del modo de elegir.
    await expect(barra(app)).toHaveCount(0);

    pedidos.length = 0;
    await alternarSeleccion(app);
    await fila(app, /Carlos Andrés Pérez/).click();
    await barra(app).getByRole("button", { name: /Archivar/ }).click();
    await expect(app.getByText("Archivaste 1 chat")).toBeVisible();
    expect(pedidos).toEqual(["PUT ID/archive"]);
  });

  test("si un chat falla, los demás se hacen y se dice cuántos salieron", async ({ app }) => {
    // El primero que se pide falla: no importa cuál, el resultado cuenta 1 de 2.
    let primero = true;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/archive$/, async (route) => {
      if (primero) {
        primero = false;
        return route.fulfill({ status: 403, json: { message: "No tienes permiso" } });
      }
      await route.fulfill({ status: 200, json: {} });
    });
    await abrir(app, "/bandeja?vista=todas");
    await alternarSeleccion(app);
    await fila(app, /Carlos Andrés Pérez/).click();
    await fila(app, /Laura Gómez/).click();
    await barra(app).getByRole("button", { name: /^Archivar/ }).click();
    await expect(app.getByText("Archivaste 1 de 2 chats")).toBeVisible();
    await expect(app.getByText(/1 no se pudo: No tienes permiso/)).toBeVisible();
  });

  test("cambiar de vista deja de elegir", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await alternarSeleccion(app);
    await expect(barra(app)).toBeVisible();
    await app.getByRole("group", { name: "Vistas de la bandeja" }).getByRole("button", { name: /^Sin responder/ }).click();
    await expect(barra(app)).toHaveCount(0);
    await expect(app.getByRole("checkbox")).toHaveCount(0);
  });

  test("la barra ofrece todo lo del menú ⋯ de cada fila", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await alternarSeleccion(app);
    await fila(app, /Carlos Andrés Pérez/).click();
    for (const nombre of [/Marcar leídos/, /Marcar no leídos/, /^Archivar/, /Asignarme/, /^Fijar/, /^Favoritos/, /^Silenciar/, /^Etiquetas/, /^Más/]) {
      await expect(barra(app).getByRole("button", { name: nombre })).toBeEnabled();
    }
  });

  test("«Fijar chats» fija todos los elegidos y «Bloquear contactos» pide confirmar con la cuenta de chats", async ({ app }) => {
    const pedidos: string[] = [];
    await app.route(new RegExp("/api/conversations/[a-z0-9]+/(pin|block)$"), async (route) => {
      pedidos.push(`${route.request().method()} ${new URL(route.request().url()).pathname.split("/").pop()}`);
      await route.fulfill({ status: 200, json: { blocked: true, channels: [] } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await alternarSeleccion(app);
    await superior(app).getByRole("button", { name: /^Elegir todos/ }).click();
    const total = await app.getByRole("checkbox").count();
    await barra(app).getByRole("button", { name: /^Fijar/ }).click();
    await app.getByRole("menuitem", { name: "Fijar chats" }).click();
    await expect.poll(() => pedidos.filter((p) => p === "PUT pin").length).toBe(total);

    await alternarSeleccion(app);
    await fila(app, /Carlos Andrés Pérez/).click();
    await barra(app).getByRole("button", { name: /^Más/ }).click();
    await app.getByRole("menuitem", { name: "Bloquear contactos", exact: true }).click();
    await expect(app.getByRole("dialog").getByText("¿Bloquear a los contactos de 1 chat?")).toBeVisible();
    expect(pedidos.filter((p) => p.endsWith("block"))).toEqual([]);
    await app.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    expect(pedidos.filter((p) => p.endsWith("block"))).toEqual([]);
  });
});

test.describe("Quien solo mira no elige", () => {
  test.use({ rol: "observador" });
  test("el observador no tiene el botón de elegir varios chats", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(app.getByRole("button", { name: "Añadir contacto" })).toHaveCount(0);
    await expect(utilidades(app)).toHaveCount(0);
  });
});
