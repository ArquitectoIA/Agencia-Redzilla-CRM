import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Añadir contacto desde la bandeja: un botón en el encabezado abre una ventana con teléfono, correo, nombre, apellidos y
 * género. Todo es opcional salvo un teléfono o un correo. La creación se simula (no se llena la demostración de contactos
 * de prueba); el servidor se prueba aparte con pruebas de Vitest.
 */
const boton = (page: Page) => page.getByRole("button", { name: "Añadir contacto" });
const ventana = (page: Page) => page.getByRole("dialog", { name: /Nuevo contacto/ });
const continuar = (page: Page) => ventana(page).getByRole("button", { name: "Continuar" });

async function simularAlta(page: Page, respuesta: { personId: string; created: boolean } = { personId: "cprueba1", created: true }) {
  const enviados: Record<string, unknown>[] = [];
  await page.route(/\/api\/contacts$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    enviados.push(route.request().postDataJSON());
    await route.fulfill({ status: 201, json: respuesta });
  });
  // La ficha del contacto de prueba no existe: se contesta vacía para no ensuciar la prueba con errores.
  await page.route(/\/api\/contacts\/cprueba1$/, (route) => route.fulfill({ status: 404, json: { message: "Contacto no encontrado" } }));
  return enviados;
}

async function abrirVentana(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await boton(page).click();
  await expect(ventana(page)).toBeVisible();
}

