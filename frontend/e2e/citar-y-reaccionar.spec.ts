import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P1-5: desde la burbuja se reacciona con un emoji o se cita el mensaje para responderle. La API se simula para controlar
 * el canal y la ventana de 24 h, y para ver exactamente qué se le pide al servidor.
 */
const PREGUNTA = {
  id: "q1",
  conversationId: "x",
  direction: "INBOUND",
  senderType: "CONTACT",
  senderUserId: null,
  type: "TEXT",
  body: "Quiero el plan Pro, ¿cuánto vale?",
  mediaUrl: null,
  payload: null,
  templateName: null,
  status: "RECEIVED",
  error: null,
  aiModel: null,
  createdAt: new Date(Date.UTC(2026, 10, 1, 8, 0)).toISOString(),
  reactions: [],
};

const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);

/** Abre el primer chat con la API simulada: canal de WhatsApp, y la ventana abierta o cerrada según se pida. */
async function abrirChat(page: Page, ventanaAbierta = true) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.channel = { ...json.channel, type: "WHATSAPP" };
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: ventanaAbierta ? null : new Date(Date.now() - 3_600_000).toISOString(), isOpen: ventanaAbierta };
      }
      await route.fulfill({ response: res, json });
    } catch {
      // Si la página ya se cerró o recargó mientras llegaba la respuesta (carrera de la prueba, no del producto), no hay a quién contestarle.
    }
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: [PREGUNTA] });
  });
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByText(PREGUNTA.body)).toBeVisible();
}

const burbuja = (page: Page) => page.locator("div.relative").filter({ hasText: PREGUNTA.body }).last();

test("al pasar el mouse, la carita junto al mensaje deja reaccionar sin abrir el menú", async ({ app }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("movil"), "En el móvil no hay mouse: ahí se usa el menú del mensaje");
  const pedidos: unknown[] = [];
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages\/q1\/reaction$/, async (route) => {
    const body = route.request().postDataJSON();
    pedidos.push(body);
    await route.fulfill({ json: body.emoji ? [{ emoji: body.emoji, actor: "USER" }] : [] });
  });
  await abrirChat(app);
  const carita = app.getByRole("button", { name: "Reaccionar a este mensaje" });
  const grupo = carita.locator("xpath=ancestor::div[contains(@class,'group-hover/burbuja:opacity-100')][1]");
  await expect(grupo).toHaveCSS("opacity", "0");
  await burbuja(app).hover();
  await expect(grupo).toHaveCSS("opacity", "1");
  await carita.click();
  await app.getByRole("button", { name: "Reaccionar con 👍" }).click();
  await expect(app.getByRole("img", { name: "Tu equipo reaccionó con 👍" })).toBeVisible();
  expect(pedidos).toEqual([{ emoji: "👍" }]);
});

test("reaccionar con un emoji lo pide al servidor y se ve pegado al mensaje; se puede quitar", async ({ app }) => {
  const pedidos: unknown[] = [];
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages\/q1\/reaction$/, async (route) => {
    const body = route.request().postDataJSON();
    pedidos.push(body);
    await route.fulfill({ json: body.emoji ? [{ emoji: body.emoji, actor: "USER" }] : [] });
  });
  await abrirChat(app);

  await burbuja(app).hover();
  await app.getByRole("button", { name: "Acciones del mensaje" }).first().click();
  await app.getByRole("button", { name: "Reaccionar con 👍" }).click();
  await expect(app.getByRole("img", { name: "Tu equipo reaccionó con 👍" })).toBeVisible();
  expect(pedidos).toEqual([{ emoji: "👍" }]);

  await app.getByRole("button", { name: "Acciones del mensaje" }).first().click();
  await app.getByRole("button", { name: "Quitar mi reacción 👍" }).click();
  await expect(app.getByRole("img", { name: /Tu equipo reaccionó con/ })).toHaveCount(0);
  expect(pedidos).toEqual([{ emoji: "👍" }, { emoji: null }]);
});

test("citar y responder muestra la cita, la manda con el mensaje y luego la quita", async ({ app }) => {
  const enviados: { body: string; replyToMessageId?: string }[] = [];
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const cuerpo = route.request().postDataJSON();
    enviados.push(cuerpo);
    await route.fulfill({
      json: { ...PREGUNTA, id: "r1", direction: "OUTBOUND", senderType: "USER", body: cuerpo.body, status: "SENT", payload: { replyTo: { id: "q1", preview: PREGUNTA.body, fromContact: true } } },
    });
  });
  await abrirChat(app);

  await app.getByRole("button", { name: "Acciones del mensaje" }).first().click();
  await app.getByRole("button", { name: "Citar y responder" }).click();
  await expect(app.getByText("Respondiendo a la persona")).toBeVisible();

  await caja(app).fill("Vale $120.000 al mes");
  await caja(app).press("Enter");
  await expect(app.getByText("Respondiendo a la persona")).toHaveCount(0);
  await expect(app.getByLabel("Mensaje citado")).toHaveCount(1);
  expect(enviados).toHaveLength(1);
  expect(enviados[0]).toMatchObject({ body: "Vale $120.000 al mes", replyToMessageId: "q1" });
});

test("quitar la cita antes de enviar manda la respuesta sin citar", async ({ app }) => {
  const enviados: { replyToMessageId?: string }[] = [];
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    enviados.push(route.request().postDataJSON());
    await route.fulfill({ json: { ...PREGUNTA, id: "r2", direction: "OUTBOUND", senderType: "USER", body: "Hola", status: "SENT" } });
  });
  await abrirChat(app);
  await app.getByRole("button", { name: "Acciones del mensaje" }).first().click();
  await app.getByRole("button", { name: "Citar y responder" }).click();
  await app.getByRole("button", { name: "Quitar la cita" }).click();
  await expect(app.getByText("Respondiendo a la persona")).toHaveCount(0);
  await caja(app).fill("Hola");
  await caja(app).press("Enter");
  await expect.poll(() => enviados.length).toBe(1);
  expect(enviados[0].replyToMessageId).toBeUndefined();
});

test("con la ventana de 24 h cerrada no se puede citar ni reaccionar, solo reenviar", async ({ app }) => {
  await abrirChat(app, false);
  await app.getByRole("button", { name: "Acciones del mensaje" }).first().click();
  await expect(app.getByRole("button", { name: "Reenviar", exact: true })).toBeVisible();
  await expect(app.getByRole("button", { name: "Citar y responder" })).toHaveCount(0);
  await expect(app.getByRole("button", { name: /Reaccionar con/ })).toHaveCount(0);
});
