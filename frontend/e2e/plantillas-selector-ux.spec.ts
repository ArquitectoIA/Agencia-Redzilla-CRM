import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/** Elegir y enviar una plantilla, más fácil (spec plantillas-canales-ux, entrega 1: C1–C13). */
async function abrirChat(page: Page, nombre: RegExp) {
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre }).click();
}

const selector = (page: Page) => page.getByRole("dialog", { name: "Plantillas" });
const buscador = (page: Page) => selector(page).getByRole("searchbox", { name: "Buscar plantilla" });
const enviar = (page: Page) => selector(page).getByRole("button", { name: "Enviar plantilla" });

const pedido = {
  id: "e2e_pedido", name: "pedido_listo", language: "es", category: "UTILITY", body: "", status: "APPROVED", wabaId: "",
  structure: {
    header: "Pedido {{1}}",
    body: "Hola {{1}}, sale el {{2}}.",
    footer: "Equipo Redzilla",
    buttons: ["Confirmar"],
    slots: [
      { key: "header.1", component: "header", name: "1" },
      { key: "body.1", component: "body", name: "1" },
      { key: "body.2", component: "body", name: "2" },
    ],
  },
};
const oferta = { id: "e2e_oferta", name: "oferta_navidad", language: "en_US", category: "MARKETING", body: "", status: "APPROVED", wabaId: "", structure: { body: "Descuento de fin de año", buttons: [], slots: [] } };

