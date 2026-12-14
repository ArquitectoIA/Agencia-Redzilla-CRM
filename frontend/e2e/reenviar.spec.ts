import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Reenviar mensajes: desde el menú de un mensaje se entra en un modo de selección, se marcan los que se quieren, se eligen los chats de
 * destino y al final se ve qué salió en cada uno. La API se simula para controlar los mensajes y ver exactamente qué se le pide al servidor.
 */
const base = { conversationId: "x", senderUserId: null, mediaUrl: null, payload: null, templateName: null, error: null, aiModel: null, reactions: [] };
const MENSAJES = [
  { ...base, id: "q1", direction: "INBOUND", senderType: "CONTACT", type: "TEXT", body: "Mi dirección es Calle 10 # 5-20", status: "RECEIVED", createdAt: new Date(Date.UTC(2026, 10, 1, 8, 0)).toISOString() },
  { ...base, id: "q2", direction: "INBOUND", senderType: "CONTACT", type: "IMAGE", body: "Foto del local", status: "RECEIVED", attachment: { id: "a1", kind: "IMAGE", mimeType: "image/jpeg", fileName: "local.jpg" }, createdAt: new Date(Date.UTC(2026, 10, 1, 8, 1)).toISOString() },
  { ...base, id: "q3", direction: "OUTBOUND", senderType: "USER", type: "TEMPLATE", body: "Plantilla de bienvenida", templateName: "bienvenida", status: "SENT", createdAt: new Date(Date.UTC(2026, 10, 1, 8, 2)).toISOString() },
  { ...base, id: "q4", direction: "OUTBOUND", senderType: "USER", type: "TEXT", body: "Este no salió", status: "FAILED", error: "Media upload error", createdAt: new Date(Date.UTC(2026, 10, 1, 8, 3)).toISOString() },
  { ...base, id: "q5", direction: "OUTBOUND", senderType: "USER", type: "TEXT", body: "Te lo reenviaron antes", payload: { forwarded: true }, status: "SENT", createdAt: new Date(Date.UTC(2026, 10, 1, 8, 4)).toISOString() },
];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function abrirChat(page: Page, ventanaAbierta = true) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const res = await route.fetch();
    const json = await res.json();
    if (json?.send) {
      json.channel = { ...json.channel, type: "WHATSAPP" };
      json.send = { canSend: ventanaAbierta, reason: ventanaAbierta ? null : "WINDOW_CLOSED" };
      json.window = { applies: true, expiresAt: ventanaAbierta ? null : new Date(Date.now() - 3_600_000).toISOString(), isOpen: ventanaAbierta };
    }
    await route.fulfill({ response: res, json });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: MENSAJES });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages\/q2\/media$/, (route) => route.fulfill({ body: PNG, contentType: "image/png" }));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByText(MENSAJES[0]!.body)).toBeVisible();
}

const burbuja = (page: Page, texto: string) => page.locator('div[class*="group/burbuja"]').filter({ hasText: texto }).last();

async function reenviarDesde(page: Page, texto: string) {
  await burbuja(page, texto).hover();
  await burbuja(page, texto).getByRole("button", { name: "Acciones del mensaje" }).click();
  await page.getByRole("button", { name: "Reenviar", exact: true }).click();
}

test("«Reenviar» entra en el modo de selección con ese mensaje marcado, aunque la ventana de 24 h esté cerrada", async ({ app }) => {
  await abrirChat(app, false);
  await reenviarDesde(app, MENSAJES[0]!.body);
  await expect(app.getByRole("toolbar", { name: "Reenviar mensajes" })).toBeVisible();
  await expect(app.getByRole("status").filter({ hasText: "1 seleccionado" })).toBeVisible();
  await expect(app.getByRole("checkbox", { name: "Seleccionar mensaje", checked: true })).toHaveCount(1);
});

