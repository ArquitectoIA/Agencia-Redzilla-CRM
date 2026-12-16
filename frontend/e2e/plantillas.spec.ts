import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test, abrirSelectorDePlantillas, simularVentana } from "./fixtures";

/** Plantillas de Meta, parte 1 (spec plantillas-meta): elegir, ver, llenar y enviar. */
async function abrirChat(page: Page, nombre: RegExp, vista = "todas") {
  await abrir(page, `/bandeja?vista=${vista}`);
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre }).click();
}

/**
 * Contesta el envío en el navegador y guarda lo que la pantalla mandó: así no se cambian las conversaciones de la demo,
 * que otras pruebas usan. El envío de verdad contra la base está en backend/test/templates.e2e-spec.ts.
 */
async function interceptarEnvio(page: Page) {
  const enviados: { type: string; templateId: string; values: Record<string, string>; clientId: string }[] = [];
  await page.route("**/api/conversations/*/messages", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    enviados.push(route.request().postDataJSON());
    const conversationId = new URL(route.request().url()).pathname.split("/").at(-2);
    const message = { id: "e2e_plantilla", conversationId, direction: "OUTBOUND", senderType: "USER", senderUserId: null, type: "TEMPLATE", body: "Plantilla recibida por el servidor", mediaUrl: null, templateName: "e2e", status: "SENT", error: null, aiModel: null, createdAt: new Date().toISOString() };
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(message) });
  });
  return enviados;
}

/**
 * Los datos de la demostración envejecen y la ventana de 24 h termina cerrándose. Aquí se simula abierta: lo que se
 * prueba es el selector, que se abre igual con la ventana abierta o cerrada.
 */
async function ventanaAbierta(page: Page) {
  await page.route(/\/api\/conversations\/(?!counts)[^/?]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const respuesta = await route.fetch();
      const conversacion = await respuesta.json();
      await route.fulfill({ response: respuesta, json: { ...conversacion, send: { canSend: true, reason: null }, window: { applies: true, expiresAt: null, isOpen: true } } });
    } catch {
      // La página se cerró con una petición en vuelo (fin de la prueba).
    }
  });
}

const selector = (page: Page) => page.getByRole("dialog", { name: "Plantillas" });
const enviar = (page: Page) => selector(page).getByRole("button", { name: "Enviar plantilla" });

/** Píxeles que sobran a lo ancho dentro de la ventana emergente: la página no lo nota porque la ventana se desplaza sola. */
const sobraEnVentana = (page: Page) => selector(page).evaluate((el) => el.scrollWidth - el.clientWidth);

const deEjemplo = (over: Record<string, unknown>) => ({ id: "e2e_t", name: "pedido_listo", language: "es", category: "UTILITY", body: "", status: "APPROVED", wabaId: "", ...over });

/** Con encabezado, dos datos, pie y botones; y un valor largo sin espacios. */
const completa = deEjemplo({
  structure: {
    header: "Pedido {{1}}",
    body: "Hola {{1}}, sale el {{2}}.",
    footer: "Equipo Redzilla",
    buttons: ["Confirmar", "Cambiar fecha"],
    slots: [
      { key: "header.1", component: "header", name: "1" },
      { key: "body.1", component: "body", name: "1" },
      { key: "body.2", component: "body", name: "2" },
    ],
  },
});

