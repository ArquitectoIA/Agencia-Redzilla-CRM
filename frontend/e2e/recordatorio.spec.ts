import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Programar recordatorio: «Programar recordatorio…» en el menú ⋯ del chat abre una ventana donde se elige el día y la hora
 * y qué se envía (un flujo o una plantilla de WhatsApp). La fila muestra un icono mientras el recordatorio espera y lo
 * pone en rojo si falló. Las plantillas son las reales de la demostración; los flujos (la demostración no tiene) y los
 * fallos se simulan. Se usa el clic derecho porque funciona en los cinco anchos. Cada prueba deja todo como estaba.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const maria = /María Fernanda/;
const ventana = (page: Page) => page.getByRole("dialog", { name: /Programar recordatorio/ });
const programar = (page: Page) => ventana(page).getByRole("button", { name: "Programar", exact: true });

async function abrirVentana(page: Page, nombre = maria) {
  await fila(page, nombre).click({ button: "right" });
  await page.getByRole("menuitem", { name: /Programar recordatorio/ }).click();
  await expect(ventana(page)).toBeVisible();
}

/** Quita los recordatorios que haya en el chat (pendientes o fallidos) desde la propia ventana. */
async function limpiar(page: Page, nombre = maria) {
  await abrir(page, "/bandeja?vista=todas");
  await abrirVentana(page, nombre);
  await expect(ventana(page).getByRole("button", { name: "Programar", exact: true })).toBeVisible();
  const quitar = ventana(page).getByRole("button", { name: /^(Cancelar el recordatorio|Descartar el aviso)/ });
  while ((await quitar.count()) > 0) {
    const antes = await quitar.count();
    await quitar.first().click();
    await expect(quitar).toHaveCount(antes - 1);
  }
}