test("en la selección la barra de «Reenviar» va abajo, llamativa, sin chocar con la flecha de la ficha, y lo escrito no se pierde", async ({ app }) => {
  await abrirChat(app, true);
  await app.getByPlaceholder(/Escribe un mensaje/).fill("borrador a medias");
  await reenviarDesde(app, MENSAJES[0]!.body);
  const barra = app.getByRole("toolbar", { name: "Reenviar mensajes" });
  const boton = barra.getByRole("button", { name: "Reenviar" });
  await expect(boton).toBeVisible();
  // Abajo del todo de la pantalla, donde estaba el campo de escribir.
  const caja = (await boton.boundingBox())!;
  expect(caja.y + caja.height).toBeGreaterThan(app.viewportSize()!.height - 40);
  expect(caja.height).toBeGreaterThanOrEqual(44);
  await expect(app.getByPlaceholder(/Escribe un mensaje/)).toBeHidden();
  // La flecha de la ficha no lo tapa.
  const flecha = (await app.getByRole("button", { name: /Ocultar ficha|Ver ficha/ }).boundingBox())!;
  const seCruzan = caja.x < flecha.x + flecha.width && caja.x + caja.width > flecha.x && caja.y < flecha.y + flecha.height && caja.y + caja.height > flecha.y;
  expect(seCruzan).toBe(false);
  await boton.click({ trial: true });
  // Al cancelar vuelve el campo con lo que había escrito.
  await app.getByRole("button", { name: "Cancelar selección" }).click();
  await expect(app.getByPlaceholder(/Escribe un mensaje/)).toHaveValue("borrador a medias");
});

test("al pasar el mouse, la flecha junto al mensaje entra en la selección con ese mensaje marcado", async ({ app }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("movil"), "En el móvil no hay mouse: ahí se usa el menú del mensaje");
  await abrirChat(app, true);
  const atajo = burbuja(app, MENSAJES[0]!.body).getByRole("button", { name: "Reenviar este mensaje" });
  const grupo = atajo.locator("xpath=ancestor::div[contains(@class,'group-hover/burbuja:opacity-100')][1]");
  // Escondido hasta que se pasa el mouse, y visible de verdad (no solo «presente») al pasarlo.
  await expect(grupo).toHaveCSS("opacity", "0");
  await burbuja(app, MENSAJES[0]!.body).hover();
  await expect(grupo).toHaveCSS("opacity", "1");
  await atajo.click();
  await expect(app.getByRole("toolbar", { name: "Reenviar mensajes" })).toBeVisible();
  await expect(app.getByRole("status").filter({ hasText: "1 seleccionado" })).toBeVisible();
});

test("solo se pueden marcar los mensajes reenviables: texto e imagen, no plantillas ni los que fallaron", async ({ app }) => {
  await abrirChat(app);
  await reenviarDesde(app, MENSAJES[0]!.body);
  // Reenviables: la dirección, la foto y el que ya estaba reenviado (3). No: la plantilla y el que falló.
  await expect(app.getByRole("checkbox", { name: "Seleccionar mensaje" })).toHaveCount(3);
  await app.getByText("Foto del local").click();
  await expect(app.getByRole("status").filter({ hasText: "2 seleccionados" })).toBeVisible();
  await app.getByText("Foto del local").click();
  await expect(app.getByRole("status").filter({ hasText: "1 seleccionado" })).toBeVisible();
});

test("cancelar la selección no manda nada y quita las casillas", async ({ app }) => {
  const pedidos: unknown[] = [];
  await app.route(/\/forward$/, async (route) => {
    pedidos.push(route.request().postDataJSON());
    await route.fulfill({ json: { results: [] } });
  });
  await abrirChat(app);
  await reenviarDesde(app, MENSAJES[0]!.body);
  await app.getByRole("button", { name: "Cancelar selección" }).click();
  await expect(app.getByRole("toolbar", { name: "Reenviar mensajes" })).toHaveCount(0);
  await expect(app.getByRole("checkbox", { name: "Seleccionar mensaje" })).toHaveCount(0);
  expect(pedidos).toEqual([]);
});

