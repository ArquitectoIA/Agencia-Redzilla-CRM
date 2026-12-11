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

  test("Fecha pide fecha y hora, sin atajos, y una ventana sin contactos los vacía", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByRole("button", { name: "Fecha", exact: true }).click();
    const ventana = app.getByRole("dialog", { name: "Filtrar por fecha y hora" });
    await expect(ventana.getByRole("button", { name: "Últimos 7 días" })).toHaveCount(0);
    await ventana.locator('input[type="datetime-local"]').first().fill("2000-01-01T08:00");
    await ventana.locator('input[type="datetime-local"]').nth(1).fill("2000-01-01T09:00");
    await expect(app.getByRole("heading", { name: "Ningún contacto coincide" })).toBeVisible();
    await ventana.getByRole("button", { name: "Quitar fecha" }).click();
    await expect(app.locator("tbody tr").first()).toBeVisible();
  });
});
