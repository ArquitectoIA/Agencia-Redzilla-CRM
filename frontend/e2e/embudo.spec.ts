import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Embudo de ventas: varios embudos, filtros, tarjeta con canal y asesor, arrastre desde cualquier parte,
 * chat en un panel al lado (sin salir) y vuelta al embudo desde un contacto. Usa la base de demostración.
 */
const tarjetas = (page: Page) => page.locator("[data-card]");
const conChat = (page: Page) => tarjetas(page).filter({ hasNotText: /Sin chat vinculado/ });
/** Un clic en la tarjeta (en una parte neutra: no el nombre ni un botón) abre la hoja de vida a la derecha; desde allí, «Chat» abre el chat al lado. */
const abrirFichaDe = (tarjeta: ReturnType<typeof conChat>) => tarjeta.locator("[data-card-cuerpo], .font-display, .tabular").first().click();
const abrirChatDe = async (tarjeta: ReturnType<typeof conChat>) => {
  await abrirFichaDe(tarjeta);
  await tarjeta.page().locator("[data-panel-ficha]").getByRole("button", { name: "Chat", exact: true }).click();
};

/** Elige el primer número sin embudo del selector (si no hay números en la cuenta, no hay selector). */
async function elegirNumeroLibre(page: Page) {
  const selector = page.getByRole("dialog").getByLabel("Número del embudo");
  if (!(await selector.isVisible())) return;
  const opciones = await selector.locator("option").evaluateAll((o) => o.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  expect(opciones.length, "hace falta un número sin embudo para esta prueba").toBeGreaterThan(0);
  await selector.selectOption(opciones[0]);
}

/** Crea un embudo con su número libre, desde el «+» o, si la cuenta no tiene ninguno, desde el estado vacío. */
async function crearEmbudo(page: Page, nombre: string) {
  const vacio = page.getByRole("button", { name: "Crear embudo" });
  const mas = page.getByRole("button", { name: "Nuevo embudo" });
  await expect(vacio.or(mas)).toBeVisible();
  await (await vacio.isVisible() ? vacio : mas).click();
  await page.getByPlaceholder(/Postventa/).fill(nombre);
  await elegirNumeroLibre(page);
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  await expect(page.getByRole("tab", { name: nombre })).toHaveAttribute("aria-selected", "true");
}

/** Cuenta cuántas notas se tocaron con el audio del navegador (para comprobar que los sonidos suenan). Va antes de abrir la página. */
async function contarNotas(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __notas: number };
    w.__notas = 0;
    const Clase = window.AudioContext;
    if (!Clase) return;
    const crear = Clase.prototype.createOscillator;
    Clase.prototype.createOscillator = function (this: AudioContext) {
      w.__notas += 1;
      return crear.call(this);
    };
  });
}
const notas = (page: Page) => page.evaluate(() => (window as unknown as { __notas: number }).__notas);

async function abrirEmbudo(page: Page) {
  await abrir(page, "/pipeline");
  await expect(tarjetas(page).first()).toBeVisible();
}

