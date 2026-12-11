import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Eliminar contactos desde «Contactos»: se eligen con la casilla de cada fila (o la de arriba, para todos los de la lista)
 * y aparece «Eliminar», con confirmación. Es de quien gestiona el equipo. Una prueba crea un contacto de verdad y lo
 * elimina; las demás no tocan los contactos de la demostración.
 */
const filaContacto = (page: Page, nombre: string | RegExp) => page.locator("tbody tr").filter({ hasText: nombre });

test.describe("Eliminar contactos", () => {
  test("elegir contactos muestra «Eliminar» y pide confirmar; cancelar no borra", async ({ app }) => {
    await abrir(app, "/contactos");
    const filas = app.locator("tbody tr");
    await expect(filas.first()).toBeVisible();
    await expect(app.getByRole("button", { name: "Eliminar", exact: true })).toHaveCount(0);

    await filas.nth(0).getByRole("checkbox").check();
    await expect(app).toHaveURL(/\/contactos$/); // la casilla no abre la ficha
    await expect(app.getByRole("toolbar", { name: /contactos elegidos/ })).toContainText(/^\s*1(?!\d)/);
    await filas.nth(1).getByRole("checkbox").check();
    await expect(app.getByRole("toolbar", { name: /contactos elegidos/ })).toContainText(/^\s*2(?!\d)/);

    await app.getByRole("button", { name: "Eliminar", exact: true }).click();
    const ventana = app.getByRole("dialog", { name: /¿Eliminar 2 contactos\?/ });
    await expect(ventana).toContainText("No se puede deshacer");
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await expect(ventana).toHaveCount(0);
    await expect(app.getByRole("toolbar", { name: /contactos elegidos/ })).toContainText(/^\s*2(?!\d)/);

    await app.getByRole("button", { name: "Quitar la selección" }).click();
    await expect(app.getByRole("toolbar", { name: /contactos elegidos/ })).toHaveCount(0);
  });

  test("la casilla de arriba elige todos los de la lista", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    const total = await app.locator("tbody tr").count();
    await app.getByRole("checkbox", { name: "Elegir todos los contactos de la lista" }).check();
    await expect(app.getByRole("toolbar", { name: /contactos elegidos/ })).toContainText(new RegExp(`^\\s*${total}(?!\\d)`));
  });

  test("confirmar manda los contactos elegidos (petición simulada, no se borra la demostración)", async ({ app }) => {
    let enviado: { ids?: string[] } | null = null;
    await app.route(/\/api\/contacts\/delete$/, async (route) => {
      enviado = route.request().postDataJSON();
      await route.fulfill({ json: { deleted: 1 } });
    });
    await abrir(app, "/contactos");
    await app.locator("tbody tr").first().getByRole("checkbox").check();
    await app.getByRole("button", { name: "Eliminar", exact: true }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar contacto" }).click();
    await expect(app.getByText("Contacto eliminado")).toBeVisible();
    expect(enviado!.ids).toHaveLength(1);
  });

  test("un contacto creado a propósito se elimina de verdad y deja de aparecer", async ({ app }) => {
    const marca = `Prueba${Date.now()}`;
    await abrir(app, "/contactos?nuevo=1");
    const v = app.getByRole("dialog", { name: /Nuevo contacto/ });
    // El celular es obligatorio (número inventado y único por corrida) y, si la cuenta tiene varias líneas, también la línea.
    await v.getByLabel(/Número de celular/).fill(`300${String(Date.now()).slice(-7)}`);
    await v.getByLabel(/Dirección de email/).fill(`${marca.toLowerCase()}@correo.co`);
    if (await v.locator("select").count()) await v.locator("select").selectOption({ index: 1 });
    await v.getByLabel(/^Nombre/).fill(marca);
    await v.getByRole("button", { name: "Continuar" }).click();
    await expect(app).toHaveURL(/\/contactos(\/|\?c=)[a-z0-9]+$/); // la ficha del contacto nuevo

    await abrir(app, "/contactos");
    await app.getByPlaceholder(/Buscar por nombre/).fill(marca);
    await expect(filaContacto(app, marca)).toHaveCount(1);
    await filaContacto(app, marca).getByRole("checkbox").check();
    await app.getByRole("button", { name: "Eliminar", exact: true }).click();
    await app.getByRole("dialog", { name: /¿Eliminar este contacto\?/ }).getByRole("button", { name: "Eliminar contacto" }).click();
    await expect(app.getByText("Contacto eliminado")).toBeVisible();
    await expect(filaContacto(app, marca)).toHaveCount(0);
  });
});

test.describe("Eliminar contactos: sin permiso", () => {
  for (const rol of ["asesor", "observador"] as const) {
    test.describe(rol, () => {
      test.use({ rol });
      test(`${rol}: no hay casillas ni «Eliminar»`, async ({ app }) => {
        await abrir(app, "/contactos");
        await expect(app.locator("tbody tr").first()).toBeVisible();
        await expect(app.getByRole("checkbox")).toHaveCount(0);
      });
    });
  }
});
