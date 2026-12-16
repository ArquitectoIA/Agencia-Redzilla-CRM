import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * A4 · Cuenta bloqueada por falta de pago: una sola pantalla con Redzy y tres acciones (pagar, desconectar el WhatsApp, escribir a
 * asistencia). Corre en todos los anchos del proyecto; el celular (375 px) y el computador (1366 px) son los que se revisan para el PR.
 * La API se simula en el navegador: el bloqueo del servidor lo prueba backend/test/cuenta-bloqueada.e2e-spec.ts.
 */
const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString();
const dentroDe = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString();
const CANAL = { id: "c1", type: "WHATSAPP", name: "Ventas", externalId: "123", displayIdentifier: "+57 300 000 0000", status: "CONNECTED", settings: {}, lastMessageAt: null, hasCredentials: true, hasServiceWindow: false };

/** La web recibe una cuenta con el plan, la fecha y el rol que se pidan, sin tocar la base. */
async function conCuenta(page: Page, parche: Record<string, unknown>, opciones: { plataforma?: boolean } = {}) {
  const sesion = JSON.parse(sesionDe("propietario"));
  sesion.user.isPlatformAdmin = !!opciones.plataforma;
  sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, ...parche }));
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
  return sesion;
}

async function simularApi(page: Page, canales: object[] = [CANAL]) {
  await page.route("**/api/billing/subscription", (r) => r.fulfill({ json: { precioMensualCop: 80_000, meses: 1, pagos: [] } }));
  const estado = { canales: canales.map((c) => ({ ...c })), patch: [] as { id: string; cuerpo: unknown }[] };
  await page.route("**/api/channels", (r) => r.fulfill({ json: estado.canales }));
  await page.route("**/api/channels/*", (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    const id = r.request().url().split("/").pop()!;
    estado.patch.push({ id, cuerpo: r.request().postDataJSON() });
    estado.canales = estado.canales.map((c) => ((c as { id: string }).id === id ? { ...c, status: "DISCONNECTED" } : c));
    return r.fulfill({ json: { ...CANAL, status: "DISCONNECTED" } });
  });
  return estado;
}

const pagar = (page: Page) => page.getByRole("button", { name: /^Pagar/ });
const celular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

