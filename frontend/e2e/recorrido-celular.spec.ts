import { appendFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect as expectBase, test as testBase } from "@playwright/test";
import { auditar, type Hallazgo } from "./auditoria-celular";
import { abrir, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * F1 · Revisión completa en celular (módulo M16). Recorre, a 375 px, lo que el cliente ve del registro al pago:
 * registro, bienvenida, tour, conexión, bandeja, Redzy, pago, bloqueo y ayuda. En cada pantalla mide el documento y
 * `main` (la app recorta ahí), lo que se sale de la pantalla, los toques de menos de 44 px, lo que queda tapado y el
 * texto cortado, y deja una captura en e2e/capturas/f1/. Con 1366 px corre la misma lista con la medida de computador
 * (sin desplazamiento ni cortes); los toques de 44 px y la barra de abajo son del celular.
 * La API de cobro y de estado de cuenta se simula en el navegador; el resto es la API real de pruebas.
 */
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;
const enCelular = (page: Page) => ancho(page) < 768;
const SOLO = ["escritorio-1366", "movil-375"];

async function revisar(page: Page, nombre: string, info: { project: { name: string } }, ignorar: string[] = ["[data-solo-desarrollo]"]) {
  // Las tarjetas y ventanas entran con animación: se mide cuando ya se quedaron quietas.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: `e2e/capturas/f1/${info.project.name}-${nombre}.png` });
  const hallazgos: Hallazgo[] = [...(await auditar(page, { ignorar })), ...(await auditar(page, { ignorar, fase: "final" }))];
  // En computador solo importan los cortes: el alto de 44 px y lo tapado por la barra de abajo son del dedo y del celular.
  const validos = enCelular(page) ? hallazgos : hallazgos.filter((h) => h.tipo !== "toque-pequeno" && h.tipo !== "tapado");
  if (process.env.F1_LOG) appendFileSync(process.env.F1_LOG, validos.map((h) => `${info.project.name} | ${nombre} | ${h.tipo} | ${h.detalle}`).join("\n") + (validos.length ? "\n" : ""));
  expectBase(validos, `${nombre} en ${info.project.name}:\n${validos.map((h) => `  ${h.tipo}: ${h.detalle}`).join("\n")}`).toEqual([]);
}

async function conSesion(page: Page, rol: Rol, parche: { usuario?: Record<string, unknown>; cuenta?: Record<string, unknown> }) {
  const sesion = JSON.parse(sesionDe(rol));
  sesion.user.isPlatformAdmin = false;
  Object.assign(sesion.user, parche.usuario);
  sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, ...parche.cuenta }));
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
  await page.route("**/api/ayuda/**", (route) => (route.request().method() === "POST" ? route.fulfill({ json: { vista: true, visto: true } }) : route.fallback()));
}

const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
const dentroDe = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString();
const COBRO = { precioMensualCop: 80_000, meses: 1, pagos: [] };

testBase.describe("Pantallas públicas (registro e ingreso)", () => {
  testBase.beforeEach(({}, info) => testBase.skip(!SOLO.includes(info.project.name), "Se revisa en 375 y 1366 px"));

  for (const [nombre, ruta] of [
    ["ingreso", "/login"],
    ["registro", "/registro"],
    ["verificar-correo", "/registro/verificar#enlace-inventado-000000000000"],
    ["clave-nueva", "/clave/nueva#enlace-inventado-000000000000"],
    ["terminos", "/terminos"],
    ["privacidad", "/privacidad"],
  ] as const) {
    testBase(`${nombre}: sin cortes, montajes ni toques chicos`, async ({ page }, info) => {
      await page.goto(ruta);
      await expectBase(page.locator("main, body").first()).toBeVisible();
      await revisar(page, nombre, info);
    });
  }

  testBase("registro con errores y con el teclado abierto", async ({ page }, info) => {
    if (enCelular(page)) await page.setViewportSize({ width: ancho(page), height: 460 });
    await page.goto("/registro");
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expectBase(page.getByText("Escribe un correo válido")).toBeVisible();
    await revisar(page, "registro-errores-teclado", info);
    await expectBase(page.getByRole("button", { name: "Crear cuenta" })).toBeInViewport({ ratio: 1 });
  });
});