test.describe("Añadir contacto", () => {
  test("el botón está en el encabezado de la bandeja y abre la ventana con todos los campos", async ({ app }) => {
    await abrirVentana(app);
    const v = ventana(app);
    await expect(v.getByLabel(/Número de teléfono/)).toBeVisible();
    await expect(v.getByLabel(/Dirección de email/)).toBeVisible();
    await expect(v.getByLabel(/^Nombre/)).toBeVisible();
    await expect(v.getByLabel(/^Apellidos/)).toBeVisible();
    await expect(v.getByRole("radiogroup", { name: "Género" })).toBeVisible();
    await expect(v.getByRole("button", { name: "Cancelar" })).toBeVisible();
  });

  test("lo que se puede pulsar muestra la manita y lo deshabilitado no", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await boton(app).click();
    const cursor = (el: import("@playwright/test").Locator) => el.evaluate((n) => getComputedStyle(n).cursor);
    expect(await cursor(ventana(app).getByRole("radio", { name: "Femenino" }))).toBe("pointer");
    expect(await cursor(ventana(app).getByRole("button", { name: "Cancelar" }))).toBe("pointer");
    expect(await cursor(ventana(app).getByRole("button", { name: "Continuar" }))).toBe("not-allowed");
  });

  test("los campos dicen que son opcionales y el género arranca en «Desconocido»", async ({ app }) => {
    await abrirVentana(app);
    await expect(ventana(app).getByText("(Opcional)")).toHaveCount(4);
    await expect(ventana(app).getByRole("radio", { name: "Desconocido" })).toHaveAttribute("aria-checked", "true");
  });

  test("«Continuar» espera a que haya un teléfono o un correo; con solo nombre no se habilita", async ({ app }) => {
    await abrirVentana(app);
    await expect(continuar(app)).toBeDisabled();
    await expect(ventana(app).getByText("Escribe al menos un teléfono o un correo para continuar.")).toBeVisible();
    await ventana(app).getByLabel(/^Nombre/).fill("Ana");
    await ventana(app).getByLabel(/^Apellidos/).fill("Gómez");
    await expect(continuar(app)).toBeDisabled();
    await ventana(app).getByLabel(/Número de teléfono/).fill("300 111 2233");
    await expect(continuar(app)).toBeEnabled();
    await ventana(app).getByLabel(/Número de teléfono/).fill("");
    await expect(continuar(app)).toBeDisabled();
    await ventana(app).getByLabel(/Dirección de email/).fill("ana@correo.co");
    await expect(continuar(app)).toBeEnabled();
  });

  test("envía lo escrito por separado, recortado, y abre la ficha del contacto", async ({ app }) => {
    const enviados = await simularAlta(app);
    await abrirVentana(app);
    const v = ventana(app);
    await v.getByLabel(/Número de teléfono/).fill("  300 111 2233 ");
    await v.getByLabel(/Dirección de email/).fill("ana@correo.co");
    await v.getByLabel(/^Nombre/).fill(" Ana ");
    await v.getByLabel(/^Apellidos/).fill("Gómez Ruiz");
    await v.getByRole("radio", { name: "Femenino" }).click();
    await expect(v.getByRole("radio", { name: "Femenino" })).toHaveAttribute("aria-checked", "true");
    await expect(v.getByRole("radio", { name: "Desconocido" })).toHaveAttribute("aria-checked", "false");
    await continuar(app).click();
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
    expect(enviados).toEqual([{ phone: "300 111 2233", email: "ana@correo.co", firstName: "Ana", lastName: "Gómez Ruiz", gender: "FEMALE" }]);
  });

  test("lo que se deja en blanco no se envía, y «Desconocido» no manda género", async ({ app }) => {
    const enviados = await simularAlta(app);
    await abrirVentana(app);
    await ventana(app).getByLabel(/Número de teléfono/).fill("3001112233");
    await continuar(app).click();
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
    expect(enviados).toEqual([{ phone: "3001112233" }]);
  });

  test("si el contacto ya existía lo avisa y abre la misma persona", async ({ app }) => {
    await simularAlta(app, { personId: "cprueba1", created: false });
    await abrirVentana(app);
    await ventana(app).getByLabel(/Número de teléfono/).fill("3001112233");
    await continuar(app).click();
    await expect(app.getByText("Ese contacto ya existía: se abrió su ficha")).toBeVisible();
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
  });

  test("cancelar cierra la ventana y al abrirla otra vez está vacía", async ({ app }) => {
    await abrirVentana(app);
    await ventana(app).getByLabel(/^Nombre/).fill("Ana");
    await ventana(app).getByLabel(/Número de teléfono/).fill("3001112233");
    await ventana(app).getByRole("radio", { name: "Masculino" }).click();
    await ventana(app).getByRole("button", { name: "Cancelar" }).click();
    await expect(ventana(app)).toHaveCount(0);
    await boton(app).click();
    await expect(ventana(app).getByLabel(/^Nombre/)).toHaveValue("");
    await expect(ventana(app).getByLabel(/Número de teléfono/)).toHaveValue("");
    await expect(ventana(app).getByRole("radio", { name: "Desconocido" })).toHaveAttribute("aria-checked", "true");
  });

  test("Enter dentro del formulario continúa solo si hay teléfono o correo", async ({ app }) => {
    const enviados = await simularAlta(app);
    await abrirVentana(app);
    await ventana(app).getByLabel(/^Nombre/).fill("Ana");
    await ventana(app).getByLabel(/^Nombre/).press("Enter");
    expect(enviados).toHaveLength(0);
    await ventana(app).getByLabel(/Dirección de email/).fill("ana@correo.co");
    await ventana(app).getByLabel(/Dirección de email/).press("Enter");
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
    expect(enviados).toEqual([{ email: "ana@correo.co", firstName: "Ana" }]);
  });

  test("la página de Contactos usa la misma ventana", async ({ app }) => {
    await abrir(app, "/contactos");
    await app.getByRole("button", { name: "Nuevo contacto" }).click();
    await expect(ventana(app).getByRole("radiogroup", { name: "Género" })).toBeVisible();
    await expect(ventana(app).getByLabel(/^Apellidos/)).toBeVisible();
  });
});

test.describe("Añadir contacto: quien solo puede mirar", () => {
  test.use({ rol: "observador" });

  test("no ve el botón", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(app.getByRole("button", { name: "Configuración de la bandeja" })).toBeVisible();
    await expect(boton(app)).toHaveCount(0);
  });
});
