import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Añadir contacto desde la bandeja: un botón en el encabezado abre una ventana con celular (obligatorio), correo, nombre y
 * apellidos, y la línea si la cuenta tiene varias. La creación se simula (no se llena la demostración de contactos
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

/** Responde cuántas líneas tiene la cuenta (la ventana pregunta la línea solo si hay más de una). */
async function simularLineas(page: Page, cuantas: number) {
  const channels = Array.from({ length: cuantas }, (_, i) => ({ id: `l${i + 1}`, type: "WHATSAPP", name: `Línea ${i + 1}`, displayIdentifier: `+57 300 000 000${i + 1}`, total: 0, mode: "API" as const }));
  await page.route(/\/api\/contacts\/stats/, (route) => route.fulfill({ status: 200, json: { total: 0, channels } }));
}

test.describe("Añadir contacto", () => {
  test("el botón está en el encabezado de la bandeja y abre la ventana con sus campos, sin títulos de sección ni género", async ({ app }) => {
    await simularLineas(app, 1);
    await abrirVentana(app);
    const v = ventana(app);
    await expect(v.getByLabel(/Número de celular/)).toBeVisible();
    await expect(v.getByLabel(/Dirección de email/)).toBeVisible();
    await expect(v.getByLabel(/^Nombre/)).toBeVisible();
    await expect(v.getByLabel(/^Apellidos/)).toBeVisible();
    await expect(v.getByText("Cómo contactarlo")).toHaveCount(0);
    await expect(v.getByText("Quién es")).toHaveCount(0);
    await expect(v.getByRole("radiogroup", { name: "Género" })).toHaveCount(0);
    await expect(v.getByText("no se realizará duplicidad en la base de datos", { exact: false })).toBeVisible();
    await expect(v.getByRole("button", { name: "Cancelar" })).toBeVisible();
  });

  test("lo que se puede pulsar muestra la manita y lo deshabilitado no", async ({ app }) => {
    await simularLineas(app, 1);
    await abrir(app, "/bandeja?vista=todas");
    await boton(app).click();
    const cursor = (el: import("@playwright/test").Locator) => el.evaluate((n) => getComputedStyle(n).cursor);
    expect(await cursor(ventana(app).getByRole("button", { name: "Cancelar" }))).toBe("pointer");
    expect(await cursor(ventana(app).getByRole("button", { name: "Continuar" }))).toBe("not-allowed");
  });

  test("el celular dice «Obligatorio» y los demás «Opcional»", async ({ app }) => {
    await simularLineas(app, 1);
    await abrirVentana(app);
    await expect(ventana(app).getByText("(Obligatorio)")).toHaveCount(1);
    await expect(ventana(app).getByText("(Opcional)")).toHaveCount(3);
  });

  test("«Continuar» espera al celular: con solo nombre o solo correo no se habilita", async ({ app }) => {
    await simularLineas(app, 1);
    await abrirVentana(app);
    await expect(continuar(app)).toBeDisabled();
    await ventana(app).getByLabel(/^Nombre/).fill("Ana");
    await ventana(app).getByLabel(/^Apellidos/).fill("Gómez");
    await ventana(app).getByLabel(/Dirección de email/).fill("ana@correo.co");
    await expect(continuar(app)).toBeDisabled();
    await ventana(app).getByLabel(/Número de celular/).fill("300 111 2233");
    await expect(continuar(app)).toBeEnabled();
    await ventana(app).getByLabel(/Número de celular/).fill("");
    await expect(continuar(app)).toBeDisabled();
  });

  test("con una sola línea no pregunta la línea y el contacto queda en ella", async ({ app }) => {
    await simularLineas(app, 1);
    const enviados = await simularAlta(app);
    await abrirVentana(app);
    const v = ventana(app);
    await expect(v.getByText("Canal a Vincular")).toHaveCount(0);
    await v.getByLabel(/Número de celular/).fill("  300 111 2233 ");
    await v.getByLabel(/Dirección de email/).fill("ana@correo.co");
    await v.getByLabel(/^Nombre/).fill(" Ana ");
    await v.getByLabel(/^Apellidos/).fill("Gómez Ruiz");
    await continuar(app).click();
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
    expect(enviados).toEqual([{ phone: "300 111 2233", email: "ana@correo.co", firstName: "Ana", lastName: "Gómez Ruiz", channelId: "l1" }]);
  });

  test("con varias líneas la línea es obligatoria y se envía la elegida", async ({ app }) => {
    await simularLineas(app, 2);
    const enviados = await simularAlta(app);
    await abrirVentana(app);
    const v = ventana(app);
    await v.getByLabel(/Número de celular/).fill("3001112233");
    await expect(continuar(app)).toBeDisabled();
    await v.locator("select").selectOption("l2");
    await expect(continuar(app)).toBeEnabled();
    await continuar(app).click();
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
    expect(enviados).toEqual([{ phone: "3001112233", channelId: "l2" }]);
  });

  test("si el contacto ya existía lo avisa y abre la misma persona", async ({ app }) => {
    await simularLineas(app, 1);
    await simularAlta(app, { personId: "cprueba1", created: false });
    await abrirVentana(app);
    await ventana(app).getByLabel(/Número de celular/).fill("3001112233");
    await continuar(app).click();
    await expect(app.getByText("Ese contacto ya existía: se abrió su ficha")).toBeVisible();
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
  });

  test("cancelar cierra la ventana y al abrirla otra vez está vacía", async ({ app }) => {
    await simularLineas(app, 1);
    await abrirVentana(app);
    await ventana(app).getByLabel(/^Nombre/).fill("Ana");
    await ventana(app).getByLabel(/Número de celular/).fill("3001112233");
    await ventana(app).getByRole("button", { name: "Cancelar" }).click();
    await expect(ventana(app)).toHaveCount(0);
    await boton(app).click();
    await expect(ventana(app).getByLabel(/^Nombre/)).toHaveValue("");
    await expect(ventana(app).getByLabel(/Número de celular/)).toHaveValue("");
  });

  test("Enter dentro del formulario continúa solo si hay celular", async ({ app }) => {
    await simularLineas(app, 1);
    const enviados = await simularAlta(app);
    await abrirVentana(app);
    await ventana(app).getByLabel(/^Nombre/).fill("Ana");
    await ventana(app).getByLabel(/^Nombre/).press("Enter");
    expect(enviados).toHaveLength(0);
    await ventana(app).getByLabel(/Número de celular/).fill("3001112233");
    await ventana(app).getByLabel(/Número de celular/).press("Enter");
    await expect(app).toHaveURL(/\/contactos\/cprueba1/);
    expect(enviados).toEqual([{ phone: "3001112233", firstName: "Ana", channelId: "l1" }]);
  });

  test("la página de Contactos usa la misma ventana", async ({ app }) => {
    await simularLineas(app, 1);
    await abrir(app, "/contactos");
    await app.getByRole("button", { name: "Nuevo contacto" }).click();
    await expect(ventana(app).getByLabel(/Número de celular/)).toBeVisible();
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
