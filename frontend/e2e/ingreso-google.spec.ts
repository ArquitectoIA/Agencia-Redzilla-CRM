/**
 * A8 · Ingresar con Google, de punta a punta en el navegador. Google se reemplaza por uno falso que levanta la propia
 * prueba (la API de las pruebas lo usa con `GOOGLE_OAUTH_BASE_URL=http://localhost:4403`): no sale nada a Internet.
 * El selector de cuentas de Google del teléfono es de Google y no se puede probar aquí; se prueba todo lo de Redzy a su alrededor.
 */
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

const PUERTO = Number(process.env.E2E_GOOGLE_PORT ?? 4403);
const BASE = `http://localhost:${PUERTO}`;
const CLIENTE = process.env.E2E_GOOGLE_CLIENT_ID ?? "cliente-de-prueba.apps.googleusercontent.com";
const CAPTURAS = process.env.E2E_CAPTURAS ? join(__dirname, "../../02-DOCS/raw/capturas/a8") : null;

interface Cuenta {
  sub: string;
  email: string;
  name: string;
  verificado?: boolean;
}

/** El «Google» de la prueba: la persona toca «Continuar» y Google ya la da por elegida (`elegida`), o la niega (`negar`). */
const google: { servidor?: Server; elegida: Cuenta | null; negar: boolean; codigos: Map<string, { nonce: string; cuenta: Cuenta }> } = { elegida: null, negar: false, codigos: new Map() };

test.beforeAll(async () => {
  google.servidor = createServer((req, res) => {
    const url = new URL(req.url ?? "/", BASE);
    if (url.pathname === "/auth") {
      const volver = new URL(url.searchParams.get("redirect_uri")!);
      volver.searchParams.set("state", url.searchParams.get("state")!);
      if (google.negar || !google.elegida) volver.searchParams.set("error", "access_denied");
      else {
        const code = `codigo-${Math.random().toString(36).slice(2)}`;
        google.codigos.set(code, { nonce: url.searchParams.get("nonce")!, cuenta: google.elegida });
        volver.searchParams.set("code", code);
      }
      res.writeHead(302, { location: volver.toString() }).end();
    } else if (url.pathname === "/token" && req.method === "POST") {
      let cuerpo = "";
      req.on("data", (d) => (cuerpo += d));
      req.on("end", () => {
        const dato = google.codigos.get(new URLSearchParams(cuerpo).get("code") ?? "");
        if (!dato) return void res.writeHead(400).end("{}");
        const parte = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
        const payload = { iss: BASE, aud: CLIENTE, exp: Math.floor(Date.now() / 1000) + 600, nonce: dato.nonce, sub: dato.cuenta.sub, email: dato.cuenta.email, email_verified: dato.cuenta.verificado ?? true, name: dato.cuenta.name };
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id_token: `${parte({ alg: "none" })}.${parte(payload)}.firma` }));
      });
    } else res.writeHead(404).end();
  });
  await new Promise<void>((ok) => google.servidor!.listen(PUERTO, ok));
});
test.afterAll(async () => {
  await new Promise((ok) => google.servidor?.close(ok));
});
test.beforeEach(() => {
  google.negar = false;
  google.elegida = null;
});

const marca = Date.now().toString(36);
/** Una persona nueva de Google, distinta en cada prueba y en cada ancho de pantalla. */
const nueva = (nombre: string, proyecto: string, extra: Partial<Cuenta> = {}): Cuenta => ({
  sub: `sub-${marca}-${proyecto}-${nombre}`,
  email: `a8-${marca}-${proyecto}-${nombre}@google-ingreso.test`,
  name: `Ana ${nombre}`,
  ...extra,
});

const botonGoogle = (page: Page) => page.getByRole("link", { name: "Continuar con Google" });
const sinDesplazamientoLateral = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
const altoTactil = (l: Locator) => l.evaluate((e) => Math.max((e as HTMLElement).offsetHeight, parseFloat(getComputedStyle(e, "::after").minHeight) || 0));
const captura = async (page: Page, nombre: string, proyecto: string) => {
  if (CAPTURAS) await page.screenshot({ path: join(CAPTURAS, `despues-${nombre}-${proyecto.replace(/\D/g, "")}.png`) });
};

