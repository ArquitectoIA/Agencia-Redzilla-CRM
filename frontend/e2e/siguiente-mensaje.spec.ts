import type { Page } from "@playwright/test";
import { abrir, expect, irAProgramar, test } from "./fixtures";

/**
 * Siguiente mensaje: la franja de arriba del chat deja programar un texto que sale solo al cliente. Con ventana de 24 h, la
 * hora tiene que ser antes de que cierre (2 minutos de margen). Se ve, se cambia y se cancela. La ventana y el servidor del
 * mensaje se simulan: los datos de demostración envejecen y aquí no debe salir nada hacia ningún cliente.
 */
const HORA = 3_600_000;
const MARGEN = 2 * 60_000;
const maria = /María Fernanda/;

type Ventana = { applies: boolean; expiresAt: string | null; isOpen: boolean };
const abierta = (horas: number): Ventana => ({ applies: true, isOpen: true, expiresAt: new Date(Date.now() + horas * HORA).toISOString() });

/** «2026-12-11T17:40» en la hora de Bogotá (UTC-5, sin horario de verano): el formato del campo de fecha y hora. */
const localBogota = (d: Date) => new Date(d.getTime() - 5 * HORA).toISOString().slice(0, 16);

interface Estado {
  pendiente: { id: string; runAt: string; body: string; status: "PENDING" | "SENDING" } | null;
  puts: { body: string; runAt: string }[];
  deletes: number;
}

async function simular(page: Page, ventana: Ventana, opciones: { pendiente?: Estado["pendiente"]; tarea?: object | null } = {}) {
  const estado: Estado = { pendiente: opciones.pendiente ?? null, puts: [], deletes: 0 };
  await page.route(/\/api\/conversations\/(?!counts)[^/?]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const respuesta = await route.fetch();
      const conversacion = await respuesta.json();
      await route.fulfill({ response: respuesta, json: { ...conversacion, send: { canSend: true, reason: null }, window: ventana } });
    } catch {
      /* La página se cerró con una petición en vuelo. */
    }
  });
  await page.route(/\/api\/conversations\/[^/]+\/next-message$/, async (route) => {
    const metodo = route.request().method();
    if (metodo === "PUT") {
      const datos = route.request().postDataJSON() as { body: string; runAt: string };
      estado.puts.push(datos);
      estado.pendiente = { id: "sm1", runAt: datos.runAt, body: datos.body, status: "PENDING" };
      return route.fulfill({ json: estado.pendiente });
    }
    if (metodo === "DELETE") {
      estado.deletes++;
      estado.pendiente = null;
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(estado.pendiente) });
  });
  await page.route(/\/api\/tasks\/next-action\//, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(opciones.tarea ?? null) }));
  return estado;
}

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: maria }).click();
}

