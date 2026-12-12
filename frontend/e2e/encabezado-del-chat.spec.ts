import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Encabezado del chat: debajo del nombre van el canal y, en pastillas de color, el teléfono y el ID del cliente
 * (lo que no tenga no sale). Cada pastilla se copia con un toque.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const encabezado = (page: Page) => page.locator("header").filter({ has: page.locator('a[href^="/contactos/"]') });

/** Cambia los identificadores del cliente que devuelve el servidor para el chat abierto (solo en esta prueba). */
async function conIdentificadores(page: Page, identifiers: { type: string; value: string }[], canal?: string) {
  await page.route(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const res = await route.fetch();
    const json = (await res.json()) as { person?: Record<string, unknown>; channel?: Record<string, unknown> };
    // /conversations/counts y similares no traen persona: se dejan tal cual.
    if (!json.person) return route.fulfill({ response: res, json });
    await route.fulfill({ response: res, json: { ...json, person: { ...json.person, identifiers }, channel: canal ? { ...json.channel, type: canal } : json.channel } });
  });
}

async function abrirChat(page: Page) {
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, /Carlos Andrés Pérez/).click();
  await expect(page).toHaveURL(/\/bandeja\/[a-z0-9]+/);
  await expect(page.locator('header a[href^="/contactos/"]')).toBeVisible();
}

