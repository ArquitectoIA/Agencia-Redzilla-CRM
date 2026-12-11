import { abrir, expect, test } from "./fixtures";

/**
 * Importar Contactos: nombre y celular obligatorios, asesor obligatorio, país para los celulares sin código y nada de correo ni
 * ciudad. Solo llega hasta la revisión: no se importa nada de verdad.
 */
test.describe("Importar Contactos", () => {
  test("pide nombre, celular y asesor; ofrece el país y no pregunta por correo ni ciudad", async ({ app }) => {
    await abrir(app, "/contactos");
    await app.getByRole("button", { name: /^Importar/ }).first().click();
    const ventana = app.getByRole("dialog", { name: "Importar Contactos" });
    await expect(ventana).toContainText("5.000 filas");
    const csv = "nombre,celular\nAna Prueba,3001234567\nLuis Prueba,+52 55 1234 5678\n";
    await ventana.getByLabel("Archivo de contactos").setInputFiles({ name: "base.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });

    await expect(ventana.getByText("Columnas del archivo")).toBeVisible();
    await expect(ventana.getByLabel("Columna del archivo para Nombre")).toBeVisible();
    await expect(ventana.getByText("El nombre es opcional")).toBeVisible();
    await expect(ventana.getByLabel("Columna del archivo para Celular")).toBeVisible();
    await expect(ventana.getByText("País de los celulares sin código")).toBeVisible();
    await expect(ventana.getByText("Origen Base de Datos")).toHaveCount(0); // el origen siempre es «Importación»
    await expect(ventana.getByText("Canal a Vincular *")).toBeVisible(); // la cuenta demo tiene varios canales
    await expect(ventana.getByText("Correo", { exact: true })).toHaveCount(0);
    await expect(ventana.getByText("Ciudad", { exact: true })).toHaveCount(0);

    const importar = ventana.getByRole("button", { name: /^Importar 2 contactos/ });
    await expect(importar).toBeDisabled(); // falta elegir el asesor
    await expect(ventana).toContainText("Elige a qué asesor se asignan.");
    await ventana.getByRole("combobox").filter({ hasText: "Elige un asesor" }).selectOption({ index: 1 });
    await expect(importar).toBeDisabled(); // falta el canal
    await expect(ventana).toContainText("Elige el canal a vincular.");
    await ventana.getByRole("combobox").filter({ hasText: "Elige un canal" }).selectOption({ index: 1 });
    await expect(importar).toBeEnabled();
  });
});