const celular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
/** La invitación a programar: la franja amarilla en el escritorio; en el celular, la opción resaltada del menú ⋮. */
async function invitacionVisible(page: Page) {
  if (celular(page)) {
    await page.getByRole("button", { name: "Más opciones del chat" }).click();
    await expect(page.getByRole("menuitem", { name: "Programar", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
  } else await expect(page.getByRole("button", { name: "Programar", exact: true })).toBeVisible();
}
async function sinInvitacion(page: Page) {
  if (celular(page)) await expect(page.getByRole("button", { name: "Más opciones del chat" })).toHaveCount(0);
  else await expect(page.getByRole("button", { name: "Programar", exact: true })).toHaveCount(0);
}
const mensaje = (page: Page) => page.getByRole("textbox", { name: "Mensaje para el cliente" });
const hora = (page: Page) => page.getByLabel("Fecha y hora de envío");
const programar = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Programar", exact: true });

test.describe("Siguiente mensaje programado", () => {
  test("sin nada programado, la franja amarilla invita a programar", async ({ app }) => {
    await simular(app, abierta(10));
    await abrirChat(app);
    await invitacionVisible(app);
    await expect(app.getByText("Programe la siguiente acción")).toHaveCount(0);
  });

  test("la ventana pide el texto y la hora, y «Programar» espera a que haya texto", async ({ app }) => {
    await simular(app, abierta(10));
    await abrirChat(app);
    await irAProgramar(app);
    await expect(mensaje(app)).toBeVisible();
    await expect(hora(app)).toBeVisible();
    await expect(programar(app)).toBeDisabled();
    await mensaje(app).fill("Hola, ¿pudo revisar la propuesta?");
    await expect(programar(app)).toBeEnabled();
  });

  test("la hora más tarde posible es la del cierre de la ventana menos 2 minutos, y lo dice", async ({ app }) => {
    const ventana = abierta(10);
    await simular(app, ventana);
    await abrirChat(app);
    await irAProgramar(app);
    const tope = new Date(new Date(ventana.expiresAt!).getTime() - MARGEN);
    await expect(hora(app)).toHaveAttribute("max", localBogota(tope));
    await expect(app.getByText(/La ventana de 24 h cierra a las/)).toBeVisible();
  });

  test("una hora después del cierre avisa y no deja programar", async ({ app }) => {
    await simular(app, abierta(5));
    await abrirChat(app);
    await irAProgramar(app);
    await mensaje(app).fill("Hola");
    await expect(programar(app)).toBeEnabled();
    await hora(app).fill(localBogota(new Date(Date.now() + 6 * HORA)));
    await expect(app.getByText(/Elige una hora anterior al cierre de la ventana de 24 h/)).toBeVisible();
    await expect(programar(app)).toBeDisabled();
  });

  test("una hora que ya pasó avisa y no deja programar", async ({ app }) => {
    await simular(app, abierta(5));
    await abrirChat(app);
    await irAProgramar(app);
    await mensaje(app).fill("Hola");
    await hora(app).fill(localBogota(new Date(Date.now() - HORA)));
    await expect(app.getByText("Elige una hora que todavía no haya pasado")).toBeVisible();
    await expect(programar(app)).toBeDisabled();
  });

  test("programar manda el texto con una hora dentro del plazo y la franja muestra el mensaje programado", async ({ app }) => {
    const ventana = abierta(10);
    const estado = await simular(app, ventana);
    await abrirChat(app);
    await irAProgramar(app);
    await mensaje(app).fill("  Hola, ¿pudo revisar la propuesta?  ");
    await programar(app).click();
    await expect(app.getByRole("status").filter({ hasText: "Mensaje programado" })).toBeVisible();
    await expect(app.getByRole("status").getByText("Hola, ¿pudo revisar la propuesta?")).toBeVisible();
    expect(estado.puts).toHaveLength(1);
    expect(estado.puts[0].body).toBe("Hola, ¿pudo revisar la propuesta?");
    const sale = new Date(estado.puts[0].runAt).getTime();
    expect(sale).toBeGreaterThan(Date.now());
    expect(sale).toBeLessThanOrEqual(new Date(ventana.expiresAt!).getTime() - MARGEN);
  });

  test("«Cambiar» abre el formulario con el texto puesto y reemplaza al pendiente", async ({ app }) => {
    const estado = await simular(app, abierta(10), { pendiente: { id: "sm1", runAt: new Date(Date.now() + 2 * HORA).toISOString(), body: "Primer texto", status: "PENDING" } });
    await abrirChat(app);
    await expect(app.getByText("Primer texto")).toBeVisible();
    await app.getByRole("button", { name: "Cambiar" }).click();
    await expect(mensaje(app)).toHaveValue("Primer texto");
    await mensaje(app).fill("Texto nuevo");
    await programar(app).click();
    await expect(app.getByText("Texto nuevo")).toBeVisible();
    expect(estado.puts.at(-1)?.body).toBe("Texto nuevo");
  });

  test("«Cancelar» quita el mensaje programado y vuelve la invitación", async ({ app }) => {
    const estado = await simular(app, abierta(10), { pendiente: { id: "sm1", runAt: new Date(Date.now() + 2 * HORA).toISOString(), body: "Primer texto", status: "PENDING" } });
    await abrirChat(app);
    await app.getByRole("button", { name: "Cancelar el mensaje programado" }).click();
    await invitacionVisible(app);
    expect(estado.deletes).toBe(1);
  });

  test("con la ventana cerrada no se puede programar texto libre: la ventana lo explica y ofrece plantilla o flujo", async ({ app }) => {
    await simular(app, { applies: true, isOpen: false, expiresAt: new Date(Date.now() - 3 * HORA).toISOString() });
    await abrirChat(app);
    await irAProgramar(app);
    await expect(app.getByRole("radio", { name: /^Texto/ })).toBeDisabled();
    await expect(app.getByRole("radio", { name: /^Plantilla/ })).toHaveAttribute("aria-checked", "true");
    await expect(app.getByText(/con texto libre ya no da tiempo/)).toBeVisible();
  });

  test("en un canal sin ventana de 24 h no hay hora tope", async ({ app }) => {
    await simular(app, { applies: false, isOpen: true, expiresAt: null });
    await abrirChat(app);
    await irAProgramar(app);
    await expect(hora(app)).not.toHaveAttribute("max", /.+/);
    await expect(app.getByText(/La ventana de 24 h cierra a las/)).toHaveCount(0);
  });

  test("una tarea de siguiente acción de antes sigue a la vista, se puede marcar hecha o escribir el mensaje", async ({ app }) => {
    await simular(app, abierta(10), { tarea: { id: "t1", title: "Dar seguimiento", dueAt: new Date(Date.now() + 5 * HORA).toISOString(), status: "OPEN", isNextAction: true, suggestedByAi: false } });
    await abrirChat(app);
    await expect(app.getByText("Dar seguimiento")).toBeVisible();
    await expect(app.getByRole("button", { name: "Hecha" })).toBeVisible();
    await irAProgramar(app);
    await expect(mensaje(app)).toBeVisible();
  });

  test.describe("observador", () => {
    test.use({ rol: "observador" });
    test("no ve la franja: no puede programar", async ({ app }) => {
      await simular(app, abierta(10));
      await abrirChat(app);
      // Se espera a que el chat termine de cargar (si no, «no hay franja» pasaría antes de que ella pudiera aparecer).
      await app.waitForLoadState("networkidle");
      await app.waitForTimeout(1_500);
      await expect(app.getByRole("button", { name: "Ver ficha" }).first()).toBeVisible();
      await sinInvitacion(app);
    });
  });
});
