import { abrir, expect, test } from "./fixtures";

/**
 * Importar Contactos: nombre y celular obligatorios, asesor opcional, varias etiquetas, país para los celulares sin código y nada de correo ni
 * ciudad. Solo llega hasta la revisión: no se importa nada de verdad.
 */
test.describe("Importar Contactos", () => {
  test("pide celular y canal; el asesor es opcional y las etiquetas se eligen de varias; ofrece el país y no pregunta por correo ni ciudad", async ({ app }) => {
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
    await expect(importar).toBeDisabled(); // falta el canal; el asesor no es obligatorio
    await expect(ventana).toContainText("Elige el canal a vincular.");
    await expect(ventana.getByText("Asesor *")).toHaveCount(0);
    await expect(ventana.getByRole("combobox").filter({ hasText: "Sin asesor" })).toBeVisible();
    await ventana.getByRole("combobox").filter({ hasText: "Elige un canal" }).selectOption({ index: 1 });
    await expect(importar).toBeEnabled();

    // Etiquetas: se pueden elegir varias y cada una queda como ficha que se quita.
    await ventana.getByRole("button", { name: /^Etiquetas/ }).click();
    const lista = app.getByRole("group", { name: "Etiquetas" });
    const opciones = lista.getByRole("checkbox");
    await opciones.nth(0).click();
    await opciones.nth(1).click();
    await app.keyboard.press("Escape");
    await expect(ventana.getByRole("button", { name: /^Quitar la etiqueta/ })).toHaveCount(2);
    await ventana.getByRole("button", { name: /^Quitar la etiqueta/ }).first().click();
    await expect(ventana.getByRole("button", { name: /^Quitar la etiqueta/ })).toHaveCount(1);
  });
});
