import { abrir, expect, test } from "./fixtures";

/**
 * Filtros de Contactos: «Asignado» deja elegir a varios asesores a la vez y «Fecha» pide solo fecha y hora
 * (sin atajos). No modifican ningún contacto.
 */
test.describe("Contactos: filtros Asignado y Fecha", () => {
  test("Asignado permite elegir varios asesores y el contador los cuenta", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByRole("button", { name: /^Asignado/ }).click();
    const lista = app.getByRole("group", { name: "Asignado" });
    const opciones = lista.getByRole("checkbox");
    await opciones.nth(1).click();
    await opciones.nth(2).click();
    await expect(opciones.nth(1)).toHaveAttribute("aria-checked", "true");
    await expect(opciones.nth(2)).toHaveAttribute("aria-checked", "true");
    await expect(app.getByRole("button", { name: /^Asignado/ })).toContainText("2");
    await app.getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(app.getByRole("button", { name: /^Asignado/ })).not.toContainText("2");
  });

  test("Fecha se elige con atajos de un clic (por ingreso), sin escribir día, mes, año ni hora", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByRole("button", { name: "Fecha", exact: true }).click();
    const ventana = app.getByRole("dialog", { name: "Filtrar por fecha y hora" });
    await expect(ventana.locator('input[type="datetime-local"]')).toHaveCount(0);
    for (const t of ["Última hora", "Últimas 24 horas", "Hoy", "Ayer", "Últimos 7 días", "Últimos 30 días", "Este mes"]) await expect(ventana.getByRole("radio", { name: t })).toBeVisible();
    await ventana.getByRole("radio", { name: "Última hora" }).click();
    await expect(app.getByRole("button", { name: "Última hora" })).toBeVisible();
    await expect(ventana.getByRole("radio", { name: "Última hora" })).toHaveAttribute("aria-checked", "true");
    await ventana.getByRole("radio", { name: "Ayer" }).click(); // ayer ya no tiene a los de hoy
    await expect(app.getByRole("button", { name: "Ayer" })).toBeVisible();
    await ventana.getByRole("button", { name: "Quitar fecha" }).click();
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await expect(app.getByRole("button", { name: "Fecha", exact: true })).toBeVisible();
  });

  test("cambiar de pestaña de número no es un filtro: no sale «Limpiar» y, al limpiar, se queda en ese número", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    const lineas = app.getByRole("tablist", { name: "Ver contactos por línea" }).getByRole("tab");
    await lineas.nth(1).click();
    await expect(lineas.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(app.getByRole("button", { name: "Limpiar" })).toHaveCount(0);

    await app.getByRole("button", { name: /^Asignado/ }).click();
    await app.getByRole("group", { name: "Asignado" }).getByRole("checkbox").nth(1).click();
    await app.keyboard.press("Escape");
    await expect(app.getByRole("button", { name: "Limpiar" })).toBeVisible();
    await app.getByRole("button", { name: "Limpiar" }).click();
    await expect(app.getByRole("button", { name: "Limpiar" })).toHaveCount(0);
    await expect(lineas.nth(1)).toHaveAttribute("aria-selected", "true"); // sigue en el mismo número
  });
});
