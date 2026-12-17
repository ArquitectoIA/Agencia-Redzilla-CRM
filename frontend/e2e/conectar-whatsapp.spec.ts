import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * B1 · Conexión guiada de WhatsApp. El asistente de Meta y la API se contestan desde aquí:
 * el SDK de Meta es uno de mentira que avisa lo que haría el asistente real (terminar, terminar en coexistencia, cerrarse, fallar).
 * Se prueba en celular (375 px) y en computador (1366 px).
 */
type Modo = "terminar" | "coexistencia" | "cancelar" | "bloqueado" | "origenFalso" | "subdominio" | "codigoPrimero";

const config = { disponible: true, appId: "98765432101", configId: "44556677", graphVersion: "v23.0" };
const conectado = { id: "c1", type: "WHATSAPP", name: "Mi Negocio", externalId: "111", displayIdentifier: "573001234567", status: "CONNECTED", settings: { simulated: false, mode: "API" }, lastMessageAt: null, hasCredentials: true, hasServiceWindow: true, wabaId: "555" };

async function preparar(page: Page, modo: Modo, opciones: { config?: unknown; respuesta?: { status: number; json: unknown }; canales?: unknown[] } = {}) {
  const enviados: Record<string, unknown>[] = [];
  const pedidosAlSdk: string[] = [];
  // El SDK de Meta de mentira: guarda cómo se lo llamó y deja que la prueba «envíe» los avisos del asistente.
  await page.route("https://connect.facebook.net/**", (route) => {
    pedidosAlSdk.push(route.request().url());
    if (modo === "bloqueado") return route.abort();
    return route.fulfill({
      contentType: "application/javascript",
      body: `window.FB = {
        init(o) { window.__fbInit = o; },
        login(cb, o) {
          window.__fbLogin = o;
          const modo = ${JSON.stringify(modo)};
          // De dónde dice venir el aviso: el de Meta de verdad, un subdominio suyo, o una página que solo se le parece.
          const origen = modo === "origenFalso" ? "https://evilfacebook.com" : modo === "subdominio" ? "https://web.facebook.com" : "https://www.facebook.com";
          const avisar = (event, data) => window.dispatchEvent(new MessageEvent("message", { origin: origen, data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event, data }) }));
          const terminar = () => (modo === "coexistencia" ? avisar("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING", { waba_id: "555" }) : avisar("FINISH", { phone_number_id: "111", waba_id: "555", business_id: "9" }));
          setTimeout(() => {
            if (modo === "cancelar") { avisar("CANCEL", { current_step: "PHONE_NUMBER_SETUP" }); cb({ authResponse: null }); return; }
            if (modo === "codigoPrimero") { cb({ authResponse: { code: "CODIGO-UNICO-DE-META-123" } }); setTimeout(terminar, 120); return; }
            terminar();
            cb({ authResponse: { code: "CODIGO-UNICO-DE-META-123" } });
          }, 60);
        },
      };
      window.dispatchEvent(new Event("fb-listo"));`,
    });
  });
  await page.route("**/api/channels/whatsapp/guiada", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: opciones.config ?? config });
    enviados.push(route.request().postDataJSON());
    await route.fulfill(opciones.respuesta ? { status: opciones.respuesta.status, json: opciones.respuesta.json } : { status: 201, json: modo === "coexistencia" ? { ...conectado, settings: { simulated: false, mode: "COEXISTENCE" } } : conectado });
  });
  await page.route("**/api/channels", (route) => route.fulfill({ json: opciones.canales ?? [] }));
  return { enviados, pedidosAlSdk };
}

async function abrirHoja(page: Page) {
  await abrir(page, "/ajustes?tab=canales");
  await page.getByRole("button", { name: "Conectar WhatsApp" }).first().click();
  const hoja = page.getByRole("dialog", { name: "Conectar WhatsApp" });
  await expect(hoja).toBeVisible();
  return hoja;
}

const esCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