test.describe("Programar recordatorio", () => {
  test("el menú lo ofrece y la ventana pide día, hora y qué enviar; «Programar» espera a elegir", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirVentana(app);
    const v = ventana(app);
    await expect(v.getByLabel("Día")).toBeVisible();
    await expect(v.getByLabel("Hora")).toHaveValue("09:00");
    await expect(v.getByRole("radio", { name: "Enviar flujo" })).toBeVisible();
    await expect(v.getByRole("radio", { name: "Enviar plantilla de mensaje" })).toHaveAttribute("aria-checked", "true");
    await expect(programar(app)).toBeDisabled();
    await v.getByRole("combobox", { name: "Plantilla" }).selectOption({ label: "seguimiento_general (es)" });
    await expect(programar(app)).toBeEnabled();
  });

  test("por defecto propone mañana, no hoy", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirVentana(app);
    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    // Año/mes/día, como se pidió: 2026/12/05.
    const esperado = `${manana.getFullYear()}/${String(manana.getMonth() + 1).padStart(2, "0")}/${String(manana.getDate()).padStart(2, "0")}`;
    await expect(ventana(app).getByLabel("Día")).toHaveValue(esperado);
  });

  test("una hora que ya pasó avisa y no deja programar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirVentana(app);
    const v = ventana(app);
    await v.getByRole("combobox", { name: "Plantilla" }).selectOption({ label: "seguimiento_general (es)" });
    await expect(programar(app)).toBeEnabled();
    await v.getByLabel("Día").fill("2020/01/01");
    await expect(v.getByRole("alert")).toContainText("todavía no hayan pasado");
    await expect(programar(app)).toBeDisabled();
  });

  test("programar una plantilla: aviso breve, icono en la fila y se puede cancelar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      await abrirVentana(app);
      await ventana(app).getByRole("combobox", { name: "Plantilla" }).selectOption({ label: "seguimiento_general (es)" });
      await programar(app).click();
      await expect(app.getByText("Recordatorio programado correctamente")).toBeVisible();
      await expect(ventana(app)).toHaveCount(0);
      await expect(fila(app, maria).getByRole("img", { name: "Recordatorio programado" })).toBeVisible();

      // Al volver a abrir, el recordatorio aparece en la lista de los ya programados y se puede cancelar.
      await abrirVentana(app);
      await expect(ventana(app).getByText("Ya programados en este chat")).toBeVisible();
      await ventana(app).getByRole("button", { name: /Cancelar el recordatorio seguimiento_general/ }).click();
      await expect(ventana(app).getByText("Ya programados en este chat")).toHaveCount(0);
      await ventana(app).getByRole("button", { name: "Cancelar", exact: true }).click();
      await expect(fila(app, maria).getByRole("img", { name: "Recordatorio programado" })).toHaveCount(0);
    } finally {
      await limpiar(app);
    }
  });

  test("enviar un flujo: lista los flujos activos y manda el elegido con la fecha en formato universal", async ({ app }) => {
    let enviado: Record<string, unknown> | null = null;
    await app.route(/\/api\/reminders\/flows$/, (route) => route.fulfill({ json: [{ id: "f1", name: "Bienvenida" }, { id: "f2", name: "Reactivación" }] }));
    await app.route(/\/api\/conversations\/[a-z0-9]+\/reminders$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      enviado = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: { id: "r1" } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirVentana(app);
    const v = ventana(app);
    await v.getByRole("radio", { name: "Enviar flujo" }).click();
    await expect(v.getByRole("option", { name: "Reactivación" })).toBeAttached();
    await v.getByLabel("Día").fill("2030/05/06");
    await v.getByLabel("Hora").fill("14:30");
    await v.getByRole("combobox", { name: "Flujo" }).selectOption({ label: "Reactivación" });
    await programar(app).click();
    await expect(app.getByText("Recordatorio programado correctamente")).toBeVisible();
    expect(enviado).toEqual({ kind: "FLOW", automationId: "f2", runAt: new Date("2030-05-06T14:30:00").toISOString() });
  });

  test("sin flujos activos lo explica", async ({ app }) => {
    await app.route(/\/api\/reminders\/flows$/, (route) => route.fulfill({ json: [] }));
    await abrir(app, "/bandeja?vista=todas");
    await abrirVentana(app);
    await ventana(app).getByRole("radio", { name: "Enviar flujo" }).click();
    await expect(ventana(app).getByText("No hay flujos activos")).toBeVisible();
    await expect(programar(app)).toBeDisabled();
  });

  test("cambiar de flujo a plantilla borra lo elegido", async ({ app }) => {
    await app.route(/\/api\/reminders\/flows$/, (route) => route.fulfill({ json: [{ id: "f1", name: "Bienvenida" }] }));
    await abrir(app, "/bandeja?vista=todas");
    await abrirVentana(app);
    const v = ventana(app);
    await v.getByRole("radio", { name: "Enviar flujo" }).click();
    await v.getByRole("combobox", { name: "Flujo" }).selectOption({ label: "Bienvenida" });
    await expect(programar(app)).toBeEnabled();
    await v.getByRole("radio", { name: "Enviar plantilla de mensaje" }).click();
    await expect(programar(app)).toBeDisabled();
  });

  test("si un recordatorio falló, la fila lo marca en rojo y la ventana dice por qué", async ({ app }) => {
    // El servidor de la demostración no tiene un recordatorio fallido: se simula en la lista y en la ventana.
    await app.route(/\/api\/conversations\?.*$/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.items = json.items.map((c: { person: { name: string | null } }) => (c.person.name?.includes("María") ? { ...c, reminders: { pending: 0, failed: 1, nextAt: null } } : c));
      await route.fulfill({ response: res, json });
    });
    await app.route(/\/api\/conversations\/[a-z0-9]+\/reminders$/, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: [{ id: "r9", runAt: "2026-12-01T14:00:00Z", kind: "TEMPLATE", label: "seguimiento_general", status: "FAILED", error: "No se pudo entregar: ventana cerrada" }] })
        : route.fallback(),
    );
    await abrir(app, "/bandeja?vista=todas");
    await expect(fila(app, maria).getByRole("img", { name: "Falló un recordatorio programado" })).toBeVisible();
    await abrirVentana(app);
    await expect(ventana(app).getByText(/No se pudo enviar.*ventana cerrada/)).toBeVisible();
    await expect(ventana(app).getByRole("button", { name: "Descartar el aviso de seguimiento_general" })).toBeVisible();
  });

  test("la hora se guarda como la escribió quien programa (no se corre por la zona horaria)", async ({ app }) => {
    let enviado: { runAt?: string } | null = null;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/reminders$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      enviado = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: { id: "r1" } });
    });
    await abrir(app, "/bandeja?vista=todas");
    await abrirVentana(app);
    const v = ventana(app);
    await v.getByLabel("Día").fill("2031/03/04");
    await v.getByLabel("Hora").fill("08:15");
    await v.getByRole("combobox", { name: "Plantilla" }).selectOption({ label: "reactivacion (es)" });
    await programar(app).click();
    await expect(app.getByText("Recordatorio programado correctamente")).toBeVisible();
    const local = new Date(enviado!.runAt!);
    expect([local.getFullYear(), local.getMonth() + 1, local.getDate(), local.getHours(), local.getMinutes()]).toEqual([2031, 3, 4, 8, 15]);
  });
});

test.describe("Programar recordatorio: quien solo puede mirar", () => {
  test.use({ rol: "observador" });

  test("no ve la opción", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await expect(fila(app, maria)).toBeVisible();
    await fila(app, maria).click({ button: "right" });
    await expect(app.getByRole("menu")).toBeVisible();
    await expect(app.getByRole("menuitem", { name: /Programar recordatorio/ })).toHaveCount(0);
  });
});