test("el ingreso tiene «Continuar con Google», táctil y sin desplazarse de lado", async ({ page, isMobile }, info) => {
  await page.goto("/login");
  const boton = botonGoogle(page);
  await expect(boton).toBeVisible();
  await expect(boton).toHaveAttribute("href", "/api/auth/google/start?from=login");
  expect(await altoTactil(boton)).toBeGreaterThanOrEqual(44);
  if (isMobile) expect((await boton.boundingBox())!.width).toBeGreaterThan(200);
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(2000);
  await captura(page, "ingreso", info.project.name);
});

test("el registro también lo trae, debajo del formulario", async ({ page }, info) => {
  await page.goto("/registro");
  await expect(botonGoogle(page)).toBeVisible();
  await expect(botonGoogle(page)).toHaveAttribute("href", "/api/auth/google/start?from=registro");
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(1500);
  await captura(page, "registro", info.project.name);
});

test("crea la cuenta con Google en dos toques: pide solo el nombre del negocio, sin contraseña ni correo", async ({ page, isMobile }, info) => {
  const ana = nueva("dos-toques", info.project.name);
  google.elegida = ana;
  await page.goto("/login");
  await botonGoogle(page).click(); // toque 1: Google ya eligió la cuenta
  await expect(page).toHaveURL(/\/registro\/google#/);
  await expect(page.getByRole("heading", { name: "Un último paso" })).toBeVisible();
  await expect(page.getByText(ana.email)).toBeVisible();
  const negocio = page.getByLabel("Nombre del negocio");
  await expect(negocio).toHaveValue(ana.name); // ya viene escrito con el nombre de la persona
  await expect(page.locator('input[type="password"]')).toHaveCount(0);

  const crear = page.getByRole("button", { name: "Crear mi cuenta" });
  await expect(crear).toBeVisible();
  if (isMobile) {
    expect(await altoTactil(crear)).toBeGreaterThanOrEqual(44);
    // Con el teclado abierto la pantalla de celular se reduce a la mitad: el botón principal debe seguir a la vista.
    const caja = (await crear.boundingBox())!;
    expect(caja.y + caja.height).toBeLessThan(420);
    expect(await negocio.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  }
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(1500);
  await captura(page, "negocio", info.project.name);

  await negocio.fill(`Tienda de ${ana.name}`);
  await crear.click(); // toque 2
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  expect((await page.request.post("/api/auth/refresh")).ok()).toBe(true);
  const yo = await (await page.request.get("/api/auth/me", { headers: { authorization: `Bearer ${(await (await page.request.post("/api/auth/refresh")).json()).accessToken}` } })).json();
  expect(yo).toMatchObject({ email: ana.email, tienePassword: false, conGoogle: true });
  expect(yo.accounts[0]).toMatchObject({ name: `Tienda de ${ana.name}`, role: "OWNER", plan: "Demo" });
});

test("la segunda vez entra directo, sin preguntar nada, y desde el registro también", async ({ page }, info) => {
  const ana = nueva("vuelve", info.project.name);
  google.elegida = ana;
  await page.goto("/registro");
  await botonGoogle(page).click();
  await page.getByLabel("Nombre del negocio").fill("Mi tienda");
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });

  // Sale (se borra la sesión) y entra otra vez: un solo toque.
  await page.context().clearCookies();
  await page.goto("/login");
  await botonGoogle(page).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  await expect(page.getByLabel("Nombre del negocio")).toHaveCount(0);
});

test("quien ya tiene cuenta con ese correo entra a esa cuenta y no se crea otra", async ({ page }) => {
  // El gerente de la base de demostración: su correo ya existe. Siempre el mismo identificador de Google.
  google.elegida = { sub: "sub-e2e-gerente-fijo", email: "GERENTE@redzilla.co", name: "Gerente de pruebas" };
  await page.goto("/login");
  await botonGoogle(page).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  await expect(page.getByLabel("Nombre del negocio")).toHaveCount(0);
  const sesion = await (await page.request.post("/api/auth/refresh")).json();
  expect(sesion.user.email).toBe("gerente@redzilla.co");
  expect(sesion.user.accounts.length).toBeGreaterThan(0);
});