test("reenviar dos mensajes a dos chats pide lo marcado al servidor y muestra qué salió en cada chat", async ({ app }) => {
  const pedidos: { messageIds: string[]; destinationIds: string[]; clientId: string }[] = [];
  await app.route(/\/forward$/, async (route) => {
    const cuerpo = route.request().postDataJSON();
    pedidos.push(cuerpo);
    await route.fulfill({
      json: {
        results: [
          { conversationId: cuerpo.destinationIds[0], sent: 2, failed: [] },
          { conversationId: cuerpo.destinationIds[1], sent: 0, failed: [], blocked: { code: "WINDOW_CLOSED", message: "No se envió porque la ventana de 24 h cerró. Envía una plantilla." } },
        ],
      },
    });
  });
  await abrirChat(app);
  await reenviarDesde(app, MENSAJES[0]!.body);
  await app.getByText("Foto del local").click();
  await app.getByRole("button", { name: "Reenviar", exact: true }).last().click();

  const dialogo = app.getByRole("dialog");
  await expect(dialogo.getByText("2 mensajes · elige hasta 5 chats")).toBeVisible();
  const chats = dialogo.getByRole("checkbox");
  await expect(chats.first()).toBeVisible();
  const enviar = dialogo.getByRole("button", { name: "Reenviar", exact: true });
  await expect(enviar).toBeDisabled();
  await chats.nth(0).click();
  await chats.nth(1).click();
  await dialogo.getByRole("button", { name: "Reenviar a 2 chats" }).click();

  await expect(dialogo.getByText("Algunos chats no recibieron todo:")).toBeVisible();
  await expect(dialogo.getByText("Enviado (2 mensajes)")).toBeVisible();
  await expect(dialogo.getByText(/No se envió: No se envió porque la ventana de 24 h cerró/)).toBeVisible();
  expect(pedidos).toHaveLength(1);
  expect(pedidos[0]!.messageIds).toEqual(["q1", "q2"]);
  expect(pedidos[0]!.destinationIds).toHaveLength(2);
  expect(pedidos[0]!.clientId.length).toBeGreaterThanOrEqual(8);

  await dialogo.getByRole("button", { name: "Listo" }).click();
  await expect(app.getByRole("toolbar", { name: "Reenviar mensajes" })).toHaveCount(0);
});

test("mientras el envío tarda (video pesado), la ventana avisa que se está comprimiendo y que no hay que cerrarla", async ({ app }) => {
  let soltar: () => void = () => undefined;
  const espera = new Promise<void>((r) => (soltar = r));
  await app.route(/\/forward$/, async (route) => {
    await espera;
    const cuerpo = route.request().postDataJSON();
    await route.fulfill({ json: { results: cuerpo.destinationIds.map((id: string) => ({ conversationId: id, sent: 1, failed: [] })) } });
  });
  await abrirChat(app);
  await reenviarDesde(app, MENSAJES[0]!.body);
  await app.getByRole("button", { name: "Reenviar", exact: true }).last().click();
  const dialogo = app.getByRole("dialog");
  const chats = dialogo.getByRole("checkbox");
  await expect(chats.first()).toBeVisible();
  await expect(dialogo.getByRole("status")).toHaveCount(0);
  await chats.nth(0).click();
  await dialogo.getByRole("button", { name: "Reenviar a 1 chat" }).click();
  await expect(dialogo.getByText(/se comprime antes de salir y puede tardar un par de minutos/)).toBeVisible();
  soltar();
  await expect(dialogo.getByText("Enviado (1 mensaje)")).toBeVisible();
  await expect(dialogo.getByText(/se comprime antes de salir/)).toHaveCount(0);
});

/** Una lista de chats simulada para la búsqueda «zz»: así se controla cuántos hay y se puede colar el chat de origen. */
const chatFalso = (id: string, nombre: string) => ({
  id,
  accountId: "a",
  personId: `p-${id}`,
  channelId: "ch",
  assigneeId: null,
  status: "OPEN",
  unreadCount: 0,
  lastMessageAt: new Date().toISOString(),
  lastMessagePreview: null,
  lastInboundAt: null,
  awaitingSince: null,
  slaDueAt: null,
  firstResponseAt: null,
  aiEnabled: false,
  aiState: "PAUSED",
  summary: null,
  priority: 0,
  referral: null,
  createdAt: new Date().toISOString(),
  person: { id: `p-${id}`, name: nombre, avatarUrl: null, score: null, blockedAt: null, identifiers: [{ type: "PHONE", value: "573001234567" }], tags: [] },
  channel: { id: "ch", type: "WHATSAPP", name: "WhatsApp Ventas", displayIdentifier: null },
});

