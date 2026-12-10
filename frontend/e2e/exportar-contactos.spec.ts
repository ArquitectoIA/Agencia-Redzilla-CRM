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
});
