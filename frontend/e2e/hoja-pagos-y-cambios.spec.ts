import { abrir, expect, test } from "./fixtures";

/**
 * Hoja de vida: «Pagos» (cobros recurrentes con fecha de corte, saldo y aviso si se vence) y «Cambios» (quién cambió qué).
 * El cobro de la prueba se quita al final para dejar la ficha como estaba.
 */
test.describe("Hoja de vida: pagos y cambios", () => {
  test("un cobro vencido avisa, se paga, corre la fecha de corte y queda en el registro de cambios", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    // Un contacto de la demostración que no tiene cobros propios (así no se mezcla con lo que alguien haya anotado a mano).
    await app.getByPlaceholder(/Buscar por nombre/).fill("Jorge Ramírez");
    await app.locator("tbody tr", { hasText: "Jorge Ramírez" }).first().locator("td").nth(1).click();
    const hoja = app.getByRole("dialog", { name: "Hoja de vida del contacto" });
    const pestanas = hoja.getByRole("tablist", { name: "Secciones de la hoja de vida" });

    await pestanas.getByRole("tab", { name: /Pagos/ }).click();
    await expect(hoja.getByRole("status").filter({ hasText: "Sin cobros pendientes" })).toBeVisible(); // sin cobros: verde y $ 0
    await expect(hoja.getByText(/^\$\s?0$/)).toBeVisible();
    await hoja.getByRole("button", { name: "Agregar cobro" }).first().click();
    const form = app.getByRole("dialog", { name: "Agregar cobro" });
    await form.getByPlaceholder(/Plan mensual/).fill("Prueba mensualidad");
    await form.getByPlaceholder("150.000").fill("100000");
    const hace = new Date(Date.now() - 3 * 86_400_000 - 5 * 3600_000).toISOString().slice(0, 10); // hace 3 días (hora de Colombia)
    await form.locator('input[type="date"]').fill(hace);
    await form.getByRole("button", { name: "Agregar cobro" }).click();

    // Vencido: el saldo y el aviso de arriba lo dicen
    await expect(hoja.getByText("Vencido hace 3 días", { exact: true })).toBeVisible();
    await expect(hoja.getByText("Saldo pendiente")).toBeVisible();
    await expect(hoja.getByRole("status").filter({ hasText: "Falta de pago" })).toBeVisible(); // falta de pago: rojo
    await expect(hoja.getByText(/\$\s?100\.000/).first()).toBeVisible();
    await expect(hoja.getByRole("button", { name: /Pago pendiente/ })).toBeVisible();

    // Registrar el pago: queda al día y el corte corre un mes
    await hoja.getByRole("button", { name: "Registrar pago" }).click();
    await app.getByRole("dialog", { name: "Registrar pago" }).getByRole("button", { name: /^Registrar/ }).last().click();
    await expect(hoja.getByText("Pagos recibidos")).toBeVisible();
    await expect(hoja.getByText("Vencido hace 3 días", { exact: true })).toHaveCount(0);
    await expect(hoja.getByText("Sin cobros", { exact: true })).toHaveCount(0);
    await expect(hoja.getByRole("status").filter({ hasText: "Sin cobros pendientes" })).toBeVisible(); // pagado: verde otra vez
    await expect(hoja.getByText(/^\$\s?0$/)).toBeVisible(); // el saldo vuelve a $ 0
    await expect(hoja.getByText("Pagado", { exact: true }).first()).toBeVisible(); // y el cobro dice «Pagado»

    // Quedó anotado quién lo hizo
    await pestanas.getByRole("tab", { name: /Cambios/ }).click();
    await expect(hoja.getByText(/registró un pago de/).first()).toBeVisible();
    await expect(hoja.getByText(/agregó el cobro «Prueba mensualidad»/).first()).toBeVisible();

    // Limpieza: quitar el cobro de la prueba
    await pestanas.getByRole("tab", { name: /Pagos/ }).click();
    app.once("dialog", (d) => d.accept());
    await hoja.getByRole("button", { name: "Quitar Prueba mensualidad" }).click();
    await expect(hoja.getByText("Prueba mensualidad").first()).toBeHidden({ timeout: 10_000 }).catch(() => undefined);
  });
});
