import { abrir, expect, test } from "./fixtures";

/**
 * Exportar contactos: además de los datos en Excel, se pueden llevar los mensajes y los archivos del chat (imágenes, videos,
 * audios, documentos); con alguno marcado la descarga es un .zip con la hoja y una carpeta por contacto.
 */
test.describe("Exportar contactos", () => {
  test("el diálogo ofrece mensajes y archivos del chat, y al marcarlos la descarga es un .zip", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByRole("button", { name: "Exportar", exact: true }).first().click();
    const dialogo = app.getByRole("dialog", { name: /Exportar Contactos/ });
    for (const etiqueta of ["Mensajes de texto", "Imágenes", "Videos", "Audios", "Documentos", "Enlaces"]) await expect(dialogo.getByLabel(etiqueta)).toBeVisible();
    await expect(dialogo.getByRole("status")).toContainText(/contacto/); // cuántos se exportan
    await expect(dialogo.getByText("Excel (.xlsx)")).toBeVisible();

    await dialogo.getByText("Mensajes de texto", { exact: true }).click();
    await dialogo.getByText("Imágenes", { exact: true }).click();
    await dialogo.getByText("Enlaces", { exact: true }).click();
    await expect(dialogo.getByText("ZIP (.zip)")).toBeVisible();

    const respuesta = app.waitForResponse((r) => r.url().includes("/contacts/export") && r.request().method() === "POST");
    await dialogo.getByRole("button", { name: "Descargar" }).click();
    const r = await respuesta;
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toContain("application/zip");
    expect(r.headers()["content-disposition"]).toMatch(/contactos-.*\.zip/);
    const cuerpo = await r.body();
    expect(cuerpo.subarray(0, 2).toString()).toBe("PK"); // un zip de verdad
    expect(cuerpo.toString("latin1")).toContain("contactos.xlsx");
    expect(cuerpo.toString("latin1")).toContain("mensajes.txt");
  });

  test("sin marcar mensajes ni archivos sigue siendo un Excel", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByRole("button", { name: "Exportar", exact: true }).first().click();
    const dialogo = app.getByRole("dialog", { name: /Exportar Contactos/ });
    const respuesta = app.waitForResponse((r) => r.url().includes("/contacts/export") && r.request().method() === "POST");
    await dialogo.getByRole("button", { name: "Descargar" }).click();
    const r = await respuesta;
    expect(r.headers()["content-type"]).toContain("spreadsheetml");
  });

  test("al descargar se ve una barra de progreso que termina en 100 %", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.route("**/contacts/export", async (ruta) => {
      await new Promise((r) => setTimeout(r, 1500)); // que dé tiempo a ver la barra
      await ruta.continue();
    });
    await app.getByRole("button", { name: "Exportar", exact: true }).first().click();
    const dialogo = app.getByRole("dialog", { name: /Exportar Contactos/ });
    await dialogo.getByRole("button", { name: "Descargar" }).click();
    const barra = dialogo.getByRole("progressbar", { name: "Avance de la descarga" });
    await expect(barra).toBeVisible();
    await expect(dialogo.getByText("Preparando tu archivo…")).toBeVisible();
    await expect(barra).toHaveAttribute("aria-valuenow", "100", { timeout: 15_000 });
    await expect(dialogo.getByText("¡Archivo listo!")).toBeVisible();
  });

  test("«Datos a Exportar»: Datos Principales viene activo, los botones cambian la selección y sobran los datos retirados", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByRole("button", { name: "Exportar", exact: true }).first().click();
    const dialogo = app.getByRole("dialog", { name: /Exportar Contactos/ });
    await expect(dialogo.getByText("Datos a Exportar")).toBeVisible();
    const principales = dialogo.getByRole("button", { name: "Datos Principales" });
    const todo = dialogo.getByRole("button", { name: "Marcar todo" });
    const nada = dialogo.getByRole("button", { name: "Quitar todo" });
    await expect(principales).toHaveAttribute("aria-pressed", "true");

    // Lo básico: celular (ya no «Teléfono»), nombre, origen y etiquetas
    for (const c of ["Nombre", "Celular", "Origen", "Etiquetas"]) await expect(dialogo.getByLabel(c, { exact: true })).toBeChecked();
    // Retirados
    for (const c of ["Apellidos", "Género", "Teléfono", "Consentimiento", "No contactar", "Última actividad"]) await expect(dialogo.getByLabel(c, { exact: true })).toHaveCount(0);

    await todo.click();
    await expect(todo).toHaveAttribute("aria-pressed", "true");
    await expect(principales).toHaveAttribute("aria-pressed", "false");
    await expect(dialogo.getByLabel("Correo", { exact: true })).toBeChecked();
    await nada.click();
    await expect(nada).toHaveAttribute("aria-pressed", "true");
    await expect(dialogo.getByRole("button", { name: "Descargar" })).toBeDisabled();
    await principales.click();
    await expect(principales).toHaveAttribute("aria-pressed", "true");
    await expect(dialogo.getByRole("button", { name: "Descargar" })).toBeEnabled();
  });
});