test.describe("Pantallas del cliente", () => {
  test.use({ rol: "propietario" });
  test.beforeEach(({}, info) => test.skip(!SOLO.includes(info.project.name), "Se revisa en 375 y 1366 px"));

  test("bienvenida", async ({ app }, info) => {
    await conSesion(app, "propietario", { usuario: { bienvenidaVista: false } });
    await abrir(app, "/bandeja");
    await expect(app.getByRole("dialog", { name: /^¡Hola, / })).toBeVisible();
    await revisar(app, "bienvenida", info);
  });

  test("tour de bienvenida, cada paso", async ({ app }, info) => {
    await conSesion(app, "propietario", { usuario: { bienvenidaVista: true, tourVisto: false } });
    await abrir(app, "/ayuda");
    await app.getByRole("button", { name: "Repetir tour" }).click();
    for (const [i, titulo] of ["Bandeja", "Contactos", "Embudo", "Redzy", "Ayuda"].entries()) {
      const tarjeta = app.getByRole("dialog", { name: titulo, exact: true });
      await expect(tarjeta).toBeVisible();
      await revisar(app, `tour-${i + 1}-${titulo.toLowerCase()}`, info);
      await tarjeta.getByRole("button", { name: /^(Siguiente|Terminar)$/ }).click();
    }
  });

  test("primeros pasos (Resumen de la cuenta nueva)", async ({ app }, info) => {
    await conSesion(app, "propietario", { usuario: { bienvenidaVista: true, tourVisto: true } });
    await abrir(app, "/inicio");
    await revisar(app, "resumen", info);
  });

  test("conexión de WhatsApp: Canales y la ventana de conectar", async ({ app }, info) => {
    // El asistente de Meta se contesta aquí; la hoja se abre con la configuración simulada y sin canales conectados.
    await app.route("**/api/channels/whatsapp/guiada", (r) => r.fulfill({ json: { disponible: true, appId: "98765432101", configId: "44556677", graphVersion: "v23.0" } }));
    await app.route("https://connect.facebook.net/**", (r) => r.fulfill({ contentType: "application/javascript", body: "window.FB = { init() {}, login() {} };" }));
    await app.route("**/api/channels", (r) => r.fulfill({ json: [] }));
    await abrir(app, "/ajustes?tab=canales");
    await revisar(app, "conexion-canales", info);
    await app.getByRole("button", { name: "Conectar WhatsApp" }).first().click();
    await expect(app.getByRole("dialog", { name: "Conectar WhatsApp" })).toBeVisible();
    await revisar(app, "conexion-ventana", info);
  });

  for (const [nombre, ruta] of [
    ["ajustes-cuenta", "/ajustes"],
  ] as const) {
    test(`${nombre}`, async ({ app }, info) => {
      await abrir(app, ruta);
      await revisar(app, nombre, info);
    });
  }

  test("bandeja: lista y chat abierto", async ({ app }, info) => {
    await abrir(app, "/bandeja");
    await revisar(app, "bandeja-lista", info);
    await app.locator('main a[href^="/bandeja/"]').first().click();
    await expect(app.getByRole("textbox").last()).toBeVisible();
    await revisar(app, "bandeja-chat", info);
  });

  test("Redzy: panel abierto", async ({ app }, info) => {
    await abrir(app, "/inicio");
    await (enCelular(app) ? app.getByTestId("redzy-en-barra") : app.getByRole("button", { name: "Redzy, tu asistente" })).click();
    await expect(app.getByRole("dialog", { name: "Redzy" })).toBeVisible();
    await revisar(app, "redzy", info);
  });

  test("pago (Suscripción) en prueba y con pagos", async ({ app }, info) => {
    await conSesion(app, "propietario", { cuenta: { plan: "Demo", planVenceEl: dentroDe(2) } });
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: COBRO }));
    await abrir(app, "/suscripcion");
    await expect(app.getByRole("button", { name: /^Pagar/ })).toBeVisible();
    await revisar(app, "pago", info);
  });

  test("cuenta bloqueada por falta de pago", async ({ app }, info) => {
    await conSesion(app, "propietario", { cuenta: { plan: "Básico", planVenceEl: hace(2) } });
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: COBRO }));
    await abrir(app, "/bandeja");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    await revisar(app, "bloqueo", info);
  });

  test("ayuda", async ({ app }, info) => {
    await abrir(app, "/ayuda");
    await revisar(app, "ayuda", info);
  });
});
