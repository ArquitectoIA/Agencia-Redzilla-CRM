import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * E3 · Llaves de API y webhooks en Ajustes. Corre contra la API real (la base de demostración): crea y revoca llaves, da de alta
 * y borra webhooks. Solo el botón «Probar» se contesta en el navegador, porque llegaría a una dirección pública de verdad.
 * Se prueba en celular (375 px) y en escritorio (1366 px): sin desplazamiento de lado, botones de 44 px en el celular, ventanas
 * que suben desde abajo y la llave que no queda guardada en el navegador.
 */
const URL_PUBLICA = "https://203.0.113.10/redzy";

const esCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

async function abrirApi(page: Page) {
  await abrir(page, "/ajustes?tab=api");
  await expect(page.getByRole("heading", { name: "Llaves de API", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Webhooks", exact: true })).toBeVisible();
}

const hoja = (page: Page, nombre: string | RegExp) => page.getByRole("dialog", { name: nombre });

/** Altura de cada botón visible (por su nombre) dentro de `donde`. */
async function alturas(donde: ReturnType<Page["locator"]>) {
  return donde.getByRole("button").evaluateAll((botones) =>
    botones
      .filter((b) => (b as HTMLElement).offsetParent !== null)
      .map((b) => ({ nombre: (b.getAttribute("aria-label") ?? b.textContent ?? "").trim(), alto: Math.round(b.getBoundingClientRect().height) })),
  );
}

test.describe("API y webhooks (propietario)", () => {
  test.use({ rol: "propietario" });

  test("la pestaña «API y webhooks» está en Ajustes y queda en la dirección", async ({ app }) => {
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "API y webhooks", exact: true }).click();
    await expect(app).toHaveURL(/\/ajustes\?tab=api$/);
    await expect(app.getByRole("heading", { name: "Llaves de API", exact: true })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("crea una llave: se ve una sola vez, se copia con un toque y no queda guardada en el navegador", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await abrirApi(app);
    const nombre = `ERP e2e ${Date.now()}`;

    await app.getByRole("button", { name: "Crear llave" }).click();
    const nueva = hoja(app, "Nueva llave de API");
    await expect(nueva).toBeVisible();
    // El botón principal no se activa sin nombre ni permisos.
    await expect(nueva.getByRole("button", { name: "Crear llave" })).toBeDisabled();
    await nueva.getByLabel("Nombre").fill(nombre);
    await expect(nueva.getByRole("button", { name: "Crear llave" })).toBeDisabled();
    await nueva.getByLabel("Ver contactos").check();
    await nueva.getByLabel("Ver etiquetas").check();
    await nueva.getByRole("button", { name: "Crear llave" }).click();

    const lista = hoja(app, "Tu llave está lista");
    await expect(lista).toBeVisible();
    const llave = (await lista.getByTestId("secreto-unico").textContent())!.trim();
    expect(llave).toMatch(/^rzk_[a-f0-9]{8}_[A-Za-z0-9_-]{43}$/);
    await expect(lista.getByText("no se vuelve a mostrar")).toBeVisible();

    // Un toque para copiar.
    await lista.getByRole("button", { name: /Copiar llave de api/i }).click();
    await expect(lista.getByRole("button", { name: /Copiar llave de api/i })).toContainText("Copiado");
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe(llave);

    // Al cerrar, la llave desaparece de la pantalla y no está en el almacenamiento del navegador.
    await lista.getByRole("button", { name: "Ya la guardé" }).click();
    await expect(lista).toBeHidden();
    await expect(app.getByText(llave)).toHaveCount(0);
    const guardado = await app.evaluate(() => JSON.stringify({ ...window.localStorage }) + JSON.stringify({ ...window.sessionStorage }));
    expect(guardado).not.toContain(llave);

    const fila = app.getByTestId("fila-llave").filter({ hasText: nombre });
    await expect(fila).toContainText(llave.split("_")[1]);
    await expect(fila).toContainText("Ver contactos · Ver etiquetas");
    await expect(fila).toContainText("Activa");
    expect(await desplazamientoHorizontal(app)).toBe(0);

    // Revocar pide confirmación y deja la llave marcada.
    await fila.getByRole("button", { name: "Revocar" }).click();
    const confirmar = hoja(app, "¿Revocar esta llave?");
    await expect(confirmar).toContainText(nombre);
    await confirmar.getByRole("button", { name: "Revocar llave" }).click();
    await expect(fila).toContainText("Revocada");
    await expect(fila.getByRole("button", { name: "Revocar" })).toHaveCount(0);
  });

  test("alta de webhook: rechaza direcciones internas, muestra el secreto una vez, prueba y borra", async ({ app }) => {
    await app.route("**/api/webhook-endpoints/*/test", (route) => route.fulfill({ json: { ok: true, statusCode: 200, error: null, durationMs: 42 } }));
    await abrirApi(app);
    const nombre = `Webhook e2e ${Date.now()}`;

    await app.getByRole("button", { name: "Crear webhook" }).click();
    const nuevo = hoja(app, "Nuevo webhook");
    await expect(nuevo).toBeVisible();
    // La dirección abre el teclado de direcciones web.
    await expect(nuevo.getByLabel("Dirección que recibe los avisos")).toHaveAttribute("type", "url");
    await expect(nuevo.getByLabel("Dirección que recibe los avisos")).toHaveAttribute("inputmode", "url");
    // La lista corta de eventos, con nombres claros.
    for (const e of ["Mensaje recibido", "Contacto nuevo", "Cambio de etapa", "Oportunidad ganada", "Oportunidad perdida"]) await expect(nuevo.getByLabel(e)).toBeVisible();
    await expect(nuevo.getByLabel("Contacto nuevo")).toBeVisible();

    // Una dirección interna no se acepta, con un mensaje claro.
    await nuevo.getByLabel("Dirección que recibe los avisos").fill("http://127.0.0.1/hook");
    await nuevo.getByLabel("Mensaje recibido").check();
    await nuevo.getByRole("button", { name: "Crear webhook" }).click();
    await expect(nuevo.getByRole("alert")).toContainText("red interna");

    await nuevo.getByLabel("Dirección que recibe los avisos").fill(URL_PUBLICA);
    await nuevo.getByLabel("Nombre (opcional)").fill(nombre);
    await nuevo.getByLabel("Cambio de etapa").check();
    await nuevo.getByRole("button", { name: "Crear webhook" }).click();

    const listo = hoja(app, "Tu webhook está listo");
    await expect(listo).toBeVisible();
    const secreto = (await listo.getByTestId("secreto-unico").textContent())!.trim();
    expect(secreto).toMatch(/^whsec_/);
    await listo.getByRole("button", { name: "Ya lo guardé" }).click();
    await expect(app.getByText(secreto)).toHaveCount(0);

    const fila = app.getByTestId("fila-webhook").filter({ hasText: nombre });
    await expect(fila).toContainText(URL_PUBLICA);
    await expect(fila).toContainText("Mensaje recibido · Cambio de etapa");
    await expect(fila).toContainText("Activo");
    await expect(fila).toContainText("Aún sin avisos");
    expect(await desplazamientoHorizontal(app)).toBe(0);

    // Botón de prueba.
    await fila.getByRole("button", { name: "Probar" }).click();
    await expect(fila.getByRole("status")).toContainText("Funcionó");

    // Registro de entregas (todavía vacío porque la prueba se contestó en el navegador).
    await fila.getByRole("button", { name: "Ver entregas" }).click();
    await expect(hoja(app, "Entregas")).toContainText("Todavía no se ha enviado nada");
    await hoja(app, "Entregas").getByRole("button", { name: "Cerrar" }).click();

    // Apagar y encender.
    await fila.getByRole("button", { name: "Apagar" }).click();
    await expect(fila).toContainText("Apagado");
    await fila.getByRole("button", { name: "Encender" }).click();
    await expect(fila).toContainText("Activo");

    // Borrar pide confirmación.
    await fila.getByRole("button", { name: "Borrar" }).click();
    await hoja(app, "¿Borrar este webhook?").getByRole("button", { name: "Borrar webhook" }).click();
    await expect(app.getByTestId("fila-webhook").filter({ hasText: nombre })).toHaveCount(0);
  });

  test("el registro de entregas muestra cada intento, también los que fallaron, en tarjetas", async ({ app }) => {
    await app.route("**/api/webhook-endpoints", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: [{ id: "w1", url: URL_PUBLICA, description: "Mi ERP", events: ["message.received"], isActive: true, failing: true, failingSince: new Date().toISOString(), consecutiveFailures: 5, createdAt: new Date().toISOString(), lastDelivery: { success: false, statusCode: 500, at: new Date().toISOString() } }] })
        : route.continue(),
    );
    await app.route("**/api/webhook-endpoints/w1/deliveries**", (route) =>
      route.fulfill({
        json: {
          nextCursor: null,
          data: [
            { id: "d1", eventType: "message.received", isTest: false, success: false, statusCode: 500, error: "El destino respondió con el código 500", durationMs: 120, createdAt: new Date().toISOString() },
            { id: "d2", eventType: "webhook.test", isTest: true, success: true, statusCode: 200, error: null, durationMs: 30, createdAt: new Date().toISOString() },
          ],
        },
      }),
    );
    await abrirApi(app);
    const fila = app.getByTestId("fila-webhook");
    await expect(fila.getByText("Fallando", { exact: true })).toBeVisible();
    await expect(fila.getByRole("alert")).toContainText("falló 5 veces seguidas");
    await fila.getByRole("button", { name: "Ver entregas" }).click();
    const entregas = hoja(app, "Entregas");
    await expect(entregas.getByTestId("fila-entrega")).toHaveCount(2);
    await expect(entregas.getByTestId("fila-entrega").first()).toContainText("Mensaje recibido");
    await expect(entregas.getByTestId("fila-entrega").first()).toContainText("Falló");
    await expect(entregas.getByTestId("fila-entrega").first()).toContainText("código 500");
    await expect(entregas.getByTestId("fila-entrega").nth(1)).toContainText("Prueba");
    await expect(entregas.getByTestId("fila-entrega").nth(1)).toContainText("Entregado");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("estándar de celular y escritorio: botones táctiles, ventanas desde abajo y nada que se corte", async ({ app }) => {
    await app.route("**/api/webhook-endpoints", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: [{ id: "w1", url: "https://un-dominio-muy-largo-para-probar-que-el-texto-baja-de-linea.ejemplo-de-empresa.com.co/ruta/larguisima/de/prueba", description: "Conexión con el sistema contable de la empresa", events: ["message.received", "contact.created", "opportunity.stage_changed", "opportunity.won", "opportunity.lost"], isActive: true, failing: false, failingSince: null, consecutiveFailures: 0, createdAt: new Date().toISOString(), lastDelivery: null }] })
        : route.continue(),
    );
    await abrirApi(app);
    expect(await desplazamientoHorizontal(app)).toBe(0);

    if (esCelular(app)) {
      for (const { nombre, alto } of await alturas(app.getByTestId("fila-webhook"))) expect(alto, `«${nombre}» mide ${alto} px`).toBeGreaterThanOrEqual(44);
      for (const nombre of ["Crear llave", "Crear webhook"]) expect((await app.getByRole("button", { name: nombre }).boundingBox())!.height, nombre).toBeGreaterThanOrEqual(44);
    }

    // La ventana sube desde abajo, a todo el ancho en el celular, y el botón principal queda a la vista.
    await app.getByRole("button", { name: "Crear webhook" }).click();
    const nuevo = hoja(app, "Nuevo webhook");
    await expect(nuevo).toBeVisible();
    await app.waitForTimeout(450); // termina la animación de subida
    const caja = (await nuevo.boundingBox())!;
    const alto = app.viewportSize()!.height;
    expect(Math.round(caja.y + caja.height)).toBe(alto);
    if (esCelular(app)) expect(Math.round(caja.width)).toBe(app.viewportSize()!.width);
    await expect(nuevo.getByRole("button", { name: "Crear webhook" })).toBeInViewport();
    // Los campos son de 44 px o más en el celular y de 16 px de letra (no hacen zoom).
    if (esCelular(app)) {
      const campo = nuevo.getByLabel("Dirección que recibe los avisos");
      expect((await campo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await campo.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
      for (const e of ["Mensaje recibido", "Oportunidad perdida"]) expect((await nuevo.getByLabel(e).locator("xpath=ancestor::label").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    // Se cierra con la «X» del tamaño del dedo.
    const cerrar = nuevo.getByRole("button", { name: "Cerrar" });
    if (esCelular(app)) expect((await cerrar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await cerrar.click();
    await expect(nuevo).toBeHidden();

    // Nada se corta: la dirección larga baja de línea dentro de su tarjeta.
    const tarjeta = app.getByTestId("fila-webhook");
    const dentro = await tarjeta.evaluate((el) => [...el.querySelectorAll("*")].every((h) => h.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1));
    expect(dentro).toBe(true);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("responde a un toque en menos de 400 ms", async ({ app }) => {
    await abrirApi(app);
    const t0 = Date.now();
    await app.getByRole("button", { name: "Crear llave" }).click();
    await expect(hoja(app, "Nueva llave de API")).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(400);
  });
});

test.describe("API y webhooks: quién la ve", () => {
  test.use({ rol: "asesor" });

  test("el asesor no ve la pestaña y la dirección directa abre la primera", async ({ app }) => {
    await abrir(app, "/ajustes?tab=api");
    const principal = app.getByRole("main");
    await expect(principal.getByRole("button", { name: "Cuenta y marca", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(principal.getByRole("button", { name: "API y webhooks", exact: true })).toHaveCount(0);
    await expect(app.getByRole("heading", { name: "Llaves de API", exact: true })).toHaveCount(0);
  });
});

test.describe("API y webhooks: otra empresa", () => {
  test.use({ rol: "otraEmpresa" });

  test("no ve las llaves ni los webhooks de otra cuenta", async ({ app }) => {
    await abrirApi(app);
    await expect(app.getByTestId("fila-webhook").filter({ hasText: "203.0.113.10" })).toHaveCount(0);
    await expect(app.getByTestId("fila-llave").filter({ hasText: "ERP e2e" })).toHaveCount(0);
  });
});
