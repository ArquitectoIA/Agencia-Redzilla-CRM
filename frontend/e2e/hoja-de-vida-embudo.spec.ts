import { abrir, expect, test } from "./fixtures";

/** Hoja de vida: el paso a paso sigue el embudo del contacto, y las etiquetas van separadas por quién las puso. */
test.describe("Hoja de vida", () => {
  test("muestra el embudo del contacto, sus etiquetas arriba y sus datos de contacto", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByPlaceholder(/Buscar por nombre/).fill("Laura Gómez");
    await app.locator("tbody tr", { hasText: "Laura Gómez" }).first().locator("td").nth(1).click();
    const hoja = app.getByRole("dialog", { name: "Hoja de vida del contacto" });

    const etapas = hoja.getByRole("list", { name: /^Etapas de / });
    await expect(etapas).toBeVisible();
    await expect(etapas.locator('[aria-current="step"]')).toHaveCount(1); // la etapa actual del embudo
    await expect(hoja.getByText("Contacto e identificadores")).toBeVisible();
    await expect(hoja.getByRole("button", { name: "Agregar etiqueta" })).toBeVisible(); // las etiquetas, arriba, junto al nombre

    // Tres pestañas: lo importante a la vista y lo demás a un clic.
    await expect(hoja.getByText("Resumen del cliente")).toBeVisible();
    const pestanas = hoja.getByRole("tablist", { name: "Secciones de la hoja de vida" });
    await expect(pestanas.getByRole("tab", { name: /Resumen/ })).toHaveAttribute("aria-selected", "true");
    await expect(hoja.getByRole("heading", { name: "Seguimientos" })).toHaveCount(0);
    await pestanas.getByRole("tab", { name: /Actividad/ }).click();
    await expect(hoja.getByRole("heading", { name: "Seguimientos" })).toBeVisible();
    await expect(hoja.getByText("Línea de tiempo")).toBeVisible();
    await expect(hoja.getByRole("heading", { name: "Mensajes destacados" })).toBeVisible();
    await expect(hoja.getByRole("heading", { name: "Llamadas" })).toBeVisible();
    await pestanas.getByRole("tab", { name: /Archivos/ }).click();
    // Lo compartido en los chats, separado por tipo (sin nada compartido, un aviso).
    await expect(hoja.getByText("Todavía no se han compartido archivos ni enlaces").or(hoja.getByRole("heading", { name: /Fotos|Videos|Audios|Documentos y archivos|Enlaces/ }).first())).toBeVisible();
  });
});
