import { abrir, expect, test } from "./fixtures";

/** Importación Automática: «Conectar una Base de Datos», solo celular y nombre al principio, más campos a pedido y canal obligatorio. */
test.describe("Importación Automática", () => {
  test("pide solo celular y nombre, deja agregar campos y exige el canal; sin nombre ni origen", async ({ app }) => {
    await app.route(/\/api\/contacts\/sources\/preview$/, (route) =>
      route.fulfill({ json: { kind: "GOOGLE_SHEET", columns: ["celular", "Nombre", "correo"], sample: [["3125558889", "Juanito", "a@b.co"]], rowCount: 1, suggested: { phone: 0, name: 1, email: 2, city: null, tags: null } } }),
    );
    await abrir(app, "/contactos");
    await app.getByRole("button", { name: /^Automática/ }).first().click();
    const v = app.getByRole("dialog", { name: "Importación Automática" });
    await expect(v.getByText("Conectar una Base de Datos")).toBeVisible();
    await v.getByPlaceholder(/docs.google.com/).fill("https://docs.google.com/spreadsheets/d/abc/edit");
    await v.getByRole("button", { name: "Leer enlace" }).click();

    await expect(v.getByLabel("Columna del archivo para Celular")).toBeVisible();
    await expect(v.getByLabel("Columna del archivo para Nombre")).toBeVisible();
    await expect(v.getByText("Teléfono", { exact: true })).toHaveCount(0);
    for (const c of ["Correo", "Ciudad", "Etiquetas"]) await expect(v.getByLabel(`Columna del archivo para ${c}`)).toHaveCount(0);
    await expect(v.getByText("Nombre de la fuente")).toHaveCount(0);
    await expect(v.getByText("Origen Base de Datos")).toHaveCount(0);

    await v.getByRole("button", { name: "Correo" }).click();
    await expect(v.getByLabel("Columna del archivo para Correo")).toBeVisible();
    await v.getByRole("button", { name: "Quitar Correo" }).click();
    await expect(v.getByLabel("Columna del archivo para Correo")).toHaveCount(0);

    const conectar = v.getByRole("button", { name: /Conectar y traer contactos ahora/ });
    await expect(v.getByText("Canal a Vincular *")).toBeVisible();
    await expect(conectar).toBeDisabled();
    await v.getByRole("combobox").filter({ hasText: "Elige un canal" }).selectOption({ index: 1 });
    await expect(conectar).toBeEnabled();
  });
});