test.describe("Cuenta bloqueada", () => {
  test.use({ rol: "propietario" });

  test("vencida el mismo día, en un plan de pago, queda bloqueada sin días de gracia", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: hace(1) });
    await simularApi(app);
    await abrir(app, "/bandeja");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    await expect(app.getByRole("heading", { name: "Tu cuenta está en pausa" })).toBeVisible();
    await expect(app.getByText("La IA, los flujos y los envíos están detenidos")).toBeVisible();
  });

  test("la pantalla cabe en una vista sin desplazarse, «Pagar» es el botón principal y todo toca a 44 px", async ({ app }) => {
    await conCuenta(app, { plan: "Demo", planVenceEl: hace(2) });
    await simularApi(app);
    await abrir(app, "/bandeja");
    await expect(pagar(app)).toBeVisible();
    await expect(pagar(app)).toContainText("80.000");
    const acciones = [pagar(app), app.getByRole("button", { name: "Desconectar mi WhatsApp" }), app.getByRole("link", { name: "Escribir a asistencia" })];
    for (const a of acciones) {
      await expect(a).toBeVisible();
      expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    const sobra = await app.evaluate(() => {
      const main = document.querySelector("main")!;
      return main.scrollHeight - main.clientHeight;
    });
    expect(sobra).toBeLessThanOrEqual(0);
    // «Pagar» es el principal: es el único botón relleno de la marca.
    const fondo = (b: ReturnType<typeof pagar>) => b.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await fondo(pagar(app))).not.toBe(await fondo(app.getByRole("button", { name: "Desconectar mi WhatsApp" })));
  });

  test("cualquier ruta muestra la misma pantalla y «Ayuda» sigue a la vista", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: hace(5) });
    await simularApi(app);
    for (const ruta of ["/contactos", "/suscripcion", "/pipeline"]) {
      await abrir(app, ruta);
      await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
      await expect(app.getByRole("button", { name: "Ayuda" }).first()).toBeVisible();
    }
  });

  test("«Pagar» pide el pago y lleva a Bold", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: hace(1) });
    await simularApi(app);
    let pedidos = 0;
    await app.route("**/api/billing/checkout", (r) => {
      pedidos++;
      return r.fulfill({ status: 201, json: { id: "pago-1", url: "https://checkout.bold.co/payment/LNK_prueba" } });
    });
    await app.route("https://checkout.bold.co/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>Bold simulado</h1>" }));
    await abrir(app, "/bandeja");
    await pagar(app).click();
    await expect(app).toHaveURL("https://checkout.bold.co/payment/LNK_prueba");
    expect(pedidos).toBe(1);
  });

  test("«Desconectar mi WhatsApp» pide confirmar en una ventana que sube desde abajo en el celular y la cuenta sigue bloqueada", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: hace(1) });
    const api = await simularApi(app);
    await abrir(app, "/bandeja");
    await app.getByRole("button", { name: "Desconectar mi WhatsApp" }).click();
    const hoja = app.getByRole("dialog", { name: "¿Desconectar tu WhatsApp?" });
    await expect(hoja).toBeVisible();
    if (celular(app)) {
      await expect.poll(async () => Math.round((await hoja.boundingBox())!.y + (await hoja.boundingBox())!.height)).toBe(app.viewportSize()!.height);
      await expect(hoja.getByRole("button", { name: "Cerrar" })).toBeVisible();
      expect((await hoja.getByRole("button", { name: "Cerrar" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await hoja.getByRole("button", { name: "Ahora no" }).click();
    expect(api.patch).toHaveLength(0);
    await app.getByRole("button", { name: "Desconectar mi WhatsApp" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Sí, desconectar" }).click();
    await expect(app.getByText("Tu WhatsApp está desconectado")).toBeVisible();
    expect(api.patch).toEqual([{ id: "c1", cuerpo: { status: "DISCONNECTED" } }]);
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    await expect(app.getByRole("button", { name: "Desconectar mi WhatsApp" })).toHaveCount(0);
  });

  test("«Escribir a asistencia» abre el WhatsApp de soporte con el nombre de la cuenta", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: hace(1) });
    await simularApi(app);
    await abrir(app, "/bandeja");
    const enlace = app.getByRole("link", { name: "Escribir a asistencia" });
    await expect(enlace).toHaveAttribute("href", /^https:\/\/wa\.me\//);
    expect(decodeURIComponent((await enlace.getAttribute("href"))!)).toContain("Mi cuenta es");
  });

  test("quien no es dueño ni administrador no ve «Desconectar»", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: hace(1), role: "AGENT" });
    await simularApi(app);
    await abrir(app, "/bandeja");
    await expect(pagar(app)).toBeVisible();
    await expect(app.getByRole("button", { name: "Desconectar mi WhatsApp" })).toHaveCount(0);
  });

  test("al pagar se reactiva sola: vuelve de Bold, el aviso lo confirma y la bandeja regresa", async ({ app }) => {
    const sesion = await conCuenta(app, { plan: "Básico", planVenceEl: hace(1) });
    await simularApi(app);
    const pago = { id: "pago-1", amountCop: 80_000, months: 1, periodStart: hace(0), periodEnd: dentroDe(30), paidAt: hace(0), createdAt: hace(0), failureReason: null };
    let aprobado = false;
    await app.route("**/api/billing/payments/pago-1", (r) => r.fulfill({ json: { ...pago, status: aprobado ? "APPROVED" : "PENDING" } }));
    await abrir(app, "/suscripcion?pago=pago-1");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    await expect(app.getByText("Confirmando tu pago con Bold")).toBeVisible();
    // El aviso firmado de Bold llega: el servidor deja la fecha nueva y la sesión ya la trae.
    aprobado = true;
    await app.route("**/api/auth/refresh", (r) => r.fulfill({ json: { ...sesion, user: { ...sesion.user, accounts: sesion.user.accounts.map((c: object) => ({ ...c, planVenceEl: dentroDe(30) })) } } }));
    await expect(app.getByTestId("pantalla-bloqueada")).toHaveCount(0, { timeout: 15_000 });
    await expect(app.getByRole("heading", { name: "Suscripción" })).toBeVisible();
  });

  test("si el servidor dice «cuenta bloqueada», la pantalla aparece aunque el reloj del aparato diga que está al día", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: dentroDe(5) });
    await simularApi(app);
    await app.route("**/api/conversations**", (r) => r.fulfill({ status: 403, json: { message: "Tu cuenta está bloqueada por falta de pago.", code: "CUENTA_BLOQUEADA" } }));
    await abrir(app, "/bandeja");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
  });

  test("con la pestaña abierta, la pantalla aparece sola cuando el plan vence", async ({ app }) => {
    await app.clock.install({ time: new Date() });
    await conCuenta(app, { plan: "Básico", planVenceEl: new Date(Date.now() + 40_000).toISOString() });
    await simularApi(app);
    await abrir(app, "/suscripcion");
    await expect(app.getByTestId("pantalla-bloqueada")).toHaveCount(0);
    await app.clock.fastForward("01:00");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
  });

  test("al día o sin fecha no se bloquea, y el administrador de la plataforma nunca queda bloqueado", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: dentroDe(10) });
    await simularApi(app);
    await abrir(app, "/suscripcion");
    await expect(app.getByTestId("pantalla-bloqueada")).toHaveCount(0);
    await app.unroute("**/api/auth/refresh");
    await conCuenta(app, { plan: "Básico", planVenceEl: null });
    await app.reload();
    await expect(app.locator("main").first()).toBeVisible();
    await expect(app.getByTestId("pantalla-bloqueada")).toHaveCount(0);
    await app.unroute("**/api/auth/refresh");
    await conCuenta(app, { plan: "Demo", planVenceEl: hace(10) }, { plataforma: true });
    await app.reload();
    await expect(app.locator("main").first()).toBeVisible();
    await expect(app.getByTestId("pantalla-bloqueada")).toHaveCount(0);
  });
});