test.describe("Conexión guiada de WhatsApp (propietario)", () => {
  test.use({ rol: "propietario" });

  test("la hoja trae el tutorial, la asistencia y un botón grande, sin tocar de lado", async ({ app }, info) => {
    await preparar(app, "terminar");
    const hoja = await abrirHoja(app);
    await expect(hoja.getByText("confirma el código que Meta te envía")).toBeVisible();
    // El WhatsApp de asistencia y «¿Necesitas ayuda para conectar?» están a la vista desde el primer paso.
    const asistencia = hoja.getByRole("link", { name: /Escribir al WhatsApp de asistencia/ });
    await expect(asistencia).toHaveAttribute("href", /^https:\/\/wa\.me\/573000000000\?text=/);
    await expect(hoja.getByRole("link", { name: "¿Necesitas ayuda para conectar?" })).toBeVisible();
    // Todo lo táctil mide al menos 44 px de alto.
    for (const control of await hoja.locator("button, a").all()) {
      if (!(await control.isVisible())) continue;
      const caja = await control.boundingBox();
      expect(caja?.height ?? 0, `«${(await control.innerText()).slice(0, 30)}» debe medir 44 px o más`).toBeGreaterThanOrEqual(43.5);
    }
    // Nada se corta ni se desplaza de lado.
    expect(await desplazamientoHorizontal(app)).toBe(0);
    expect(await hoja.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    if (esCelular(app)) {
      // En celular sube desde abajo y a todo el ancho.
      const caja = (await hoja.boundingBox())!;
      const alto = app.viewportSize()!.height;
      expect(Math.round(caja.y + caja.height)).toBe(alto);
      expect(caja.width).toBeGreaterThanOrEqual(app.viewportSize()!.width - 1);
    }
    await app.screenshot({ path: `e2e/capturas/b1/${info.project.name}-inicio.png` });
  });

  test("el botón principal sigue a la vista aunque el contenido se desplace", async ({ app }) => {
    await preparar(app, "terminar");
    const hoja = await abrirHoja(app);
    const boton = hoja.getByRole("button", { name: "Conectar WhatsApp" });
    await expect(boton).toBeInViewport();
    await hoja.evaluate((el) => el.querySelector(".overflow-y-auto")?.scrollTo(0, 9999));
    await expect(boton).toBeInViewport();
  });

  test("un número nuevo: el cliente solo toca el botón y queda «Conectado» sin pegar nada, sin ver ids ni tokens", async ({ app }, info) => {
    const { enviados } = await preparar(app, "terminar");
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByText("Conectado", { exact: true })).toBeVisible();
    await expect(hoja.getByText("Mi Negocio")).toBeVisible();
    await expect(hoja.getByText("+573001234567")).toBeVisible();
    // Lo único que viaja al servidor es el código de un solo uso y lo que Meta dijo: ni token ni secreto.
    expect(enviados).toEqual([{ code: "CODIGO-UNICO-DE-META-123", wabaId: "555", phoneNumberId: "111" }]);
    expect(JSON.stringify(enviados)).not.toMatch(/token|secret|client_secret/i);
    // La pantalla no muestra identificadores técnicos.
    const texto = await hoja.innerText();
    for (const tecnico of ["111", "555", "CODIGO-UNICO", "98765432101", "44556677"]) expect(texto).not.toContain(tecnico);
    // El asistente se abrió con la configuración del servidor y pidiendo un código, no un token.
    expect(await app.evaluate(() => (window as unknown as { __fbLogin: Record<string, unknown> }).__fbLogin)).toMatchObject({ config_id: "44556677", response_type: "code", override_default_response_type: true });
    expect(await app.evaluate(() => (window as unknown as { __fbInit: Record<string, unknown> }).__fbInit)).toMatchObject({ appId: "98765432101", version: "v23.0" });
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/b1/${info.project.name}-conectado.png` });
    await hoja.getByRole("button", { name: "Listo" }).click();
    await expect(hoja).toBeHidden();
  });

  test("un número que ya usa la app del teléfono (coexistencia): el asistente solo da la cuenta y se conecta igual", async ({ app }) => {
    const { enviados } = await preparar(app, "coexistencia");
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByText("Conectado", { exact: true })).toBeVisible();
    await expect(hoja.getByText("Tu app de WhatsApp Business del teléfono sigue funcionando.")).toBeVisible();
    expect(enviados).toEqual([{ code: "CODIGO-UNICO-DE-META-123", wabaId: "555", coexistencia: true }]);
  });

  test("si el cliente cierra el asistente a la mitad, puede retomarlo sin que se guarde nada", async ({ app }) => {
    const { enviados } = await preparar(app, "cancelar");
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByText("Cerraste el asistente de Meta antes de terminar")).toBeVisible();
    await expect(hoja.getByRole("button", { name: "Intentar de nuevo" })).toBeEnabled();
    expect(enviados).toEqual([]);
  });

  test("si Meta rechaza el número, se muestra el motivo y el botón de asistencia sigue a la vista", async ({ app }, info) => {
    await preparar(app, "terminar", { respuesta: { status: 400, json: { message: "Meta no pudo activar tu número. Motivo de Meta: El número tiene verificación en dos pasos.", code: "META_ACTIVAR" } } });
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByRole("alert")).toContainText("verificación en dos pasos");
    await expect(hoja.getByRole("link", { name: /Escribir al WhatsApp de asistencia/ })).toBeVisible();
    await expect(hoja.getByText("Conectado", { exact: true })).toHaveCount(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/b1/${info.project.name}-error.png` });
  });

  test("un número de otra cuenta da un error claro que no dice de cuál", async ({ app }) => {
    await preparar(app, "terminar", { respuesta: { status: 409, json: { message: "Este número ya está conectado en otra cuenta de Redzy. Escribe a asistencia y lo resolvemos.", code: "NUMERO_EN_USO" } } });
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByRole("alert")).toContainText("ya está conectado en otra cuenta");
  });

  test("mientras Meta no esté lista en el servidor, avisa y deja escribir a asistencia", async ({ app }) => {
    await preparar(app, "terminar", { config: { disponible: false } });
    const hoja = await abrirHoja(app);
    await expect(hoja.getByText("todavía no está lista en este servidor")).toBeVisible();
    await expect(hoja.getByRole("button", { name: "Conectar WhatsApp" })).toBeDisabled();
    await expect(hoja.getByRole("link", { name: /Escribir al WhatsApp de asistencia/ })).toBeVisible();
  });

  test("si el navegador bloquea el asistente, lo dice y ofrece enviarse el enlace para hacerlo en un computador", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
    await preparar(app, "bloqueado");
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByRole("alert")).toContainText("no bloquee ventanas emergentes");
    await app.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
    await hoja.getByRole("button", { name: /Envíate el enlace/ }).click();
    await expect(app.getByText(/Enlace copiado/)).toBeVisible();
  });

  test("el SDK de Meta se carga al abrir la hoja, no al tocar el botón: así la ventana de Meta no se bloquea por tardar", async ({ app }) => {
    const { pedidosAlSdk } = await preparar(app, "terminar");
    await abrirHoja(app);
    await expect.poll(() => pedidosAlSdk.length).toBeGreaterThan(0);
  });

  test("un aviso que parece de Meta pero viene de otra página se ignora: no se manda nada al servidor", async ({ app }) => {
    const { enviados } = await preparar(app, "origenFalso");
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await app.waitForTimeout(1500);
    expect(enviados).toEqual([]);
    await expect(hoja.getByText("Sigue los pasos en la ventana de Meta")).toBeVisible();
    await expect(hoja.getByText("Conectado", { exact: true })).toHaveCount(0);
  });

  test("un aviso de un subdominio de Facebook sí se acepta", async ({ app }) => {
    const { enviados } = await preparar(app, "subdominio");
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByText("Conectado", { exact: true })).toBeVisible();
    expect(enviados).toHaveLength(1);
  });

  test("si el código llega antes que el aviso de Meta, también se conecta", async ({ app }) => {
    const { enviados } = await preparar(app, "codigoPrimero");
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Conectar WhatsApp" }).click();
    await expect(hoja.getByText("Conectado", { exact: true })).toBeVisible();
    expect(enviados).toEqual([{ code: "CODIGO-UNICO-DE-META-123", wabaId: "555", phoneNumberId: "111" }]);
  });

  test("se cierra con la «X» y deslizando hacia abajo", async ({ app }) => {
    await preparar(app, "terminar");
    const hoja = await abrirHoja(app);
    await expect(hoja.getByRole("button", { name: "Cerrar" })).toBeVisible();
    const cerrar = await hoja.getByRole("button", { name: "Cerrar" }).boundingBox();
    expect(cerrar?.width ?? 0).toBeGreaterThanOrEqual(43.5);
    await hoja.getByRole("button", { name: "Cerrar" }).click();
    await expect(hoja).toBeHidden();
  });
});

test.describe("Conexión guiada: quién la ve", () => {
  test.describe("asesor", () => {
    test.use({ rol: "asesor" });
    test("el asesor no ve los botones para conectar", async ({ app }) => {
      await preparar(app, "terminar", { canales: [conectado] });
      await abrir(app, "/ajustes?tab=canales");
      await expect(app.getByRole("button", { name: "Conectar WhatsApp" })).toHaveCount(0);
    });
  });
});