test("si no da permiso en Google, vuelve con un mensaje claro y puede intentar con su correo", async ({ page }, info) => {
  google.negar = true;
  await page.goto("/login");
  await botonGoogle(page).click();
  await expect(page).toHaveURL(/\/login/);
  const aviso = page.getByRole("alert").filter({ hasText: "No diste permiso en Google" });
  await expect(aviso).toBeVisible();
  await expect(page.getByRole("button", { name: "Ingresar" })).toBeVisible(); // puede intentar con su correo
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(1500);
  await captura(page, "ingreso-sin-permiso", info.project.name);

  await page.goto("/registro");
  await botonGoogle(page).click();
  await expect(page).toHaveURL(/\/registro/);
  await expect(page.getByRole("alert").filter({ hasText: "No diste permiso en Google" })).toBeVisible();
});

test("un correo que Google no verificó no entra", async ({ page }, info) => {
  google.elegida = nueva("sin-verificar", info.project.name, { verificado: false });
  await page.goto("/login");
  await botonGoogle(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "no tiene verificado ese correo" })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("un enlace de «último paso» inventado o vencido no crea nada", async ({ page, isMobile }) => {
  await page.goto("/registro/google#inventado-inventado-inventado");
  await expect(page.getByRole("alert").filter({ hasText: "no es válido" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear mi cuenta" })).toBeDisabled();
  await sinDesplazamientoLateral(page);
  if (isMobile) expect(await altoTactil(page.getByRole("link", { name: "Empezar otra vez" }))).toBeGreaterThanOrEqual(44);
  await page.goto("/registro/google");
  await expect(page.getByText("Este enlace está incompleto")).toBeVisible();
});

test("si Google la devuelve pero no tiene ninguna cuenta activa, se le avisa y se cierra su sesión", async ({ page }) => {
  let cerro = false;
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({
      json: { accessToken: "x", user: { id: "u", email: "sin@cuenta.test", name: "Sin cuenta", avatarUrl: null, isPlatformAdmin: false, bienvenidaVista: true, tienePassword: false, conGoogle: true, accounts: [], agencies: [] } },
    }),
  );
  await page.route("**/api/auth/logout", (r) => {
    cerro = true;
    return r.fulfill({ status: 204 });
  });
  await page.goto("/ingreso/google");
  await expect(page.getByText("todavía no tiene ninguna cuenta activa")).toBeVisible();
  await expect(page).toHaveURL(/\/ingreso\/google/);
  await expect.poll(() => cerro).toBe(true);
  await expect(page.getByRole("link", { name: "Volver al ingreso" })).toBeVisible();
});

test("si no se puede abrir la sesión, lo dice sin culpar a la cuenta", async ({ page }) => {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ status: 500, json: { message: "x" } }));
  await page.goto("/ingreso/google");
  await expect(page.getByText("No se pudo abrir la sesión")).toBeVisible();
});

test("quien entró con Google puede ponerse una contraseña desde su perfil", async ({ page, isMobile }, info) => {
  google.elegida = nueva("perfil", info.project.name);
  await page.goto("/login");
  await botonGoogle(page).click();
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  // En el primer ingreso Redzy saluda con la bienvenida (C1), también si se entró con Google.
  await page.getByRole("button", { name: "Explorar por mi cuenta" }).click();

  await page.goto("/perfil");
  await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();
  await expect(page.getByText("Entras con tu cuenta de Google.")).toBeVisible();
  await expect(page.getByText("Todavía no tienes contraseña")).toBeVisible();
  const crear = page.getByRole("button", { name: "Crear contraseña" });
  if (isMobile) expect(await altoTactil(crear)).toBeGreaterThanOrEqual(44);
  await sinDesplazamientoLateral(page);
  await captura(page, "perfil", info.project.name);
  await crear.click();
  await expect(page.getByText(/Te enviamos un enlace a/).first()).toBeVisible();
  await expect(crear).toBeDisabled();
  await sinDesplazamientoLateral(page);
});