test.describe("Embudo de ventas", () => {
  test.use({ rol: "propietario" });

  test("cada tarjeta muestra canal, bandera y lo mismo que las demás; no hay nada de IA; las columnas se tiñen con su color", async ({ app }) => {
    await abrirEmbudo(app);
    const tarjeta = conChat(app).first();
    await expect(tarjeta.getByLabel(/WhatsApp|Instagram|Messenger|Telegram|TikTok|Chat web/).first()).toBeVisible(); // el icono del canal va sobre el avatar
    await expect(app.getByLabel(/Redzy atendiendo|Sin IA/)).toHaveCount(0); // ya no hay icono de IA
    await expect(app.getByLabel(/Atención de (la IA|Redzy)/)).toHaveCount(0); // ni filtro de IA
    // Todas las tarjetas traen bandera (o el globo si no se sabe el país), el valor y el tiempo en la etapa.
    for (const t of await tarjetas(app).all()) {
      await expect(t.getByRole("img", { name: /^País/ })).toHaveCount(1);
      await expect(t.getByText(/Hoy|\d+ d/).first()).toBeVisible();
    }
    // El color de la columna tiñe el fondo, y se conserva el borde de color y la línea que separa el título.
    const col = app.locator("[data-columna]").first();
    await expect(col).toBeVisible();
    expect(await col.evaluate((el) => getComputedStyle(el.firstElementChild!).backgroundImage)).toContain("gradient");
    expect(await col.evaluate((el) => getComputedStyle(el.firstElementChild!).borderTopWidth)).toBe("3px"); // se conserva el borde de color de arriba
  });

  test("un clic rápido en la tarjeta abre el chat en un panel al lado y se cierra sin salir del embudo", async ({ app }) => {
    await abrirEmbudo(app);
    const url = new URL(app.url());
    await abrirChatDe(conChat(app).first());
    const panel = app.locator("[data-panel-chat]");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("button", { name: "Cerrar el chat" })).toBeVisible();
    expect(new URL(app.url()).pathname).toBe(url.pathname);
    await panel.getByRole("button", { name: "Cerrar el chat" }).click();
    await expect(panel).toHaveCount(0);
  });

  test("la tarjeta se arrastra agarrándola por el centro", async ({ app, isMobile }) => {
    // En el celular se arrastra con el dedo (mantener pulsado un momento) y la columna de destino queda fuera de la pantalla.
    test.skip(isMobile, "el arrastre con ratón es de escritorio");
    const movimientos: string[] = [];
    await app.route(/\/api\/pipeline\/opportunities\/[a-z0-9]+\/stage$/, (route) => {
      movimientos.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: {} });
    });
    await contarNotas(app);
    await abrirEmbudo(app);
    const origen = tarjetas(app).first();
    const caja = (await origen.boundingBox())!;
    const columnas = app.locator("[data-columna]");
    // La columna de «Proceso de cierre» (o la siguiente abierta) está a la derecha: se suelta dentro de ella.
    const destino = (await columnas.nth(1).boundingBox())!; // la segunda columna (abierta, no pide motivo)
    await app.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
    await app.mouse.down();
    await app.mouse.move(caja.x + caja.width / 2 + 20, caja.y + caja.height / 2 + 20, { steps: 4 });
    await app.mouse.move(destino.x + destino.width / 2, destino.y + 200, { steps: 12 });
    await app.mouse.up();
    await expect.poll(() => movimientos.length).toBeGreaterThan(0);
    await expect.poll(() => notas(app)).toBeGreaterThan(0); // suena al dejar la tarjeta en otra columna
  });

  test("no hay filtro de canales (cada embudo ya es de una línea) y el de asesores deja elegir varios, con su foto", async ({ app }) => {
    await abrirEmbudo(app);
    await expect(app.getByLabel("Canal", { exact: true })).toHaveCount(0);
    await expect(app.getByText("Todos los canales")).toHaveCount(0);
    await app.getByRole("button", { name: "Asesores" }).click();
    const lista = app.getByRole("group", { name: "Asesores" });
    const opciones = lista.getByRole("checkbox");
    expect(await opciones.count()).toBeGreaterThan(2);
    await expect(opciones.first().locator("span.rounded-full").first()).toBeVisible(); // la foto (o las iniciales) de cada asesor
    const pedido = app.waitForRequest((r) => {
      const u = decodeURIComponent(r.url());
      return u.includes("/api/pipeline/board") && /ownerId=[^&,]+,[^&]+/.test(u);
    });
    await opciones.nth(0).click();
    await opciones.nth(1).click();
    await pedido; // los dos juntos, separados por coma
    await expect(app).toHaveURL(/asesor=[^&]+%2C[^&]+/);
    await app.keyboard.press("Escape");
    await expect(app.getByText(/^Asesor: /)).toHaveCount(2); // una pastilla por asesor, cada una se quita sola
    await app.getByRole("button", { name: /^Quitar Asesor: / }).first().click();
    await expect(app.getByText(/^Asesor: /)).toHaveCount(1);
  });

  test("los filtros de fecha (creada, última interacción, última vez que escribió) piden las fechas al servidor", async ({ app }) => {
    await abrirEmbudo(app);
    await app.getByRole("button", { name: /^Filtros/ }).click();
    const pedido = app.waitForRequest((r) => {
      const u = r.url();
      return u.includes("/api/pipeline/board") && u.includes("interactionTo=") && u.includes("seenFrom=");
    });
    await app.getByLabel("Última interacción").selectOption("mas7");
    await app.getByLabel("Última vez que escribió el cliente").selectOption("30d");
    await pedido;
    await expect(app.getByRole("button", { name: /^Filtros \(2\)/ })).toBeVisible();
    await app.keyboard.press("Escape");
    await app.getByRole("button", { name: "Limpiar" }).click();
    await expect(app).not.toHaveURL(/interaccion=/);
  });

  test("al abrir un contacto desde el embudo, la flecha de arriba regresa al embudo con sus filtros", async ({ app }) => {
    await abrirEmbudo(app);
    await app.getByPlaceholder("Buscar por nombre u oportunidad").fill("a");
    await expect(app).toHaveURL(/q=a/);
    await expect(tarjetas(app).first()).toBeVisible();
    await expect(tarjetas(app).first().getByRole("link")).toHaveCount(0); // el nombre ya no es un enlace: un clic en la tarjeta abre la hoja al lado
    await abrirFichaDe(tarjetas(app).first());
    await app.locator("[data-panel-ficha]").getByRole("link", { name: /Abrir en página completa/ }).click();
    await expect(app).toHaveURL(/\/contactos\/[a-z0-9]+\?volver=/);
    await app.getByRole("link", { name: /Embudo de ventas/ }).click();
    await expect(app).toHaveURL(/\/pipeline\?.*q=a/);
  });

  test("se crea un embudo nuevo, aparece como pestaña y se puede borrar", async ({ app }) => {
    await abrirEmbudo(app);
    const nombre = `Prueba ${Date.now() % 100000}`;
    await crearEmbudo(app, nombre);
    const pestana = app.getByRole("tab", { name: nombre });
    await expect(pestana).toHaveAttribute("aria-selected", "true");
    await expect(app.locator("[data-columna]").first()).toBeVisible();
    // Clic derecho en la pestaña: «Eliminar embudo».
    await pestana.click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
  });

  test("«Añadir» también funciona en Ganado y Perdido, igual que en las demás columnas", async ({ app }) => {
    await abrir(app, "/pipeline");
    const nombre = `Cierre ${Date.now() % 100000}`;
    await crearEmbudo(app, nombre);
    for (const columna of ["Ganado", "Perdido"]) {
      await app.getByRole("button", { name: `Añadir a ${columna}` }).click();
      const dialogo = app.getByRole("dialog");
      const opciones = dialogo.getByRole("option");
      await expect(opciones.first()).toBeVisible();
      await opciones.first().click();
      await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
      await expect(dialogo).toHaveCount(0);
      await expect(app.locator(`[data-columna="${columna}"]`).locator("[data-card]")).toHaveCount(1);
    }
    // Limpieza.
    await app.getByRole("tab", { name: nombre }).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
  });

  test("«Añadir» en una columna pone al contacto en esa columna y ya no se ofrece de nuevo", async ({ app }) => {
    // Embudo propio y vacío, para no depender de los datos de demostración.
    await abrir(app, "/pipeline");
    const nombre = `Manual ${Date.now() % 100000}`;
    await crearEmbudo(app, nombre);
    await expect(tarjetas(app)).toHaveCount(0);

    // Ya no hay botón «Nueva oportunidad» arriba: se añade desde cada columna.
    await expect(app.getByRole("button", { name: /^Nueva (venta|oportunidad)/ })).toHaveCount(0);
    await app.getByRole("button", { name: "Añadir a Calificado" }).click();
    const dialogo = app.getByRole("dialog");
    const opciones = dialogo.getByRole("option");
    await expect(opciones.first()).toBeVisible();
    const elegido = ((await opciones.first().locator("span.font-medium").textContent()) ?? "").trim();
    await opciones.first().click();
    await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(tarjetas(app)).toHaveCount(1);
    // Queda en la columna desde la que se añadió.
    await expect(app.locator('[data-columna="Calificado"]').locator("[data-card]")).toHaveCount(1);
    await expect(tarjetas(app).first()).toContainText(elegido);

    // Ya está en el embudo: no se vuelve a ofrecer.
    await app.getByRole("button", { name: "Añadir a Nuevo" }).click();
    if (elegido !== "Sin nombre") await expect(app.getByRole("dialog").getByRole("option").filter({ hasText: elegido })).toHaveCount(0);
    await app.keyboard.press("Escape");

    // Limpieza.
    await app.getByRole("tab", { name: nombre }).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
  });

  test("cada número tiene un solo embudo: el número usado deja de ofrecerse y se libera al borrar el embudo", async ({ app }) => {
    await abrir(app, "/pipeline");
    const nombre = `Numero ${Date.now() % 100000}`;
    // Se mira qué números hay libres antes y después de crear.
    const libres = async () => {
      const vacio = app.getByRole("button", { name: "Crear embudo" });
      const mas = app.getByRole("button", { name: "Nuevo embudo" });
      await expect(vacio.or(mas)).toBeVisible();
      await (await vacio.isVisible() ? vacio : mas).click();
      const selector = app.getByRole("dialog").getByLabel("Número del embudo");
      const valores = (await selector.isVisible()) ? await selector.locator("option").evaluateAll((o) => o.map((e) => (e as HTMLOptionElement).value).filter(Boolean)) : [];
      await app.keyboard.press("Escape");
      await expect(app.getByRole("dialog")).toHaveCount(0);
      return valores;
    };
    const antes = await libres();
    test.skip(antes.length === 0, "esta cuenta no tiene números libres");
    await crearEmbudo(app, nombre);
    const despues = await libres();
    expect(despues.length).toBe(antes.length - 1);
    await app.getByRole("tab", { name: nombre }).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
    expect((await libres()).length).toBe(antes.length);
  });

  test("se agregan, renombran y eliminan columnas desde el tablero", async ({ app, isMobile }) => {
    test.skip(isMobile, "el tablero se edita en escritorio");
    await abrir(app, "/pipeline");
    const nombre = `Columnas ${Date.now() % 100000}`;
    await crearEmbudo(app, nombre);
    const columnas = () => app.locator("[data-columna]").evaluateAll((el) => el.map((e) => e.getAttribute("data-columna")));
    await expect(app.locator("[data-columna]").first()).toBeVisible();
    const antes = await columnas();

    await app.getByRole("button", { name: "Agregar columna" }).click();
    await app.getByRole("dialog").getByLabel("Nombre de la columna").fill("Seguimiento");
    await app.getByRole("dialog").getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(app.locator('[data-columna="Seguimiento"]')).toBeVisible();
    const despues = await columnas();
    expect(despues.length).toBe(antes.length + 1);
    // Queda con las abiertas, antes de Ganado y Perdido.
    expect(despues.indexOf("Seguimiento")).toBeLessThan(despues.indexOf("Ganado"));

    await app.getByRole("button", { name: "Opciones de la columna Seguimiento" }).click();
    await app.getByRole("menuitem", { name: "Personalizar columna…" }).click();
    await app.getByRole("dialog").getByLabel("Nombre de la columna").fill("Demo agendada");
    await app.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
    await expect(app.locator('[data-columna="Demo agendada"]')).toBeVisible();
    await expect(app.locator('[data-columna="Seguimiento"]')).toHaveCount(0);

    await app.getByRole("button", { name: "Opciones de la columna Demo agendada" }).click();
    await app.getByRole("menuitem", { name: "Eliminar columna" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar columna" }).click();
    await expect(app.locator('[data-columna="Demo agendada"]')).toHaveCount(0);
    expect(await columnas()).toEqual(antes);

    // Ganado también se puede eliminar: el desplegable ofrece pasar a otra columna o «No pasar a ninguno».
    await app.getByRole("button", { name: "Opciones de la columna Ganado" }).click();
    await app.getByRole("menuitem", { name: "Eliminar columna" }).click();
    const destinos = app.getByRole("dialog").getByLabel("Qué pasa con los contactos");
    await expect(destinos.locator("option", { hasText: "No pasar a ninguno" })).toHaveCount(1);
    await destinos.selectOption("none");
    await expect(app.getByRole("dialog").getByText(/FUERA del embudo/)).toBeVisible();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar columna" }).click();
    await expect(app.locator('[data-columna="Ganado"]')).toHaveCount(0);

    await app.getByRole("tab", { name: nombre }).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
  });

  test("la franja «Mover columna» arrastra la columna al instante y el orden se guarda; «Mover contactos» deja elegir todos o algunos", async ({ app, isMobile }) => {
    test.skip(isMobile, "el arrastre con ratón es de escritorio");
    await contarNotas(app);
    await abrir(app, "/pipeline");
    const nombre = `Orden col ${Date.now() % 100000}`;
    await crearEmbudo(app, nombre);
    const columnas = () => app.locator("[data-columna]").evaluateAll((el) => el.map((e) => e.getAttribute("data-columna")));
    await expect(app.locator("[data-columna]").first()).toBeVisible();
    const antes = await columnas();
    const origen = (await app.locator(`[data-columna="${antes[0]}"] [data-manija-columna]`).boundingBox())!;
    const destino = (await app.locator(`[data-columna="${antes[2]}"] [data-manija-columna]`).boundingBox())!;
    await app.mouse.move(origen.x + origen.width / 2, origen.y + 12);
    await app.mouse.down();
    await app.mouse.move(destino.x + destino.width / 2, destino.y + 12, { steps: 15 });
    await app.mouse.up();
    await expect.poll(columnas).not.toEqual(antes);
    await expect.poll(() => notas(app)).toBeGreaterThan(0); // suena al soltar la columna
    const nuevo = await columnas();
    expect(nuevo.indexOf(antes[0]!)).toBeGreaterThan(0);
    await app.reload();
    await expect.poll(columnas).toEqual(nuevo);

    await expect(app.getByRole("button", { name: /^Mover la columna/ }).first()).toBeVisible();

    await app.getByRole("tab", { name: nombre }).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
  });

  test("«Mover contactos» lista los contactos de la columna: se marcan todos o solo algunos", async ({ app, isMobile }) => {
    test.skip(isMobile, "el menú de columna se prueba en escritorio");
    await abrirEmbudo(app);
    const conContactos = app.locator("[data-columna]").filter({ has: app.locator("[data-card]") }).first();
    const nombre = (await conContactos.getAttribute("data-columna"))!;
    await app.getByRole("button", { name: `Opciones de la columna ${nombre}` }).click();
    await app.getByRole("menuitem", { name: "Mover contactos…" }).click();
    const dialogo = app.getByRole("dialog");
    const lista = dialogo.getByRole("list", { name: "Contactos de la columna" }).getByRole("checkbox");
    const total = await lista.count();
    expect(total).toBeGreaterThan(0);
    const mover = dialogo.getByRole("button", { name: /^Mover/ });
    await expect(mover).toBeDisabled();
    await lista.first().check();
    await expect(dialogo.getByText(`1 de ${total}`)).toBeVisible();
    await expect(mover).toBeEnabled();
    await dialogo.getByLabel("Seleccionar todos").check();
    await expect(dialogo.getByText(`${total} de ${total}`)).toBeVisible();
    await expect(dialogo.getByLabel("Columna de destino")).toBeVisible();
    await app.keyboard.press("Escape");
  });

  test("un número sin embudo en el filtro «Línea» no muestra tablero", async ({ app, isMobile }) => {
    test.skip(isMobile, "la barra de pestañas se prueba en escritorio");
    await abrir(app, "/pipeline");
    const selector = app.getByLabel("Línea");
    await expect(selector).toBeVisible();
    const sin = await selector.locator("option").evaluateAll((o) => (o as HTMLOptionElement[]).filter((e) => /sin embudo/.test(e.text)).map((e) => e.value));
    test.skip(!sin.length, "todos los números ya tienen embudo");
    await selector.selectOption(sin[0]);
    await expect(app.getByText("Este número todavía no tiene embudo").first()).toBeVisible();
    await expect(app.locator("[data-columna]")).toHaveCount(0);
    await selector.selectOption("");
    await expect(app.locator("[data-columna]").first()).toBeVisible();
  });

  test("la tarjeta no muestra el último mensaje en ninguna vista; la normal trae los avisos de seguimiento", async ({ app }) => {
    await abrirEmbudo(app);
    // Ni la compacta (por defecto) ni la normal enseñan quién escribió lo último.
    await expect(app.getByText(/Nota interna:|Redzy respondió|Sistema:/)).toHaveCount(0);
    await app.getByRole("button", { name: /vista compacta/ }).click();
    await expect(app.getByText(/Nota interna:|Redzy respondió|Sistema:/)).toHaveCount(0);
    await expect(app.getByText(/Tarea vencida|Sin respuesta/).first()).toBeVisible();
    await app.getByRole("button", { name: /vista compacta/ }).click();
  });

  test("al marcar contactos aparece la barra de acciones; marcar una columna entera y Escape la quitan", async ({ app, isMobile }) => {
    test.skip(isMobile, "la selección se prueba en escritorio");
    await abrirEmbudo(app);
    const columna = app.locator("[data-columna]").filter({ has: app.locator("[data-card]") }).first();
    const nombre = (await columna.getAttribute("data-columna"))!;
    const total = await columna.locator("[data-card]").count();
    await app.getByLabel(`Marcar todos los de ${nombre}`).check();
    const barra = app.locator("[role=toolbar][aria-label=\"Acciones para los contactos marcados\"]"); // por CSS: con un menú abierto la barra queda oculta al lector de pantalla
    await expect(barra).toBeVisible();
    await expect(barra.getByRole("status")).toContainText(`${total} ${total === 1 ? "marcado" : "marcados"}`);
    await barra.getByRole("button", { name: "Cambiar columna" }).click();
    await expect(app.getByRole("menuitem").first()).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(app.locator("[role=menu]")).toHaveCount(0); // el menú termina de cerrarse antes del segundo Escape
    await app.keyboard.press("Escape");
    await expect(barra).toHaveCount(0);
    // Marcar de uno en uno.
    await columna.locator("[data-card]").first().hover();
    await columna.getByRole("checkbox", { name: /^Marcar a / }).first().check();
    await expect(barra.getByRole("status")).toContainText("1 marcado");
    await barra.getByRole("button", { name: "Quitar la selección" }).click();
    await expect(barra).toHaveCount(0);
  });

  test("la vista compacta achica las tarjetas y se recuerda; una columna se contrae y se vuelve a expandir", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    await abrirEmbudo(app);
    const tarjeta = tarjetas(app).first();
    // La compacta viene puesta por defecto; la vista normal es más alta.
    await expect(app.getByRole("button", { name: "Desactivar vista compacta" })).toBeVisible();
    const baja = (await tarjeta.boundingBox())!.height;
    await app.getByRole("button", { name: /vista compacta/ }).click();
    await expect.poll(async () => (await tarjetas(app).first().boundingBox())!.height).toBeGreaterThan(baja + 20);
    await app.reload();
    await expect(app.getByRole("button", { name: "Activar vista compacta" })).toBeVisible();
    await app.getByRole("button", { name: /vista compacta/ }).click();
    await expect(app.getByRole("button", { name: "Desactivar vista compacta" })).toBeVisible();

    const nombre = (await app.locator("[data-columna]").first().getAttribute("data-columna"))!;
    await app.getByRole("button", { name: `Contraer la columna ${nombre}` }).click();
    await expect(app.locator(`[data-columna="${nombre}"][data-colapsada]`)).toBeVisible();
    await app.getByRole("button", { name: `Expandir la columna ${nombre}` }).click();
    await expect(app.locator(`[data-columna="${nombre}"][data-colapsada]`)).toHaveCount(0);
  });

  test("personalizar una columna manda el nombre con icono y el color al servidor", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    const envios: string[] = [];
    await app.route(/\/api\/pipeline\/stages\/[a-z0-9]+$/, (route) => {
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: [] });
    });
    await abrirEmbudo(app);
    const nombre = (await app.locator("[data-columna]").first().getAttribute("data-columna"))!;
    await app.getByRole("button", { name: `Opciones de la columna ${nombre}` }).click();
    await app.getByRole("menuitem", { name: "Personalizar columna…" }).click();
    await expect(app.getByRole("dialog").getByRole("button", { name: /^Añadir / })).toHaveCount(0); // ya no hay iconos
    await app.getByRole("radio", { name: "Color #8b5cf6" }).click();
    await app.getByLabel("Color personalizado").fill("#12ab34"); // la paleta libre
    await app.getByLabel("Probabilidad de compra (%)").fill("40");
    await app.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    expect(JSON.parse(envios[0]!)).toEqual({ name: nombre, color: "#12ab34", probability: 40 });
  });

  test("el título del embudo dice cuántos contactos hay", async ({ app }) => {
    await abrirEmbudo(app);
    await expect(app.getByText(/\d+ contactos? · .* abiertos · .* esperado/)).toBeVisible();
    await expect(app.getByRole("region", { name: "Resumen del embudo" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: /^Vistas/ })).toHaveCount(0);
  });

  test("atajos: «/» busca, «N» abre «Añadir» con la opción de contacto nuevo, que crea y lo deja en la columna", async ({ app, isMobile }) => {
    test.skip(isMobile, "los atajos son de teclado");
    const envios: string[] = [];
    await app.route(/\/api\/contacts$/, (route) => (route.request().method() === "POST" ? route.fulfill({ status: 200, json: { personId: "p-nuevo", created: true } }) : route.continue()));
    await app.route(/\/api\/pipeline\/[a-z0-9]+\/contacts$/, (route) => {
      if (route.request().method() !== "POST") return route.continue();
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: { added: 1 } });
    });
    await abrirEmbudo(app);
    await app.keyboard.press("/");
    await expect(app.locator("#buscar-embudo")).toBeFocused();
    await app.keyboard.press("Escape");
    await app.locator("main").click({ position: { x: 40, y: 40 } });
    await app.keyboard.press("n");
    const dialogo = app.getByRole("dialog");
    await expect(dialogo).toBeVisible();
    await dialogo.getByRole("button", { name: "Contacto nuevo" }).click();
    await dialogo.getByLabel("Nombre del contacto nuevo").fill("Prueba Rápida");
    await dialogo.getByLabel("Teléfono del contacto nuevo").fill("+573001112233");
    await dialogo.getByRole("button", { name: "Crear y añadir" }).click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    const cuerpo = JSON.parse(envios[0]!);
    expect(cuerpo.personIds).toEqual(["p-nuevo"]);
    expect(cuerpo.stageId).toBeTruthy();
  });

  test("cada columna se puede ordenar y la elección se recuerda", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    await abrirEmbudo(app);
    const columna = app.locator("[data-columna]").filter({ has: app.locator("[data-card]") }).first();
    const nombre = (await columna.getAttribute("data-columna"))!;
    await expect(app.getByRole("button", { name: `Ordenar la columna ${nombre}` })).toBeVisible(); // siempre a la vista, sin pasar el ratón
    await expect(app.getByRole("button", { name: `Ordenar la columna ${nombre}` })).toContainText("Ordenar");
    await app.getByRole("button", { name: `Ordenar la columna ${nombre}` }).click();
    await expect(app.getByRole("menuitem")).toHaveCount(4);
    await app.getByRole("menuitem", { name: /Mayor valor primero/ }).click();
    await expect(app.getByRole("button", { name: `Ordenar la columna ${nombre}` })).toContainText("Mayor valor");
    await app.reload();
    await expect(app.getByRole("button", { name: `Ordenar la columna ${nombre}` })).toContainText("Mayor valor");
    await app.getByRole("button", { name: `Ordenar la columna ${nombre}` }).click();
    await app.getByRole("menuitem", { name: /Más antiguas/ }).click();
  });

  test("con una tarjeta enfocada, las flechas recorren el tablero y Espacio la marca", async ({ app, isMobile }) => {
    test.skip(isMobile, "las flechas son de teclado");
    await abrirEmbudo(app);
    const columna = app.locator("[data-columna]").filter({ has: app.locator("[data-card]") }).first();
    const tarjetasDeLaColumna = columna.locator("[data-card]");
    const total = await tarjetasDeLaColumna.count();
    await tarjetasDeLaColumna.first().focus();
    await expect(tarjetasDeLaColumna.first()).toBeFocused();
    if (total > 1) {
      await app.keyboard.press("ArrowDown");
      await expect(tarjetasDeLaColumna.nth(1)).toBeFocused();
      await app.keyboard.press("ArrowUp");
      await expect(tarjetasDeLaColumna.first()).toBeFocused();
    }
    await app.keyboard.press(" ");
    await expect(app.getByRole("toolbar", { name: "Acciones para los contactos marcados" }).getByRole("status")).toContainText("1 marcado");
    await app.keyboard.press(" ");
    await expect(app.getByRole("toolbar", { name: "Acciones para los contactos marcados" })).toHaveCount(0);
  });

  test("los sonidos del embudo vienen activos, se apagan y se recuerdan; los totales de columna van en negrita", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    await abrirEmbudo(app);
    const boton = app.getByRole("button", { name: "Sonidos del embudo" });
    await expect(boton).toHaveAttribute("aria-pressed", "true"); // viene activo
    await boton.click();
    await app.reload();
    await expect(app.getByRole("button", { name: "Sonidos del embudo" })).toHaveAttribute("aria-pressed", "false");
    await app.getByRole("button", { name: "Sonidos del embudo" }).click();
    const peso = await app.locator("[data-columna] b").first().evaluate((el) => Number(getComputedStyle(el).fontWeight));
    expect(peso).toBeGreaterThanOrEqual(700);
  });

  test("el filtro de línea deja ver solo el embudo de un número", async ({ app, isMobile }) => {
    test.skip(isMobile, "la barra de pestañas se prueba en escritorio");
    await abrir(app, "/pipeline");
    const nombre = `Linea ${Date.now() % 100000}`;
    await crearEmbudo(app, nombre);
    const selector = app.getByLabel("Línea");
    await expect(selector).toBeVisible();
    const total = await app.getByRole("tab").count();
    const valor = await selector.locator("option").evaluateAll((o) => (o as HTMLOptionElement[]).filter((e) => e.value && e.value !== "sin" && !/sin embudo/.test(e.text)).map((e) => e.value));
    expect(valor.length).toBeGreaterThan(0);
    await selector.selectOption(valor[valor.length - 1]);
    await expect(app.getByRole("tab")).toHaveCount(1);
    await selector.selectOption("");
    await expect(app.getByRole("tab")).toHaveCount(total);
    await app.getByRole("tab", { name: nombre }).click({ button: "right" });
    await app.getByRole("menuitem", { name: "Eliminar embudo" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(app.getByRole("tab", { name: nombre })).toHaveCount(0);
  });

  test("la tarjeta muestra canal y asesor; las etiquetas se despliegan; el menú ⋮ trae las opciones", async ({ app }) => {
    await abrirEmbudo(app);
    const tarjeta = conChat(app).first();
    await expect(tarjeta.getByRole("button", { name: "Ver chat" })).toHaveCount(0);
    const conEtiquetas = tarjetas(app).filter({ has: app.getByRole("button", { name: /^Etiquetas \(/ }) }).first();
    if (await conEtiquetas.count()) {
      const boton = conEtiquetas.getByRole("button", { name: /^Etiquetas \(/ });
      await expect(boton).toHaveAttribute("aria-expanded", "false");
      await boton.click();
      await expect(boton).toHaveAttribute("aria-expanded", "true");
    }
    await tarjeta.getByRole("button", { name: /^Opciones de/ }).click();
    for (const op of [/Info del contacto/, /Etiquetas/, /Editar valor/, /favoritos/, /rchivar contacto/, /Bloquear contacto|Desbloquear contacto/, /Vaciar chat/, /Eliminar del embudo/]) {
      await expect(app.getByRole("menuitem", { name: op })).toBeVisible();
    }
    await app.keyboard.press("Escape");
  });

  test("«Info del contacto» abre la página del contacto, con la flecha de vuelta al embudo", async ({ app }) => {
    await abrirEmbudo(app);
    await conChat(app).first().getByRole("button", { name: /^Opciones de/ }).click();
    await app.getByRole("menuitem", { name: /Info del contacto/ }).click();
    await expect(app).toHaveURL(/\/contactos\/.+volver=/);
    await expect(app.getByRole("link", { name: /Embudo de ventas/ })).toBeVisible();
  });

  test("todas las columnas miden lo mismo de alto, aunque el total sea largo", async ({ app }) => {
    await abrirEmbudo(app);
    const alturas = await app.locator("[data-columna]:not([data-colapsada])").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(alturas.length).toBeGreaterThan(1);
    expect(new Set(alturas).size).toBe(1);
    const cabeceras = await app.locator("[data-columna]:not([data-colapsada]) [data-manija-columna]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(new Set(cabeceras).size).toBe(1);
  });

  test("la barra para recorrer el embudo está debajo de las columnas", async ({ app }) => {
    await abrirEmbudo(app);
    const franja = (await app.locator("[data-franja-tablero]").boundingBox())!;
    const desborda = await app.locator("[data-franja-tablero]").evaluate((el) => el.scrollWidth - el.clientWidth > 8);
    test.skip(!desborda, "el embudo cabe entero en la pantalla");
    const barra = (await app.getByRole("slider", { name: "Moverse por el embudo" }).boundingBox())!;
    expect(barra.y).toBeGreaterThanOrEqual(franja.y + franja.height - 2);
  });

  test("«Editar valor» del menú de la tarjeta manda el nuevo valor al servidor", async ({ app }) => {
    const envios: string[] = [];
    await app.route(/\/api\/pipeline\/opportunities\/[a-z0-9]+$/, (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: {} });
    });
    await abrirEmbudo(app);
    await tarjetas(app).first().getByRole("button", { name: /^Opciones de/ }).click();
    await app.getByRole("menuitem", { name: /Editar valor/ }).click();
    await app.getByLabel("Valor de la oportunidad").fill("1250000");
    await app.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    expect(JSON.parse(envios[0]!)).toMatchObject({ value: 1250000 });
  });

  test("la probabilidad de compra se pide al crear y al personalizar una columna, y de ella sale el esperado", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    const pregunta = "¿Qué tan probable es que las personas en esta etapa realicen una compra?";
    const envios: string[] = [];
    await app.route(/\/api\/pipeline\/[a-z0-9]+\/stages$/, (route) => {
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: [] });
    });
    await abrirEmbudo(app);
    await app.getByRole("button", { name: "Agregar columna" }).click();
    await app.getByRole("dialog").getByRole("textbox").first().fill("Seguimiento");
    await expect(app.getByRole("dialog").getByText(pregunta)).toBeVisible();
    await app.getByLabel("Probabilidad de compra (%)").fill("35");
    await app.getByRole("dialog").getByRole("button", { name: /^(Agregar|Guardar|Crear)/ }).last().click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    expect(JSON.parse(envios[0]!)).toEqual({ name: "Seguimiento", probability: 35, kind: "OPEN" });
  });

  test("al crear una columna se elige el tipo; en las de cierre no se pregunta la probabilidad", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    const envios: string[] = [];
    await app.route(/\/api\/pipeline\/[a-z0-9]+\/stages$/, (route) => {
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: [] });
    });
    await abrirEmbudo(app);
    await app.getByRole("button", { name: "Agregar columna" }).click();
    const dialogo = app.getByRole("dialog");
    for (const tipo of ["Oportunidad abierta", "Venta concretada", "Venta perdida"]) await expect(dialogo.getByRole("radio", { name: new RegExp(tipo) })).toBeVisible();
    await expect(dialogo.getByLabel("Probabilidad de compra (%)")).toBeVisible();
    await dialogo.getByRole("radio", { name: /Venta concretada/ }).check();
    await expect(dialogo.getByLabel("Probabilidad de compra (%)")).toHaveCount(0);
    await dialogo.getByRole("textbox").first().fill("Ganado con anticipo");
    await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    expect(JSON.parse(envios[0]!)).toEqual({ name: "Ganado con anticipo", kind: "WON" });
  });

  test("al crear una columna también se elige el color, con la paleta libre", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    const envios: string[] = [];
    await app.route(/\/api\/pipeline\/[a-z0-9]+\/stages$/, (route) => {
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: [] });
    });
    await abrirEmbudo(app);
    await app.getByRole("button", { name: "Agregar columna" }).click();
    const dialogo = app.getByRole("dialog");
    await dialogo.getByRole("textbox").first().fill("Con color");
    await dialogo.getByRole("radio", { name: "Color #8b5cf6" }).click();
    await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    expect(JSON.parse(envios[0]!)).toEqual({ name: "Con color", kind: "OPEN", probability: 10, color: "#8b5cf6" });
  });

  test("el embudo de ventas no ofrece la columna libre; al crear un embudo se elige Ventas o Libre", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    const envios: string[] = [];
    await app.route(/\/api\/pipeline$/, (route) => {
      if (route.request().method() !== "POST") return route.continue();
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: [{ id: "x", name: "Procesos", isDefault: false, kind: "FREE", stages: [] }] });
    });
    await abrirEmbudo(app);
    await app.getByRole("button", { name: "Agregar columna" }).click();
    await expect(app.getByRole("dialog").getByRole("radio", { name: /^Libre/ })).toHaveCount(0);
    await app.keyboard.press("Escape");
    await app.getByRole("button", { name: "Nuevo embudo" }).click();
    const dialogo = app.getByRole("dialog");
    await expect(dialogo.getByRole("radio", { name: /^Ventas/ })).toBeChecked();
    await dialogo.getByRole("radio", { name: /^Libre/ }).check();
    await dialogo.getByPlaceholder(/Postventa/).fill("Procesos");
    const numero = dialogo.getByLabel("Número del embudo");
    if (await numero.isVisible()) await numero.selectOption({ index: 1 });
    await dialogo.getByRole("button", { name: "Crear", exact: true }).click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    expect(JSON.parse(envios[0]!)).toMatchObject({ name: "Procesos", kind: "FREE" });
  });

  test("en un embudo libre las columnas libres no muestran dinero ni probabilidad y se puede sumar una columna libre", async ({ app, isMobile }) => {
    test.skip(isMobile, "se prueba en escritorio");
    await app.route(/\/api\/pipeline\/board\?/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.pipeline.kind = "FREE";
      json.columns[0].stage.flow = true;
      json.columns[0].stage.probability = 0;
      await route.fulfill({ response: res, json });
    });
    await abrirEmbudo(app);
    const col = app.locator("[data-columna]").first();
    await expect(col.getByText("columna libre")).toBeVisible();
    await expect(col.getByText(/esperado/)).toHaveCount(0);
    await expect(col.getByText(/\$\s?\d/)).toHaveCount(0); // ni totales ni valores en las tarjetas
    await expect(app.getByText(/abiertos · .* esperado/)).toHaveCount(0);
    await col.getByRole("button", { name: /^Opciones de (?!la columna)/ }).first().click();
    await expect(app.getByRole("menuitem", { name: /Editar valor/ })).toHaveCount(0);
    await app.keyboard.press("Escape");
    await app.getByRole("button", { name: "Agregar columna" }).click();
    const dialogo = app.getByRole("dialog");
    await expect(dialogo.getByRole("radio", { name: /^Libre/ })).toBeChecked();
    await expect(dialogo.getByLabel("Probabilidad de compra (%)")).toHaveCount(0);
    await expect(dialogo.getByRole("radio", { name: /^Oportunidad abierta/ })).toBeVisible();
  });

  test("un clic en la tarjeta abre la hoja de vida a un lado; «Chat» abre el chat y la hoja se corre sin cerrarse", async ({ app, isMobile }) => {
    await abrirEmbudo(app);
    await abrirFichaDe(conChat(app).first());
    const ficha = app.locator("[data-panel-ficha]");
    const chat = app.locator("[data-panel-chat]");
    await expect(ficha).toBeVisible();
    await expect(chat).toHaveCount(0); // primero la hoja de vida, no el chat
    await expect(ficha.getByRole("button", { name: "Escribir" })).toHaveCount(0);
    await expect(ficha.getByRole("button", { name: "Chat", exact: true })).toBeVisible();
    if (!isMobile) expect((await ficha.boundingBox())!.width).toBeLessThan(700); // en una parte de la pantalla, no completa
    const antes = isMobile ? 0 : (await ficha.boundingBox())!.x + (await ficha.boundingBox())!.width;
    await ficha.getByRole("button", { name: "Chat", exact: true }).click();
    await expect(chat).toBeVisible();
    await expect(ficha).toBeVisible(); // la hoja sigue abierta
    if (!isMobile) {
      // Los paneles se deslizan al abrir: se espera a que terminen para medir.
      await expect(async () => {
        const f = (await ficha.boundingBox())!;
        const c = (await chat.boundingBox())!;
        expect(Math.round(f.x + f.width)).toBe(Math.round(c.x)); // la hoja queda pegada a la izquierda del chat
      }).toPass({ timeout: 8000 });
      const f = (await ficha.boundingBox())!;
      expect(f.x + f.width).toBeLessThan(antes + 1); // se corrió a la izquierda
    }
    await chat.getByRole("button", { name: /Cerrar el chat|Ocultar el chat/ }).first().click();
    await expect(chat).toHaveCount(0);
    await expect(ficha).toBeVisible();
    await ficha.getByRole("button", { name: "Cerrar la hoja de vida" }).click();
    await expect(ficha).toHaveCount(0);
  });

  test("el botón Chat de la hoja de vida siempre está: sin conversación, abre (o deja) un chat para el contacto", async ({ app }) => {
    const envios: string[] = [];
    await app.route(/\/api\/contacts\/[a-z0-9]+$/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.conversations = []; // un contacto que todavía no tiene mensajes
      await route.fulfill({ response: res, json });
    });
    await app.route(/\/api\/conversations\/open$/, (route) => {
      envios.push(route.request().postData() ?? "");
      return route.fulfill({ status: 200, json: { conversationId: "no-existe" } });
    });
    await abrirEmbudo(app);
    await abrirFichaDe(tarjetas(app).first());
    const boton = app.locator("[data-panel-ficha]").getByRole("button", { name: "Chat", exact: true });
    await expect(boton).toBeVisible();
    await boton.click();
    await expect.poll(() => envios.length).toBeGreaterThan(0);
    expect(JSON.parse(envios[0]!)).toMatchObject({ personId: expect.any(String) });
  });

  test("cada pestaña de embudo dice a qué línea pertenece (icono y número o cuenta)", async ({ app }) => {
    await abrirEmbudo(app);
    const pestanas = app.getByRole("tab").filter({ has: app.locator("[data-linea]") });
    expect(await pestanas.count()).toBeGreaterThan(0);
    for (const p of await pestanas.all()) {
      const linea = (await p.locator("[data-linea]").innerText()).trim();
      expect(linea.length).toBeGreaterThan(0);
      if (linea !== "Sin línea") await expect(p.locator("svg, img").first()).toBeVisible(); // con línea: icono de la red
    }
  });

  test("el panel del chat es ancho", async ({ app, isMobile }) => {
    test.skip(isMobile, "en el celular el chat ocupa toda la pantalla");
    await abrirEmbudo(app);
    await abrirChatDe(conChat(app).first());
    // El diseño pide hasta 700 px, y nunca más de la mitad de la pantalla (a 1366 px son 683): se mide contra eso.
    const minimo = Math.min(700, app.viewportSize()!.width * 0.5) - 1;
    await expect(async () => {
      const ancho = (await app.locator("[data-panel-chat]").boundingBox())!.width;
      expect(ancho).toBeGreaterThanOrEqual(minimo);
    }).toPass({ timeout: 8000 });
  });

  test("la flecha de la esquina lleva al final del tablero y desde allí aparece la que regresa al inicio", async ({ app, isMobile }) => {
    test.skip(isMobile, "la flecha es de escritorio");
    await abrirEmbudo(app);
    const franja = app.locator("[data-franja-tablero]");
    const desborda = await franja.evaluate((el) => el.scrollWidth - el.clientWidth > 8);
    test.skip(!desborda, "el tablero cabe entero en esta pantalla");
    await app.getByRole("button", { name: "Ir a la esquina derecha" }).click();
    await expect.poll(() => franja.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft)).toBeLessThan(10);
    await app.getByRole("button", { name: "Ir a la esquina izquierda" }).click();
    await expect.poll(() => franja.evaluate((el) => el.scrollLeft)).toBe(0);
  });

  test("la barrita de arriba se arrastra, las flechas mueven una columna, el teclado también, y la página no se desplaza sola", async ({ app, isMobile }) => {
    await abrirEmbudo(app);
    const franja = app.locator("[data-franja-tablero]");
    const desborda = await franja.evaluate((el) => el.scrollWidth - el.clientWidth > 8);
    test.skip(!desborda, "el embudo cabe entero en la pantalla");
    const posicion = () => franja.evaluate((e) => e.scrollLeft);
    // Ninguna otra barra: ni la de la página ni la del tablero abajo.
    expect(await app.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const barra = app.getByRole("slider", { name: "Moverse por el embudo" });
    await expect(barra).toBeVisible();
    if (!isMobile) {
      // La rueda sobre la barrita mueve el tablero de lado a lado.
      const caja = (await barra.boundingBox())!;
      await app.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
      await app.mouse.wheel(0, 300);
      await expect.poll(posicion).toBeGreaterThan(100);
      await app.mouse.wheel(0, -600);
      await expect.poll(posicion).toBeLessThan(5);
    }
    await app.getByRole("button", { name: "Columna siguiente" }).click();
    await expect.poll(posicion).toBeGreaterThan(150);
    await app.getByRole("button", { name: "Columna anterior" }).click();
    await expect.poll(posicion).toBeLessThan(5);
    if (!isMobile) {
      await app.locator("main").click({ position: { x: 40, y: 40 } });
      await app.keyboard.press("ArrowRight");
      await expect.poll(posicion).toBeGreaterThan(150);
      await app.keyboard.press("ArrowLeft");
      await expect.poll(posicion).toBeLessThan(5);
      const caja = (await barra.boundingBox())!;
      await app.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
      await app.mouse.down();
      await app.mouse.move(caja.x + caja.width / 2 + 120, caja.y + caja.height / 2, { steps: 8 });
      await app.mouse.up();
      await expect.poll(posicion).toBeGreaterThan(100);
    }
  });

  test("la rueda del ratón fuera de las columnas mueve el tablero de lado; sobre una columna no", async ({ app, isMobile }) => {
    test.skip(isMobile, "la rueda es de escritorio");
    await abrirEmbudo(app);
    const franja = app.locator("[data-franja-tablero]");
    const posicion = () => franja.evaluate((e) => e.scrollLeft);
    const columnas = app.locator("[data-columna]");
    const primera = (await columnas.nth(0).boundingBox())!;
    const segunda = (await columnas.nth(1).boundingBox())!;
    // El hueco entre la primera y la segunda columna.
    const hueco = { x: (primera.x + primera.width + segunda.x) / 2, y: primera.y + 200 };
    expect(segunda.x - (primera.x + primera.width)).toBeGreaterThanOrEqual(6); // las columnas van casi pegadas
    await app.mouse.move(hueco.x, hueco.y);
    await app.mouse.wheel(0, 300);
    await expect.poll(posicion).toBeGreaterThan(100);
    const tras = await posicion();
    // Tras desplazarse, el hueco está en otro sitio: se busca de nuevo antes de rodar hacia arriba (hacia la izquierda).
    const a = (await columnas.nth(1).boundingBox())!;
    const b = (await columnas.nth(2).boundingBox())!;
    await app.mouse.move((a.x + a.width + b.x) / 2, a.y + 200);
    await app.mouse.wheel(0, -200);
    await expect.poll(posicion).toBeLessThan(tras);
    const antes = await posicion();
    const dentro = (await columnas.nth(1).boundingBox())!;
    await app.mouse.move(dentro.x + dentro.width / 2, dentro.y + 200);
    await app.mouse.wheel(0, 300);
    await app.waitForTimeout(300);
    expect(await posicion()).toBe(antes);
  });

  test("la flecha de arriba a la derecha oculta el chat y la hoja de vida a la vez; ya no hay botón rojo para ocultar el chat", async ({ app, isMobile }) => {
    await abrirEmbudo(app);
    await abrirChatDe(conChat(app).first());
    const chat = app.locator("[data-panel-chat]");
    const ficha = app.locator("[data-panel-ficha]");
    await expect(chat).toBeVisible();
    await expect(ficha).toBeVisible();
    await expect(app.getByRole("button", { name: "Ocultar el chat" })).toHaveCount(0); // el botón rojo del borde ya no existe
    if (!isMobile) {
      const alto = app.viewportSize()!.height;
      const caja = (await chat.boundingBox())!;
      expect(Math.round(caja.y + caja.height)).toBe(alto); // llega hasta abajo
      expect(caja.x + caja.width).toBeGreaterThan(app.viewportSize()!.width - 20); // y hasta la derecha
      expect(await app.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true); // la página no crece
    }
    const flecha = app.getByRole("button", { name: "Volver al embudo" });
    await expect(flecha).toBeVisible();
    // Está arriba, en la esquina izquierda del panel.
    const f = (await flecha.boundingBox())!;
    expect(f.y).toBeLessThan(60);
    expect(Math.abs(f.x - (await ficha.boundingBox())!.x)).toBeLessThan(40); // alineada con el borde izquierdo de los paneles
    await flecha.click();
    await expect(chat).toHaveCount(0); // salen deslizándose y después desaparecen
    await expect(ficha).toHaveCount(0);
    await expect(flecha).toHaveCount(0);
  });
});
