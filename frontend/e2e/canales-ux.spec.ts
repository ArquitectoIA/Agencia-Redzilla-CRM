import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/** Canales más claros en Ajustes (spec plantillas-canales-ux, entrega 2: C20–C27). Los canales se inventan en el navegador. */
const real = { id: "e2e_real", type: "WHATSAPP", name: "WhatsApp Meta", externalId: "1405754995962741", displayIdentifier: "+1 555 152 4842", status: "CONNECTED", settings: { simulated: false }, lastMessageAt: null, hasCredentials: true, hasServiceWindow: true, wabaId: "1145969935083691" };

/** Contesta la lista con `canales` y guarda lo que la pantalla manda al crear o cambiar uno. */
async function conCanales(page: Page, canales: unknown[] = [real], alCrear?: () => { status: number; json: unknown }) {
  const creados: Record<string, unknown>[] = [];
  const cambios: Record<string, unknown>[] = [];
  await page.route("**/api/channels", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: canales });
    creados.push(route.request().postDataJSON());
    await route.fulfill(alCrear?.() ?? { status: 201, json: real });
  });
  await page.route("**/api/channels/*", async (route) => {
    cambios.push(route.request().postDataJSON());
    await route.fulfill({ json: real });
  });
  return { creados, cambios };
}

async function abrirCanales(page: Page) {
  await abrir(page, "/ajustes?tab=canales");
  await expect(page.getByRole("heading", { name: "Canales conectados", exact: true })).toBeVisible();
}

const conectar = (page: Page) => page.getByRole("dialog", { name: "Conectar un canal" });
const avanzado = (page: Page) => page.getByRole("main").getByText("Avanzado", { exact: true });
/** El formulario con ID y token vive plegado en «Avanzado» (U3): se despliega y se abre la ventana. */
async function abrirManual(page: Page) {
  await avanzado(page).click();
  await page.getByRole("button", { name: "Conectar con ID y token" }).click();
}

