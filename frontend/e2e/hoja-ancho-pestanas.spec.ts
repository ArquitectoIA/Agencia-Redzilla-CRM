import { abrir, expect, test } from "./fixtures";

/** Hoja de vida: todas las pestañas tienen el mismo ancho (el panel reserva el lugar de la barra de desplazamiento) y el celular se llama «Celular». */
test.describe("Hoja de vida: ancho parejo y «Celular»", () => {
  test("Resumen, Actividad, Pagos, Archivos y Cambios miden lo mismo", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByPlaceholder(/Buscar por nombre/).fill("Laura Gómez");
    await app.locator("tbody tr", { hasText: "Laura Gómez" }).first().locator("td").nth(1).click();
    const hoja = app.getByRole("dialog", { name: "Hoja de vida del contacto" });
    const pestanas = hoja.getByRole("tablist", { name: "Secciones de la hoja de vida" });
    await expect(pestanas).toBeVisible();

    await expect(hoja.getByText("Celular", { exact: true }).first()).toBeVisible();
    await expect(hoja.getByText("Teléfono", { exact: true })).toHaveCount(0);

    const anchos: number[] = [];
    for (const nombre of ["Resumen", "Actividad", "Pagos", "Archivos", "Cambios"]) {
      await pestanas.getByRole("tab", { name: new RegExp(nombre) }).click();
      await expect(hoja.getByRole("tabpanel")).toBeVisible();
      await app.waitForTimeout(700); // que termine la entrada
      anchos.push(Math.round((await hoja.getByRole("tabpanel").boundingBox())!.width));
    }
    expect(new Set(anchos).size, `anchos: ${anchos.join(", ")}`).toBe(1);
  });
});