async function simularLista(page: Page, items: (origen: string) => ReturnType<typeof chatFalso>[]) {
  const origen = page.url().split("/bandeja/")[1]!.split(/[?#]/)[0]!;
  await page.route(/\/api\/conversations\?.*search=zz/, (route) => route.fulfill({ json: { items: items(origen), nextCursor: null } }));
}

test("el chat de origen no aparece como destino y el buscador filtra", async ({ app }) => {
  await abrirChat(app);
  await simularLista(app, (origen) => [chatFalso(origen, "Chat de origen"), chatFalso("d1", "Ana Destino"), chatFalso("d2", "Luis Destino")]);
  await reenviarDesde(app, MENSAJES[0]!.body);
  await app.getByRole("button", { name: "Reenviar", exact: true }).last().click();
  const dialogo = app.getByRole("dialog");
  await dialogo.getByLabel("Buscar chat").fill("zz");
  await expect(dialogo.getByRole("checkbox", { name: "Ana Destino" })).toBeVisible();
  await expect(dialogo.getByRole("checkbox", { name: "Luis Destino" })).toBeVisible();
  await expect(dialogo.getByRole("checkbox", { name: "Chat de origen" })).toHaveCount(0);
  await dialogo.getByLabel("Buscar chat").fill("zzzz-no-existe");
  await app.unroute(/\/api\/conversations\?.*search=zz/);
  await app.route(/\/api\/conversations\?.*search=zzzz/, (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await expect(dialogo.getByText("No hay chats con ese nombre o teléfono.")).toBeVisible();
});

test("no se pueden elegir más de 5 chats", async ({ app }) => {
  await abrirChat(app);
  await simularLista(app, () => Array.from({ length: 7 }, (_, i) => chatFalso(`d${i}`, `Destino ${i + 1}`)));
  await reenviarDesde(app, MENSAJES[0]!.body);
  await app.getByRole("button", { name: "Reenviar", exact: true }).last().click();
  const dialogo = app.getByRole("dialog");
  await dialogo.getByLabel("Buscar chat").fill("zz");
  await expect(dialogo.getByRole("checkbox", { name: "Destino 7" })).toBeVisible();
  for (let i = 1; i <= 5; i++) await dialogo.getByRole("checkbox", { name: `Destino ${i}` }).click();
  await expect(dialogo.getByText("Llegaste al máximo de 5 chats por reenvío.")).toBeVisible();
  await expect(dialogo.getByRole("checkbox", { name: "Destino 6" })).toBeDisabled();
  await expect(dialogo.getByRole("button", { name: "Reenviar a 5 chats" })).toBeEnabled();
  // Desmarcar uno libera un lugar.
  await dialogo.getByRole("checkbox", { name: "Destino 1" }).click();
  await expect(dialogo.getByRole("checkbox", { name: "Destino 6" })).toBeEnabled();
});

test("si el servidor falla, avisa y deja el diálogo abierto para reintentar", async ({ app }) => {
  await app.route(/\/forward$/, (route) => route.fulfill({ status: 500, json: { message: "Error interno" } }));
  await abrirChat(app);
  await reenviarDesde(app, MENSAJES[0]!.body);
  await app.getByRole("button", { name: "Reenviar", exact: true }).last().click();
  const dialogo = app.getByRole("dialog");
  await dialogo.getByRole("checkbox").first().click();
  await dialogo.getByRole("button", { name: "Reenviar a 1 chat" }).click();
  await expect(app.getByText("No se pudo reenviar")).toBeVisible();
  await expect(dialogo.getByRole("button", { name: "Reenviar a 1 chat" })).toBeEnabled();
});

test("un mensaje reenviado muestra «Reenviado» dentro del CRM", async ({ app }) => {
  await abrirChat(app);
  await expect(burbuja(app, "Te lo reenviaron antes").getByText("Reenviado")).toBeVisible();
  await expect(burbuja(app, MENSAJES[0]!.body).getByText("Reenviado")).toHaveCount(0);
});

test.describe("el observador", () => {
  test.use({ rol: "observador" });
  test("no ve «Reenviar» porque no puede escribir", async ({ app }) => {
    await abrirChat(app);
    await expect(app.getByRole("button", { name: "Acciones del mensaje" })).toHaveCount(0);
  });
});