async function conPlantillas(page: Page, lista: unknown[] = [pedido, oferta]) {
  await page.route("**/api/conversations/*/templates", (route) => route.fulfill({ json: lista }));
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

async function abrirSelector(page: Page) {
  await ventanaAbierta(page);
  await abrirChat(page, /Carlos Andrés Pérez/);
  await page.getByRole("button", { name: "Plantillas" }).click();
}

test.describe("Elegir una plantilla", () => {
  test("C1 y C4: el buscador tiene el foco y cada fila se lee en palabras normales", async ({ app }) => {
    await conPlantillas(app);
    await abrirSelector(app);
    await expect(buscador(app)).toBeFocused();
    const fila = selector(app).getByRole("button", { name: /pedido_listo/ });
    await expect(fila).toContainText("Pedido listo");
    await expect(fila).toContainText("Español");
    await expect(fila).toContainText("Utilidad");
    await expect(selector(app).getByRole("button", { name: /oferta_navidad/ })).toContainText("Inglés (EE. UU.)");
    await buscador(app).fill("DESCUENTO");
    await expect(selector(app).getByRole("button", { name: /oferta_navidad/ })).toBeVisible();
    await expect(selector(app).getByRole("button", { name: /pedido_listo/ })).toHaveCount(0);
    // Sin tildes ni eñes: «ano» encuentra «año».
    await buscador(app).fill("fin de ano");
    await expect(selector(app).getByRole("button", { name: /oferta_navidad/ })).toBeVisible();
    await expect(selector(app).getByRole("button", { name: /pedido_listo/ })).toHaveCount(0);
    // Por el nombre de Meta, por el nombre normal y por el pie.
    for (const texto of ["pedido_l", "pedido lis", "equipo redz"]) {
      await buscador(app).fill(texto);
      await expect(selector(app).getByRole("button", { name: /pedido_listo/ })).toBeVisible();
      await expect(selector(app).getByRole("button", { name: /oferta_navidad/ })).toHaveCount(0);
    }
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("C2: el filtro deja ver solo promociones o solo utilidad", async ({ app }) => {
    await conPlantillas(app);
    await abrirSelector(app);
    const filtro = selector(app).getByRole("group", { name: "Tipo de plantilla" });
    await filtro.getByRole("button", { name: "Promoción" }).click();
    await expect(selector(app).getByRole("button", { name: /oferta_navidad/ })).toBeVisible();
    await expect(selector(app).getByRole("button", { name: /pedido_listo/ })).toHaveCount(0);
    await filtro.getByRole("button", { name: "Todas" }).click();
    await expect(selector(app).getByRole("button", { name: /pedido_listo/ })).toBeVisible();
  });

  test("C2: con un solo tipo de plantilla no hay filtro", async ({ app }) => {
    await conPlantillas(app, [pedido]);
    await abrirSelector(app);
    await expect(buscador(app)).toBeVisible();
    await expect(selector(app).getByRole("group", { name: "Tipo de plantilla" })).toHaveCount(0);
  });

  test("C3: si nada coincide se dice y se puede limpiar la búsqueda", async ({ app }) => {
    await conPlantillas(app);
    await abrirSelector(app);
    await buscador(app).fill("zzz");
    await expect(selector(app).getByText("Ninguna plantilla coincide con «zzz»")).toBeVisible();
    await selector(app).getByRole("button", { name: "Limpiar búsqueda" }).click();
    await expect(buscador(app)).toHaveValue("");
    await expect(selector(app).getByRole("button", { name: /pedido_listo/ })).toBeVisible();
  });

  test("C10: si la lista no carga se puede reintentar", async ({ app }) => {
    let falla = true;
    await app.route("**/api/conversations/*/templates", (route) => (falla ? route.fulfill({ status: 500, json: { message: "No se pudo leer" } }) : route.fulfill({ json: [pedido] })));
    await abrirSelector(app);
    const reintentar = selector(app).getByRole("button", { name: "Reintentar" });
    await expect(reintentar).toBeVisible();
    falla = false;
    await reintentar.click();
    await expect(selector(app).getByRole("button", { name: /pedido_listo/ })).toBeVisible();
  });

  test("C10: sin plantillas, quien no administra no ve el enlace a Ajustes", async ({ app }) => {
    await conPlantillas(app, []);
    await abrirSelector(app);
    await expect(selector(app).getByText("No hay plantillas aprobadas para este número")).toBeVisible();
    await expect(selector(app).getByRole("link", { name: "Ir a Ajustes → Canales" })).toHaveCount(0);
  });
});

test.describe("Elegir una plantilla (propietario)", () => {
  test.use({ rol: "propietario" });

  test("C10: sin plantillas, el propietario tiene el enlace a Ajustes → Canales", async ({ app }) => {
    await conPlantillas(app, []);
    await abrirSelector(app);
    await selector(app).getByRole("link", { name: "Ir a Ajustes → Canales" }).click();
    // Llega a la pestaña Canales, donde está el botón para traerlas.
    await expect(app.getByRole("heading", { name: "Plantillas de WhatsApp" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Actualizar plantillas" })).toBeVisible();
  });
});

test.describe("Llenar y enviar una plantilla", () => {
  test("C5, C6 y C7: nombres de los datos, lo que falta y el foco", async ({ app }) => {
    await conPlantillas(app);
    await abrirSelector(app);
    await selector(app).getByRole("button", { name: /pedido_listo/ }).click();
    // El primer dato del cuerpo ya trae el nombre: el foco va al primero que está vacío.
    await expect(selector(app).getByRole("textbox", { name: "Encabezado · dato 1" })).toBeFocused();
    const vista = selector(app).getByRole("group", { name: "Vista previa" });
    await expect(vista.locator("mark")).toHaveText(["Encabezado · dato 1", "Dato 2"]);
    await expect(vista).toContainText("Hola Carlos, sale el");
    await expect(enviar(app)).toBeDisabled();
    const falta = selector(app).getByText(/^Falta:/);
    await expect(falta).toHaveText("Falta: Encabezado · dato 1 y Dato 2");
    await expect(enviar(app)).toHaveAccessibleDescription("Falta: Encabezado · dato 1 y Dato 2");
    await selector(app).getByRole("textbox", { name: "Encabezado · dato 1" }).fill("A-7");
    await expect(falta).toHaveText("Falta: Dato 2");
    await selector(app).getByRole("textbox", { name: "Dato 2" }).fill("martes");
    await expect(vista.locator("mark")).toHaveCount(0);
    await expect(vista).toContainText("Hola Carlos, sale el martes.");
    await expect(falta).toHaveCount(0);
    await expect(enviar(app)).toBeEnabled();
    await selector(app).getByRole("button", { name: "Otra plantilla" }).click();
    await expect(buscador(app)).toBeFocused();
  });

  test("C7: si el primer dato ya viene lleno, el foco va al siguiente vacío", async ({ app }) => {
    const soloCuerpo = { ...pedido, structure: { ...pedido.structure, header: undefined, slots: pedido.structure.slots.filter((d) => d.component === "body") } };
    await conPlantillas(app, [soloCuerpo]);
    await abrirSelector(app);
    await selector(app).getByRole("button", { name: /pedido_listo/ }).click();
    await expect(selector(app).getByRole("textbox", { name: "Dato 1", exact: true })).toHaveValue("Carlos");
    await expect(selector(app).getByRole("textbox", { name: "Dato 2" })).toBeFocused();
  });

  test("C8: al enviar bien se avisa", async ({ app }) => {
    await conPlantillas(app, [oferta]);
    await app.route("**/api/conversations/*/messages", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const conversationId = new URL(route.request().url()).pathname.split("/").at(-2);
      await route.fulfill({ status: 201, json: { id: "e2e_ux", conversationId, direction: "OUTBOUND", senderType: "USER", senderUserId: null, type: "TEMPLATE", body: "Descuento de fin de año", mediaUrl: null, templateName: "oferta_navidad", status: "SENT", error: null, aiModel: null, createdAt: new Date().toISOString() } });
    });
    await abrirSelector(app);
    await selector(app).getByRole("button", { name: /oferta_navidad/ }).click();
    await enviar(app).click();
    await expect(selector(app)).toBeHidden();
    await expect(app.getByText("Plantilla enviada")).toBeVisible();
    // C13: en el chat se lee con su nombre normal.
    await expect(app.getByRole("main").getByText("Plantilla · Oferta navidad")).toBeVisible();
  });

  test("C8: si falla, el motivo queda en la ventana y lo escrito se conserva", async ({ app }) => {
    await conPlantillas(app);
    await app.route("**/api/conversations/*/messages", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 400, json: { message: "Meta rechazó la plantilla" } }) : route.fallback()));
    await abrirSelector(app);
    await selector(app).getByRole("button", { name: /pedido_listo/ }).click();
    await selector(app).getByRole("textbox", { name: "Encabezado · dato 1" }).fill("A-7");
    await selector(app).getByRole("textbox", { name: "Dato 2" }).fill("martes");
    await enviar(app).click();
    await expect(selector(app).getByRole("alert")).toContainText("Meta rechazó la plantilla");
    await expect(selector(app).getByRole("textbox", { name: "Dato 2" })).toHaveValue("martes");
  });

  test("C9: el botón de enviar está a la vista y nada se desborda", async ({ app }) => {
    await conPlantillas(app, [{ ...pedido, structure: { ...pedido.structure, body: `${"Texto largo de la plantilla. ".repeat(120)}{{1}} {{2}}` } }]);
    await abrirSelector(app);
    await selector(app).getByRole("button", { name: /pedido_listo/ }).click();
    // El mensaje no cabe en la ventana: hay que desplazarse para leerlo, y el botón sigue a la vista.
    expect(await selector(app).evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    await expect(enviar(app)).toBeInViewport({ ratio: 1 });
    expect(await selector(app).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});

test.describe("Ventana de 24 h", () => {
  test("C11: cerrada, el aviso explica por qué y qué hacer", async ({ app }) => {
    // La conversación de Jorge tiene su último mensaje de hace tres días.
    await abrirChat(app, /Jorge Ramírez/);
    const aviso = app.getByRole("status").filter({ hasText: "La ventana de 24 horas está cerrada" });
    await expect(aviso).toContainText("WhatsApp solo permite texto libre dentro de las 24 horas siguientes al último mensaje del cliente");
    await expect(aviso).toContainText("espera a que el cliente responda o envía una plantilla aprobada");
    await expect(app.getByRole("button", { name: "Elegir plantilla" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("C12: al cumplirse el plazo con el chat abierto, el aviso aparece sin recargar", async ({ app }) => {
    const cierre = new Date(Date.now() + 6_000).toISOString();
    await app.route(/\/api\/conversations\/(?!counts)[^/?]+$/, async (route) => {
      const respuesta = await route.fetch();
      const conversacion = await respuesta.json();
      await route.fulfill({ response: respuesta, json: { ...conversacion, window: { applies: true, isOpen: true, expiresAt: cierre } } });
    });
    await abrirChat(app, /Carlos Andrés Pérez/);
    await expect(app.getByPlaceholder(/Escribe un mensaje/)).toBeVisible();
    await expect(app.getByRole("button", { name: "Elegir plantilla" })).toBeVisible({ timeout: 12_000 });
    await expect(app.getByPlaceholder(/Escribe un mensaje/)).toHaveCount(0);
  });
});