test.describe("Plantillas en la conversación", () => {
  test("A5 y A9: con la ventana abierta se ve la vista previa, llega con el nombre y exige todos los datos", async ({ app }) => {
    await ventanaAbierta(app);
    await abrirChat(app, /Carlos Andrés Pérez/);
    await abrirSelectorDePlantillas(app);
    await selector(app).getByRole("button", { name: /seguimiento_general/ }).click();
    const dato = selector(app).getByRole("textbox", { name: "Dato 1" });
    await expect(dato).toHaveValue("Carlos");
    await expect(selector(app).getByRole("group", { name: "Vista previa" })).toContainText("Hola Carlos,");
    await dato.fill("");
    await expect(enviar(app)).toBeDisabled();
    await dato.fill("Carlitos");
    await expect(selector(app).getByRole("group", { name: "Vista previa" })).toContainText("Hola Carlitos,");
    await expect(enviar(app)).toBeEnabled();
  });

  test("A5 y A16: vista previa completa, nombre en el primer dato del cuerpo, todos obligatorios y sin desbordar", async ({ app }) => {
    await app.route("**/api/conversations/*/templates", (route) => route.fulfill({ json: [completa] }));
    await ventanaAbierta(app);
    await abrirChat(app, /Carlos Andrés Pérez/);
    await abrirSelectorDePlantillas(app);
    await selector(app).getByRole("button", { name: /pedido_listo/ }).click();
    const vista = selector(app).getByRole("group", { name: "Vista previa" });
    for (const texto of ["Pedido Encabezado · dato 1", "Hola Carlos, sale el Dato 2.", "Equipo Redzilla", "Confirmar", "Cambiar fecha"]) await expect(vista).toContainText(texto);
    await expect(selector(app).getByRole("textbox", { name: "Encabezado · dato 1" })).toHaveValue("");
    await expect(selector(app).getByRole("textbox", { name: "Dato 1", exact: true })).toHaveValue("Carlos");
    await selector(app).getByRole("textbox", { name: "Dato 2" }).fill("x".repeat(200));
    await expect(enviar(app)).toBeDisabled();
    await selector(app).getByRole("textbox", { name: "Encabezado · dato 1" }).fill("A-7");
    await expect(enviar(app)).toBeEnabled();
    await expect(vista).toContainText("Pedido A-7");
    expect(await sobraEnVentana(app)).toBeLessThanOrEqual(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("A23: las promociones llevan su etiqueta", async ({ app }) => {
    await ventanaAbierta(app);
    await abrirChat(app, /Carlos Andrés Pérez/);
    await abrirSelectorDePlantillas(app);
    await expect(selector(app).getByRole("button", { name: /reactivacion/ })).toContainText("Promoción");
    await expect(selector(app).getByRole("button", { name: /seguimiento_general/ })).not.toContainText("Promoción");
  });

  test("A24: si el contacto no tiene nombre, el primer dato queda vacío y no se puede enviar", async ({ app }) => {
    await app.route(/\/api\/conversations\/(?!counts)[^/?]+$/, async (route) => {
      const respuesta = await route.fetch();
      const conversacion = await respuesta.json();
      await route.fulfill({ response: respuesta, json: { ...conversacion, person: { ...conversacion.person, name: null }, send: { canSend: true, reason: null }, window: { applies: true, expiresAt: null, isOpen: true } } });
    });
    await abrirChat(app, /Carlos Andrés Pérez/);
    await abrirSelectorDePlantillas(app);
    await selector(app).getByRole("button", { name: /seguimiento_general/ }).click();
    await expect(selector(app).getByRole("textbox", { name: "Dato 1" })).toHaveValue("");
    await expect(enviar(app)).toBeDisabled();
  });

  test("A7: una plantilla sin datos se envía sin pedir nada", async ({ app }) => {
    const enviados = await interceptarEnvio(app);
    await ventanaAbierta(app);
    await abrirChat(app, /Carlos Andrés Pérez/);
    await abrirSelectorDePlantillas(app);
    await selector(app).getByRole("button", { name: /aviso_horario/ }).click();
    await expect(selector(app).getByRole("textbox")).toHaveCount(0);
    await enviar(app).click();
    await expect(selector(app)).toBeHidden();
    expect(enviados).toEqual([{ type: "TEMPLATE", templateId: expect.any(String), values: {}, clientId: expect.any(String) }]);
  });

  test("A13 y A16: con la ventana cerrada se elige, se llena y se envía, sin desplazamiento horizontal", async ({ app }) => {
    const enviados = await interceptarEnvio(app);
    await simularVentana(app, false);
    await abrirChat(app, /Carlos Andrés Pérez/);
    await expect(app.getByRole("button", { name: "Elegir plantilla" })).toBeVisible();
    await expect(app.getByPlaceholder(/Escribe un mensaje/)).toHaveCount(0);
    await app.getByRole("button", { name: "Elegir plantilla" }).click();
    await selector(app).getByRole("button", { name: /seguimiento_general/ }).click();
    await selector(app).getByRole("textbox", { name: "Dato 1" }).fill("Jorgito");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    expect(await sobraEnVentana(app)).toBeLessThanOrEqual(0);
    await enviar(app).click();
    await expect(selector(app)).toBeHidden();
    expect(enviados).toEqual([{ type: "TEMPLATE", templateId: expect.any(String), values: { "body.1": "Jorgito" }, clientId: expect.any(String) }]);
    await expect(app.getByRole("main").getByText("Plantilla recibida por el servidor")).toBeVisible();
  });
});

test("una plantilla enviada muestra sus botones en el chat, solo como información", async ({ app }) => {
  const enviado = { id: "e2e_con_botones", conversationId: "x", direction: "OUTBOUND", senderType: "USER", senderUserId: null, type: "TEMPLATE", body: "Hola Ana, esta es una prueba", mediaUrl: null, templateName: "saludo_prueba", status: "DELIVERED", error: null, aiModel: null, createdAt: new Date(Date.UTC(2026, 11, 3, 15)).toISOString(), reactions: [], attachment: null, payload: { buttons: ["Recibido", "Confirmar_una_cita_con_un_nombre_larguísimo_sin_espacios_para_probar_el_ancho"] } };
  await abrir(app, "/bandeja?vista=todas");
  await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: [enviado] });
  });
  await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  const botones = app.getByRole("list", { name: "Botones de la plantilla" });
  await expect(botones.getByRole("listitem")).toHaveText(["Recibido", /Confirmar_una_cita/]);
  await expect(botones.getByRole("button")).toHaveCount(0);
  expect(await botones.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await desplazamientoHorizontal(app)).toBe(0);
});