test.describe("Canales (propietario)", () => {
  test.use({ rol: "propietario" });

  test("C20: la pestaña queda en la dirección y sobrevive a recargar", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/ajustes");
    const pestana = (nombre: string) => app.getByRole("main").getByRole("button", { name: nombre, exact: true });
    await expect(pestana("Cuenta y marca")).toHaveAttribute("aria-pressed", "true");
    await pestana("Canales").click();
    await expect(app).toHaveURL(/\/ajustes\?tab=canales$/);
    await app.reload();
    await expect(pestana("Canales")).toHaveAttribute("aria-pressed", "true");
    await expect(app.getByRole("heading", { name: "Canales conectados", exact: true })).toBeVisible();
    await pestana("Equipo").click();
    await expect(app).toHaveURL(/\/ajustes\?tab=equipo$/);
    // Un valor que no existe abre la primera pestaña.
    await abrir(app, "/ajustes?tab=noexiste");
    await expect(pestana("Cuenta y marca")).toHaveAttribute("aria-pressed", "true");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("C21: conectar se hace en una ventana que explica lo que falta y no manda nada incompleto", async ({ app }) => {
    const { creados } = await conCanales(app);
    await abrirCanales(app);
    await abrirManual(app);
    await conectar(app).getByRole("button", { name: "Conectar canal" }).click();
    for (const aviso of ["al menos 2 letras", "Falta el ID del número de teléfono", "Falta el token de acceso"]) await expect(conectar(app).getByRole("alert").filter({ hasText: aviso })).toBeVisible();
    await conectar(app).getByLabel("Nombre del canal").fill("V");
    await expect(conectar(app).getByRole("alert").filter({ hasText: "al menos 2 letras" })).toBeVisible();
    await conectar(app).getByLabel("ID de la cuenta de mensajes").fill("EAAGtoken");
    await expect(conectar(app).getByRole("alert").filter({ hasText: "solo números" })).toBeVisible();
    expect(creados).toEqual([]);
    expect(await conectar(app).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

    await conectar(app).getByLabel("Nombre del canal").fill(" Ventas ");
    await conectar(app).getByLabel("ID del número de teléfono").fill("1405754995962741");
    await conectar(app).getByLabel("ID de la cuenta de mensajes").fill("1145969935083691");
    await expect(conectar(app).getByLabel("Token de acceso")).toHaveAttribute("type", "password");
    await conectar(app).getByLabel("Token de acceso").fill("token-de-prueba");
    await conectar(app).getByRole("button", { name: "Conectar canal" }).click();
    await expect(conectar(app)).toHaveCount(0);
    expect(creados).toEqual([{ type: "WHATSAPP", name: "Ventas", simulated: false, externalId: "1405754995962741", accessToken: "token-de-prueba", wabaId: "1145969935083691" }]);
    await expect(app.getByText("Canal conectado")).toBeVisible();
  });

  test("C21: un número de prueba solo pide el nombre; si el servidor lo rechaza, el motivo queda en la ventana", async ({ app }) => {
    let falla = true;
    const { creados } = await conCanales(app, [real], () => (falla ? { status: 400, json: { message: "Ya existe un canal con ese número" } } : { status: 201, json: real }));
    await abrirCanales(app);
    await abrirManual(app);
    await conectar(app).getByLabel("Nombre del canal").fill("Pruebas");
    await conectar(app).getByRole("switch", { name: "Número de prueba" }).click();
    await expect(conectar(app).getByLabel("Token de acceso")).toHaveCount(0);
    await conectar(app).getByRole("button", { name: "Conectar canal" }).click();
    await expect(conectar(app).getByRole("alert")).toContainText("Ya existe un canal con ese número");
    await expect(conectar(app).getByLabel("Nombre del canal")).toHaveValue("Pruebas");
    falla = false;
    await conectar(app).getByRole("button", { name: "Conectar canal" }).click();
    await expect(conectar(app)).toHaveCount(0);
    expect(creados.at(-1)).toEqual({ type: "WHATSAPP", name: "Pruebas", simulated: true });
  });

  test("C21: viaja limpio y sin lo que no corresponde al tipo de canal", async ({ app }) => {
    const { creados } = await conCanales(app);
    await abrirCanales(app);
    const abrirVentana = async () => {
      if (!(await app.getByRole("button", { name: "Conectar con ID y token" }).isVisible())) await avanzado(app).click();
      await app.getByRole("button", { name: "Conectar con ID y token" }).click();
    };
    const enviar = async () => {
      await conectar(app).getByRole("button", { name: "Conectar canal" }).click();
      await expect(conectar(app)).toHaveCount(0);
    };
    // Número real: sin espacios sobrantes, con el número visible y sin cuenta de mensajes si no se escribió.
    await abrirVentana();
    await conectar(app).getByLabel("Nombre del canal").fill("Ventas");
    await conectar(app).getByLabel("Número visible").fill(" +57 300 111 2233 ");
    await conectar(app).getByLabel("ID del número de teléfono").fill(" 1405754995962741 ");
    await conectar(app).getByLabel("Token de acceso").fill(" token-de-prueba ");
    await enviar();
    expect(creados.at(-1)).toEqual({ type: "WHATSAPP", name: "Ventas", simulated: false, displayIdentifier: "+57 300 111 2233", externalId: "1405754995962741", accessToken: "token-de-prueba" });
    // De prueba: lo escrito antes en los campos de Meta no viaja.
    await abrirVentana();
    await conectar(app).getByLabel("Nombre del canal").fill("Pruebas");
    await conectar(app).getByLabel("ID del número de teléfono").fill("123");
    await conectar(app).getByLabel("Token de acceso").fill("token-de-prueba");
    await conectar(app).getByRole("switch", { name: "Número de prueba" }).click();
    await enviar();
    expect(creados.at(-1)).toEqual({ type: "WHATSAPP", name: "Pruebas", simulated: true });
    // Chat web: solo tipo y nombre.
    await abrirVentana();
    await conectar(app).getByLabel("Número visible").fill("+57 300");
    await conectar(app).getByRole("switch", { name: "Número de prueba" }).click();
    await conectar(app).getByLabel("Tipo de canal").selectOption("WEBCHAT");
    for (const campo of ["Número visible", "ID del número de teléfono", "Token de acceso"]) await expect(conectar(app).getByLabel(campo)).toHaveCount(0);
    await expect(conectar(app).getByRole("switch", { name: "Número de prueba" })).toHaveCount(0);
    await conectar(app).getByLabel("Nombre del canal").fill("Chat de la web");
    await enviar();
    expect(creados.at(-1)).toEqual({ type: "WEBCHAT", name: "Chat de la web", simulated: false });
    // Chat web directo, sin tocar nada más: no pide los datos de Meta.
    await abrirVentana();
    await conectar(app).getByLabel("Tipo de canal").selectOption("WEBCHAT");
    await conectar(app).getByLabel("Nombre del canal").fill("Otro chat");
    await enviar();
    expect(creados.at(-1)).toEqual({ type: "WEBCHAT", name: "Otro chat", simulated: false });
  });

  test("U3: el formulario técnico queda plegado en «Avanzado», detrás de la conexión guiada", async ({ app }) => {
    const { creados } = await conCanales(app);
    await abrirCanales(app);
    // Camino principal a la vista; el formulario de ID y token, no.
    await expect(app.getByRole("button", { name: "Conectar WhatsApp" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Conectar canal" })).toHaveCount(0);
    const abrirAvanzado = app.getByRole("button", { name: "Conectar con ID y token" });
    await expect(abrirAvanzado).toBeHidden();
    // Avanzado va al final de la tarjeta, después de la lista de canales.
    const lista = await app.getByRole("listitem").filter({ hasText: "WhatsApp Meta" }).boundingBox();
    const caja = await avanzado(app).boundingBox();
    expect(caja!.y).toBeGreaterThan(lista!.y);
    await avanzado(app).click();
    await expect(abrirAvanzado).toBeVisible();
    // Toque cómodo (44 px) y nada se desplaza de lado.
    expect((await avanzado(app).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await abrirAvanzado.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await abrirAvanzado.click();
    // En la ventana siguen el chat web, el número de prueba y la ayuda; los avisos quedan a la vista.
    await expect(conectar(app).getByRole("link", { name: "¿Necesitas ayuda para conectar?" })).toBeVisible();
    await expect(conectar(app).getByLabel("Tipo de canal")).toBeVisible();
    await expect(conectar(app).getByRole("switch", { name: "Número de prueba" })).toBeVisible();
    await conectar(app).getByRole("button", { name: "Conectar canal" }).click();
    await expect(conectar(app).getByRole("alert").filter({ hasText: "Falta el token de acceso" })).toBeVisible();
    expect(creados).toEqual([]);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("U3: «Editar canal» sigue permitiendo cambiar el token de una conexión hecha a mano", async ({ app }) => {
    await conCanales(app);
    await abrirCanales(app);
    await app.getByRole("button", { name: "Editar WhatsApp Meta" }).click();
    await expect(app.getByRole("dialog", { name: "Editar canal" }).getByLabel("Token de acceso nuevo")).toBeVisible();
  });

  test("C22: mientras carga se avisa, sin decir que no hay canales", async ({ app }) => {
    let soltar = () => {};
    const espera = new Promise<void>((listo) => (soltar = listo));
    await app.route("**/api/channels", async (route) => {
      await espera;
      await route.fulfill({ json: [real] });
    });
    await abrirCanales(app);
    await expect(app.getByRole("status", { name: "Cargando canales" })).toBeVisible();
    await expect(app.getByText("Aún no hay canales conectados")).toHaveCount(0);
    soltar();
    await expect(app.getByText("WhatsApp Meta", { exact: true })).toBeVisible();
    await expect(app.getByRole("status", { name: "Cargando canales" })).toHaveCount(0);
  });

  test("C22: sin canales se dice y se ofrece conectar el primero", async ({ app }) => {
    await conCanales(app, []);
    await abrirCanales(app);
    await expect(app.getByText("Aún no hay canales conectados")).toBeVisible();
    // El camino principal es la conexión guiada; el formulario técnico queda en «Avanzado».
    await expect(app.getByRole("button", { name: "Conectar WhatsApp" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Conectar el primer canal" })).toHaveCount(0);
    await abrirManual(app);
    await expect(conectar(app)).toBeVisible();
  });

  test("C22: si la lista no carga se puede reintentar", async ({ app }) => {
    let falla = true;
    await app.route("**/api/channels", (route) => (falla ? route.fulfill({ status: 500, json: { message: "No se pudo leer" } }) : route.fulfill({ json: [real] })));
    await abrirCanales(app);
    const reintentar = app.getByRole("button", { name: "Reintentar" });
    // La pantalla reintenta sola un par de veces antes de mostrar el aviso.
    await expect(reintentar).toBeVisible({ timeout: 15_000 });
    falla = false;
    await reintentar.click();
    await expect(app.getByText("WhatsApp Meta", { exact: true })).toBeVisible();
  });

  test("C23: un canal con error se muestra «Con error»", async ({ app }) => {
    await conCanales(app, [{ ...real, status: "ERROR" }, { ...real, id: "otro", name: "Soporte", status: "DISCONNECTED" }]);
    await abrirCanales(app);
    const fila = (nombre: string) => app.getByRole("listitem").filter({ hasText: nombre });
    await expect(fila("WhatsApp Meta")).toContainText("Con error");
    await expect(fila("WhatsApp Meta")).not.toContainText("Desconectado");
    await expect(fila("Soporte")).toContainText("Desconectado");
  });

  test("C24: desactivar un canal pide confirmación; activarlo, no", async ({ app }) => {
    const { cambios } = await conCanales(app);
    await abrirCanales(app);
    const interruptor = app.getByRole("switch", { name: "Canal WhatsApp Meta activo" });
    const confirmar = app.getByRole("dialog", { name: "Desactivar canal" });
    await interruptor.click();
    await expect(confirmar).toContainText("WhatsApp Meta");
    await confirmar.getByRole("button", { name: "Cancelar" }).click();
    await expect(confirmar).toHaveCount(0);
    expect(cambios).toEqual([]);
    await interruptor.click();
    await confirmar.getByRole("button", { name: "Desactivar" }).click();
    await expect(confirmar).toHaveCount(0);
    expect(cambios).toEqual([{ id: "e2e_real", status: "DISCONNECTED" }]);
    await expect(app.getByText("Canal desactivado")).toBeVisible();
  });

  test("C24: si desactivar falla, se dice y la ventana sigue abierta; mientras tanto el interruptor espera", async ({ app }) => {
    await conCanales(app);
    let soltar = () => {};
    const espera = new Promise<void>((listo) => (soltar = listo));
    await app.route("**/api/channels/*", async (route) => {
      await espera;
      await route.fulfill({ status: 500, json: { message: "Meta no respondió" } });
    });
    await abrirCanales(app);
    const interruptor = app.getByRole("switch", { name: "Canal WhatsApp Meta activo" });
    const confirmar = app.getByRole("dialog", { name: "Desactivar canal" });
    await interruptor.click();
    await confirmar.getByRole("button", { name: "Desactivar" }).click();
    // Con la ventana abierta el fondo queda oculto para los lectores de pantalla: se busca incluyéndolo.
    await expect(app.getByRole("switch", { name: "Canal WhatsApp Meta activo", includeHidden: true })).toBeDisabled();
    soltar();
    await expect(app.getByText("Meta no respondió")).toBeVisible();
    await expect(confirmar).toBeVisible();
    await expect(app.getByText("Canal desactivado")).toHaveCount(0);
    await confirmar.getByRole("button", { name: "Cancelar" }).click();
    await expect(interruptor).toBeEnabled();
    await expect(interruptor).toBeChecked();
  });

  test("C24: un canal apagado se activa de una vez", async ({ app }) => {
    const { cambios } = await conCanales(app, [{ ...real, status: "DISCONNECTED" }]);
    await abrirCanales(app);
    await app.getByRole("switch", { name: "Canal WhatsApp Meta activo" }).click();
    await expect(app.getByText("Canal activado")).toBeVisible();
    expect(cambios).toEqual([{ id: "e2e_real", status: "CONNECTED" }]);
  });

  test("C25: se puede cambiar el nombre de un canal, y solo viaja el nombre", async ({ app }) => {
    const { cambios } = await conCanales(app);
    await abrirCanales(app);
    await app.getByRole("button", { name: "Editar WhatsApp Meta" }).click();
    const ventana = app.getByRole("dialog", { name: "Editar canal" });
    const nombre = ventana.getByLabel("Nombre del canal");
    await expect(nombre).toHaveValue("WhatsApp Meta");
    await nombre.fill("V");
    await expect(ventana.getByRole("alert")).toContainText("al menos 2 letras");
    await expect(ventana.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    await nombre.fill(" Ventas Bogotá ");
    await ventana.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(ventana).toHaveCount(0);
    expect(cambios).toEqual([{ id: "e2e_real", name: "Ventas Bogotá" }]);
  });

  test("C25: al chat web y a los números de prueba también se les cambia el nombre, y nada más", async ({ app }) => {
    const web = { ...real, id: "e2e_web", type: "WEBCHAT", name: "Chat web", wabaId: null };
    const { cambios } = await conCanales(app, [web, { ...real, id: "e2e_prueba", name: "Pruebas", settings: { simulated: true }, wabaId: null }]);
    await abrirCanales(app);
    await expect(app.getByRole("listitem").filter({ hasText: "Pruebas" })).toContainText("De prueba");
    await app.getByRole("button", { name: "Editar Pruebas" }).click();
    const ventana = app.getByRole("dialog", { name: "Editar canal" });
    await expect(ventana.getByLabel("Nombre del canal")).toHaveValue("Pruebas");
    await expect(ventana.getByLabel("Token de acceso nuevo")).toHaveCount(0);
    await app.keyboard.press("Escape");
    await app.getByRole("button", { name: "Editar Chat web" }).click();
    await expect(ventana.getByLabel("Nombre del canal")).toHaveValue("Chat web");
    await expect(ventana.getByLabel("Token de acceso nuevo")).toHaveCount(0);
    await expect(ventana.getByLabel("ID de la cuenta de mensajes")).toHaveCount(0);
    await expect(ventana.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    await ventana.getByLabel("Nombre del canal").fill("Chat de la página");
    await ventana.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(ventana).toHaveCount(0);
    expect(cambios).toEqual([{ id: "e2e_web", name: "Chat de la página" }]);
  });

  test("C26: sin inglés ni rutas técnicas a la vista", async ({ app }) => {
    await conCanales(app);
    await abrirCanales(app);
    await expect(app.getByRole("main")).not.toContainText("Phone number ID");
    await expect(app.getByRole("main")).not.toContainText("sin coexistencia");
    await expect(app.getByText("/api/webhooks/whatsapp")).toBeHidden();
    await app.getByText("Datos técnicos").click();
    await expect(app.getByText("/api/webhooks/whatsapp")).toBeVisible();
    await abrirManual(app);
    await expect(conectar(app)).not.toContainText("Phone number ID");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});

test.describe("Canales (gerente)", () => {
  test("quien no administra no puede conectar ni apagar canales", async ({ app }) => {
    await conCanales(app);
    await abrirCanales(app);
    await expect(app.getByRole("button", { name: "Conectar canal" })).toHaveCount(0);
    await expect(avanzado(app)).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Conectar con ID y token" })).toHaveCount(0);
    await expect(app.getByRole("switch", { name: "Canal WhatsApp Meta activo" })).toBeDisabled();
    await expect(app.getByRole("button", { name: /^Editar / })).toHaveCount(0);
  });

  test("sin canales, quien no administra no ve el botón de conectar", async ({ app }) => {
    await conCanales(app, []);
    await abrirCanales(app);
    await expect(app.getByText("Aún no hay canales conectados")).toBeVisible();
    await expect(app.getByRole("button", { name: /Conectar/ })).toHaveCount(0);
  });

  test("C27: Automatizaciones enlaza a Ajustes → Canales", async ({ app }) => {
    const automatizacion = {
      id: "e2e-auto", name: "Prueba enlace", isActive: false, trigger: { type: "MESSAGE_RECEIVED", keywords: [] },
      graph: {
        nodes: [
          { id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } },
          { id: "a", position: { x: 0, y: 150 }, data: { kind: "action", action: "send_template", templateName: "pausada", templateLanguage: "es" } },
        ],
        edges: [{ id: "e", source: "t", target: "a" }],
      },
      runs: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    await app.route("**/api/automations/e2e-auto", (route) => route.fulfill({ json: automatizacion }));
    await app.route("**/api/templates", (route) => route.fulfill({ json: [] }));
    await abrir(app, "/automatizaciones/e2e-auto");
    await app.getByText("Enviar plantilla: pausada").click();
    await expect(app.getByRole("link", { name: "Ajustes → Canales" })).toHaveAttribute("href", "/ajustes?tab=canales");
    await expect(app.locator("body")).not.toContainText("Ajustes → Plantillas");
  });
});