test.describe("Encabezado del chat: datos del cliente", () => {
  // En el celular (menos de 640 px) el encabezado solo trae el teléfono: el ID y el usuario van en la ficha, siempre a la vista.
  test.beforeEach(async ({ app }, info) => {
    test.skip((app.viewportSize()?.width ?? 1280) < 640 && !/celular/.test(info.title), "En el celular el encabezado solo trae el teléfono");
  });

  test("celular: el encabezado solo trae el teléfono, sin ID ni usuario", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
    await abrirChat(app);
    const datos = app.getByTestId("datos-del-cliente");
    await expect(datos.getByRole("button", { name: /copiar teléfono/i })).toBeVisible();
    await expect(datos.getByRole("button", { name: /copiar id/i })).toHaveCount(0);
    await expect(datos.getByRole("button", { name: /copiar usuario/i })).toHaveCount(0);
  });

  test("el canal va antes del nombre y debajo salen el teléfono y el ID, en ese orden", async ({ app }) => {
    await conIdentificadores(app, [
      { type: "PHONE", value: "573001234567" },
      { type: "BSUID", value: "CO.13491208655302741918" },
    ]);
    await abrirChat(app);
    const datos = app.getByTestId("datos-del-cliente");
    const nombre = app.locator('header a[href^="/contactos/"]');
    const telefono = datos.getByRole("button", { name: /Copiar teléfono/i });
    const id = datos.getByRole("button", { name: /Copiar ID/i });
    await expect(telefono).toContainText("+57 300 123 4567");
    await expect(id).toContainText("CO.134…1918");
    // Se lee completo al pasar el mouse.
    await expect(id).toHaveAttribute("title", /CO\.13491208655302741918/);
    const yNombre = (await nombre.boundingBox())!;
    const yCuenta = (await app.getByTestId("cuenta-del-chat").boundingBox())!;
    const yTelefono = (await telefono.boundingBox())!;
    const yId = (await id.boundingBox())!;
    // El canal, antes del nombre y en su misma línea; los datos del cliente, debajo.
    expect(yCuenta.x).toBeLessThan(yNombre.x);
    expect(Math.abs(yCuenta.y + yCuenta.height / 2 - (yNombre.y + yNombre.height / 2))).toBeLessThanOrEqual(6);
    expect(yTelefono.y).toBeGreaterThanOrEqual(yNombre.y + yNombre.height - 2);
    // La pastilla del ID no repite la palabra «ID»: empieza directamente por el código.
    await expect(id).not.toContainText(/^s*ID/);
    expect(yTelefono.x).toBeLessThan(yId.x);
    // En la misma línea y dentro del encabezado, sin hacerlo más alto.
    expect(Math.abs(yTelefono.y - yId.y)).toBeLessThanOrEqual(2);
    const cabecera = (await encabezado(app).boundingBox())!;
    expect(yId.y + yId.height).toBeLessThanOrEqual(cabecera.y + cabecera.height + 1);
    expect(cabecera.height).toBeLessThanOrEqual(65);
    // Con color propio, no gris.
    const fondo = await telefono.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(fondo).not.toBe("rgba(0, 0, 0, 0)");
  });

  test("con un usuario muy largo la última pastilla se acorta con «…» y no se corta a medias", async ({ app }) => {
    // En pantallas angostas el teléfono y el ID ya llenan la fila y se desliza de lado (lo cubre otra prueba).
    test.skip((app.viewportSize()?.width ?? 0) < 1280, "solo en pantallas anchas");
    await conIdentificadores(app, [
      { type: "PHONE", value: "573185083892" },
      { type: "BSUID", value: "CO.18813491208655300815" },
      { type: "WA_USERNAME", value: "edwin_usuario_con_un_nombre_larguisimo_de_prueba" },
    ]);
    await abrirChat(app);
    const datos = app.getByTestId("datos-del-cliente");
    const usuario = datos.getByRole("button", { name: /Copiar usuario/i });
    await expect(usuario).toBeVisible();
    // Se lee completo al pasar el mouse y se copia completo.
    await expect(usuario).toHaveAttribute("title", /edwin_usuario_con_un_nombre_larguisimo_de_prueba/);
    const caja = (await datos.boundingBox())!;
    const pastilla = (await usuario.boundingBox())!;
    // La pastilla termina dentro de la fila: nada queda recortado en el borde.
    expect(pastilla.x + pastilla.width).toBeLessThanOrEqual(caja.x + caja.width + 1);
  });

  test("tocar el teléfono o el ID lo copia, con el «+» y sin espacios en el teléfono", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await conIdentificadores(app, [
      { type: "PHONE", value: "573001234567" },
      { type: "BSUID", value: "CO.13491208655302741918" },
    ]);
    await abrirChat(app);
    const datos = app.getByTestId("datos-del-cliente");
    await datos.getByRole("button", { name: /Copiar teléfono/i }).click();
    await expect(app.getByText("Teléfono copiado")).toBeVisible();
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe("+573001234567");
    await datos.getByRole("button", { name: /Copiar ID/i }).click();
    await expect(app.getByText("ID copiado")).toBeVisible();
    // Se copia el ID completo, no el abreviado.
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe("CO.13491208655302741918");
  });

  test("lo que el cliente no tiene no sale: sin ID solo el teléfono; sin teléfono solo el ID; sin nada, solo el canal", async ({ app }) => {
    await conIdentificadores(app, [{ type: "PHONE", value: "573001234567" }]);
    await abrirChat(app);
    const datos = app.getByTestId("datos-del-cliente");
    await expect(datos.getByRole("button", { name: /Copiar teléfono/i })).toBeVisible();
    await expect(datos.getByRole("button", { name: /Copiar ID/i })).toHaveCount(0);

    await app.unroute(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/);
    await conIdentificadores(app, [{ type: "BSUID", value: "CO.abc" }]);
    await app.reload();
    await expect(app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar ID/i })).toContainText("CO.abc");
    await expect(app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar teléfono/i })).toHaveCount(0);

    await app.unroute(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/);
    await conIdentificadores(app, []);
    await app.reload();
    await expect(app.getByTestId("cuenta-del-chat")).toBeVisible();
    await expect(app.getByTestId("datos-del-cliente").getByRole("button")).toHaveCount(0);
    await expect(app.locator('header a[href^="/contactos/"]')).toBeVisible();
  });

  test("el ID que se enseña es el de la plataforma del chat (Instagram: IGSID; Telegram: su ID), no otro", async ({ app }) => {
    await conIdentificadores(
      app,
      [
        { type: "PHONE", value: "573001234567" },
        { type: "BSUID", value: "BSUID-DE-WHATSAPP-1234" },
        { type: "IGSID", value: "IGSID-DE-INSTAGRAM-9876" },
      ],
      "INSTAGRAM",
    );
    await abrirChat(app);
    const id = app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar ID/i });
    await expect(id).toHaveAttribute("title", /IGSID-DE-INSTAGRAM-9876/);
    await expect(app.getByTestId("datos-del-cliente").getByText(/BSUID-DE-WHATSAPP/)).toHaveCount(0);
  });

  test("el usuario de WhatsApp sale como tercera pastilla (@usuario), en morado, y se copia con la @", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await conIdentificadores(app, [
      { type: "PHONE", value: "573001234567" },
      { type: "BSUID", value: "CO.13491208655302741918" },
      { type: "WA_USERNAME", value: "ana.gomez" },
    ]);
    await abrirChat(app);
    const datos = app.getByTestId("datos-del-cliente");
    const telefono = datos.getByRole("button", { name: /Copiar teléfono/i });
    const id = datos.getByRole("button", { name: /Copiar ID/i });
    const usuario = datos.getByRole("button", { name: /Copiar usuario/i });
    await expect(usuario).toContainText("@ana.gomez");
    // Sin icono de «@» al lado del texto (que ya lleva la suya): solo queda el icono de copiar.
    await expect(usuario.locator("svg")).toHaveCount(1);
    await expect(usuario).toHaveText(/^@ana\.gomez$/);
    const [x1, x2, x3] = [(await telefono.boundingBox())!.x, (await id.boundingBox())!.x, (await usuario.boundingBox())!.x];
    expect(x1).toBeLessThan(x2);
    expect(x2).toBeLessThan(x3);
    // Color propio, distinto del teléfono y del ID.
    const fondo = (b: typeof usuario) => b.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await fondo(usuario)).not.toBe(await fondo(telefono));
    expect(await fondo(usuario)).not.toBe(await fondo(id));
    await usuario.click();
    await expect(app.getByText("Usuario copiado")).toBeVisible();
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe("@ana.gomez");
  });

  test("un cliente con usuario y sin teléfono (Meta lo omite) se ve con su ID y su usuario", async ({ app }) => {
    await conIdentificadores(app, [
      { type: "BSUID", value: "CO.13491208655302741918" },
      { type: "WA_USERNAME", value: "ana.gomez" },
    ]);
    await abrirChat(app);
    const datos = app.getByTestId("datos-del-cliente");
    await expect(datos.getByRole("button", { name: /Copiar teléfono/i })).toHaveCount(0);
    await expect(datos.getByRole("button", { name: /Copiar ID/i })).toBeVisible();
    await expect(datos.getByRole("button", { name: /Copiar usuario/i })).toContainText("@ana.gomez");
  });

  test("el usuario de WhatsApp no sale en un chat de otra plataforma ni si viene vacío", async ({ app }) => {
    await conIdentificadores(app, [{ type: "IGSID", value: "IGSID-9876" }, { type: "WA_USERNAME", value: "ana.gomez" }], "INSTAGRAM");
    await abrirChat(app);
    await expect(app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar usuario/i })).toHaveCount(0);
    await expect(app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar ID/i })).toBeVisible();
    await app.unroute(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/);
    await conIdentificadores(app, [{ type: "PHONE", value: "573001234567" }, { type: "WA_USERNAME", value: "  @ " }]);
    await app.reload();
    await expect(app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar teléfono/i })).toBeVisible();
    await expect(app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar usuario/i })).toHaveCount(0);
  });

  test("un ID de 14 caracteres se muestra entero y uno de 15 se abrevia por el medio", async ({ app }) => {
    await conIdentificadores(app, [{ type: "BSUID", value: "ABCDEFGHIJKLMN" }]);
    await abrirChat(app);
    const id = () => app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar ID/i });
    await expect(id()).toContainText("ABCDEFGHIJKLMN");
    await app.unroute(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/);
    await conIdentificadores(app, [{ type: "BSUID", value: "ABCDEFGHIJKLMNO" }]);
    await app.reload();
    await expect(id()).toContainText("ABCDEF…LMNO");
  });

  test("cada plataforma enseña su propio ID (Telegram, Messenger, TikTok, chat web)", async ({ app }) => {
    const casos = [
      { canal: "TELEGRAM", tipo: "TELEGRAM_ID", valor: "TG-1111" },
      { canal: "MESSENGER", tipo: "PSID", valor: "PS-2222" },
      { canal: "TIKTOK", tipo: "TIKTOK_ID", valor: "TT-3333" },
      { canal: "WEBCHAT", tipo: "VISIT_ID", valor: "VI-4444" },
    ];
    for (const c of casos) {
      // Un ID de otro tipo, al lado, no debe colarse.
      await conIdentificadores(app, [{ type: "BSUID", value: "OTRO-NO-DEBE-SALIR" }, { type: c.tipo, value: c.valor }], c.canal);
      await abrirChat(app);
      await expect(app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar ID/i }), c.canal).toContainText(c.valor);
      await app.unroute(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/);
    }
  });

  test("un teléfono sin dígitos o un ID en blanco no sacan pastilla; el teléfono visto y el copiado son el mismo", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await conIdentificadores(app, [
      { type: "PHONE", value: "N/A" },
      { type: "BSUID", value: "   " },
    ]);
    await abrirChat(app);
    await expect(app.getByTestId("datos-del-cliente").getByRole("button")).toHaveCount(0);
    await app.unroute(/\/api\/conversations\/[a-z0-9]+(\?.*)?$/);
    await conIdentificadores(app, [{ type: "PHONE", value: " 57 (300) 123-4567 " }]);
    await app.reload();
    const tel = app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar teléfono/i });
    await expect(tel).toContainText("+57 300 123 4567");
    await tel.click();
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe("+573001234567");
  });

  test("al copiar sale el ✓ un momento y luego vuelve el icono; si el portapapeles falla, avisa", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await conIdentificadores(app, [{ type: "BSUID", value: "CO.13491208655302741918" }]);
    await abrirChat(app);
    const id = app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar ID/i });
    await expect(id.locator("svg.lucide-copy")).toBeVisible();
    await id.click();
    await expect(id.locator("svg.lucide-check")).toBeVisible();
    await expect(id.locator("svg.lucide-copy")).toBeVisible({ timeout: 4000 });
    // Sin portapapeles (navegador sin permiso): no finge que copió.
    await app.evaluate(() => {
      Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new Error("denegado")), configurable: true });
    });
    await id.click();
    await expect(app.getByText("No se pudo copiar. Cópialo a mano.")).toBeVisible();
    await expect(id.locator("svg.lucide-check")).toHaveCount(0);
  });

  test("con teléfono e ID largos el encabezado no crece en ningún ancho y las pastillas se pueden alcanzar", async ({ app }) => {
    await conIdentificadores(app, [
      { type: "PHONE", value: "573001234567" },
      { type: "BSUID", value: "CO.13491208655302741918" },
    ]);
    await abrirChat(app);
    const cabecera = (await encabezado(app).boundingBox())!;
    expect(cabecera.height).toBeLessThanOrEqual(65);
    // El teléfono es el primero y siempre cabe entero; el ID, si no cabe, se alcanza deslizando la fila.
    const fila = app.getByTestId("datos-del-cliente");
    const id = fila.getByRole("button", { name: /Copiar ID/i });
    await id.scrollIntoViewIfNeeded();
    const cajaId = (await id.boundingBox())!;
    const cajaFila = (await fila.boundingBox())!;
    // En el celular la fila mide ~120 px y el ID no cabe entero: basta con que, al deslizar, la mayor parte de la pastilla quede a la vista.
    const visible = Math.min(cajaId.x + cajaId.width, cajaFila.x + cajaFila.width) - Math.max(cajaId.x, cajaFila.x);
    expect(visible).toBeGreaterThanOrEqual(Math.min(cajaId.width, cajaFila.width) * 0.6);
  });

  test("con el teclado se llega a las pastillas y el aro de foco no queda recortado", async ({ app }) => {
    await conIdentificadores(app, [{ type: "PHONE", value: "573001234567" }]);
    await abrirChat(app);
    const tel = app.getByTestId("datos-del-cliente").getByRole("button", { name: /Copiar teléfono/i });
    await tel.focus();
    await expect(tel).toBeFocused();
    const [fila, boton] = await Promise.all([app.getByTestId("datos-del-cliente").boundingBox(), tel.boundingBox()]);
    // Entre la pastilla y el borde de la fila queda al menos lo que mide el aro (outline 2px + separación 1px).
    expect(boton!.y - fila!.y).toBeGreaterThanOrEqual(3);
    expect(fila!.y + fila!.height - (boton!.y + boton!.height)).toBeGreaterThanOrEqual(3);
  });
});