test.describe("Plantillas en Ajustes", () => {
  test.use({ rol: "gerente" });

  test("A2: quien no es propietario ni administrador no ve el botón de actualizar", async ({ app }) => {
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
    await expect(app.getByRole("heading", { name: "Plantillas de WhatsApp" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Actualizar plantillas" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Nueva plantilla" })).toHaveCount(0);
  });
});

test.describe("Plantillas en Ajustes (propietario)", () => {
  test.use({ rol: "propietario" });

  test("A1 y A23: ve la lista, la etiqueta de promoción y, sin números reales, se le explica al actualizar", async ({ app }) => {
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
    await expect(app.getByRole("listitem").filter({ hasText: "reactivacion" })).toContainText("Promoción");
    await app.getByRole("button", { name: "Actualizar plantillas" }).click();
    await expect(app.getByRole("status").filter({ hasText: "No hay números de WhatsApp reales" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("A17: una plantilla no admitida aparece como «aún no disponible» con su motivo", async ({ app }) => {
    await app.route("**/api/templates", async (route) => {
      const respuesta = await route.fetch();
      const conImagen = { id: "e2e_imagen", name: "oferta_con_imagen", language: "es", category: "MARKETING", body: "Mira", status: "APPROVED", wabaId: "1", channels: ["WhatsApp"], structure: { body: "Mira", buttons: [], slots: [], unsupported: "Encabezado con imagen, video, documento o ubicación" } };
      await route.fulfill({ response: respuesta, json: [...(await respuesta.json()), conImagen] });
    });
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
    const fila = app.getByRole("listitem").filter({ hasText: "oferta_con_imagen" });
    await expect(fila).toContainText("Aún no disponible");
    // El motivo se lee al abrir la fila.
    await fila.getByRole("button", { name: "Ver oferta_con_imagen" }).click();
    await expect(fila).toContainText("Encabezado con imagen");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("A10 y A19: si una cuenta falla, se ve su motivo junto a las que sí se actualizaron", async ({ app }) => {
    await app.route("**/api/templates/sync", (route) =>
      route.fulfill({ json: { accounts: [{ wabaId: "1", channels: ["Ventas"], ok: false, error: "Meta rechazó el token de acceso del canal (vencido o inválido)." }, { wabaId: "2", channels: ["Soporte"], ok: true, count: 1 }] } }),
    );
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
    await app.getByRole("button", { name: "Actualizar plantillas" }).click();
    const resultado = app.getByRole("status").filter({ hasText: "Ventas" });
    await expect(resultado).toContainText("Meta rechazó el token");
    await expect(resultado).toContainText("1 plantilla al día");
  });
});

test.describe("Plantillas en automatizaciones", () => {
  test("ofrece las que puede enviar sola, guarda el idioma y conserva a la vista la que dejó de estar disponible", async ({ app }) => {
    const automatizacion = {
      id: "e2e-auto", name: "Prueba plantillas", isActive: false, trigger: { type: "MESSAGE_RECEIVED", keywords: [] },
      graph: {
        nodes: [
          { id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } },
          { id: "a", position: { x: 0, y: 150 }, data: { kind: "action", action: "send_template", templateName: "pausada", templateLanguage: "es" } },
        ],
        edges: [{ id: "e", source: "t", target: "a" }],
      },
      runs: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    const guardados: { graph: { nodes: { id: string; data: Record<string, unknown> }[] } }[] = [];
    await app.route("**/api/automations/e2e-auto", (route) => {
      if (route.request().method() === "PATCH") guardados.push(route.request().postDataJSON());
      return route.fulfill({ json: automatizacion });
    });
    await app.route("**/api/templates", (route) =>
      route.fulfill({
        json: [
          completa,
          deEjemplo({ id: "una", name: "saludo", language: "en_US", structure: { body: "Hi {{1}}", buttons: [], slots: [{ key: "body.1", component: "body", name: "1" }] } }),
        ],
      }),
    );
    await abrir(app, "/automatizaciones/e2e-auto");
    await app.getByText("Enviar plantilla: pausada").click();
    const lista = app.locator("select").filter({ hasText: "Elige una plantilla" });
    await expect(lista).toHaveValue("pausada|es");
    await expect(lista.locator("option")).toHaveText(["Elige una plantilla", "pausada · es (ya no disponible)", "saludo · en_US"]);
    await lista.selectOption("saludo|en_US");
    // En celular el paso se edita en una hoja inferior: se cierra con «Listo» para llegar a «Guardar».
    const listo = app.getByRole("button", { name: "Listo" });
    if (await listo.isVisible()) await listo.click();
    await app.getByRole("button", { name: /^Guardar/ }).click();
    await expect.poll(() => guardados.at(-1)?.graph.nodes.find((n) => n.id === "a")?.data).toMatchObject({ templateName: "saludo", templateLanguage: "en_US" });
  });
});
