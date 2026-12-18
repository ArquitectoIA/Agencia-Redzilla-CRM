/**
 * A9 · Ingresar con Facebook, de punta a punta en el navegador. Facebook se reemplaza por uno falso que levanta la propia
 * prueba (la API de las pruebas lo usa con `FACEBOOK_OAUTH_BASE_URL=http://localhost:4404`): no sale nada a Internet.
 * La pantalla de permiso de Facebook (y abrir su app en el teléfono) es de Facebook y no se prueba aquí; se prueba todo lo de
 * Redzy a su alrededor. Los correos con el código los deja la API en `backend/data/mail` (o en `E2E_MAIL_DIR`).
 */
import { createServer, type Server } from "node:http";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

const PUERTO = Number(process.env.E2E_FACEBOOK_PORT ?? 4404);
const BASE = `http://localhost:${PUERTO}`;
const CARPETA = process.env.E2E_MAIL_DIR ?? join(__dirname, "../../backend/data/mail");
const CAPTURAS = process.env.E2E_CAPTURAS ? join(__dirname, "../../02-DOCS/raw/capturas/a9") : null;

interface Cuenta {
  id: string;
  name: string;
  email?: string;
}

/** El «Facebook» de la prueba: la persona toca «Continuar» y Facebook ya la da por elegida (`elegida`), o la niega (`negar`). */
const facebook: { servidor?: Server; elegida: Cuenta | null; negar: boolean; codigos: Map<string, Cuenta> } = { elegida: null, negar: false, codigos: new Map() };

test.beforeAll(async () => {
  facebook.servidor = createServer((req, res) => {
    const url = new URL(req.url ?? "/", BASE);
    if (url.pathname === "/dialog/oauth") {
      const volver = new URL(url.searchParams.get("redirect_uri")!);
      volver.searchParams.set("state", url.searchParams.get("state")!);
      if (facebook.negar || !facebook.elegida) {
        volver.searchParams.set("error", "access_denied");
        volver.searchParams.set("error_reason", "user_denied");
      } else {
        const code = `codigo-${Math.random().toString(36).slice(2)}`;
        facebook.codigos.set(code, facebook.elegida);
        volver.searchParams.set("code", code);
      }
      res.writeHead(302, { location: volver.toString() }).end();
    } else if (url.pathname.endsWith("/oauth/access_token") && req.method === "POST") {
      let cuerpo = "";
      req.on("data", (d) => (cuerpo += d));
      req.on("end", () => {
        const code = new URLSearchParams(cuerpo).get("code") ?? "";
        if (!facebook.codigos.has(code)) return void res.writeHead(400).end("{}");
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ access_token: `token-${code}` }));
      });
    } else if (url.pathname.endsWith("/me")) {
      const cuenta = facebook.codigos.get((req.headers.authorization ?? "").replace("Bearer token-", ""));
      if (!cuenta) return void res.writeHead(401).end("{}");
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: cuenta.id, name: cuenta.name, ...(cuenta.email ? { email: cuenta.email } : {}) }));
    } else res.writeHead(404).end();
  });
  await new Promise<void>((ok) => facebook.servidor!.listen(PUERTO, ok));
});
test.afterAll(async () => {
  await new Promise((ok) => facebook.servidor?.close(ok));
});
test.beforeEach(() => {
  facebook.negar = false;
  facebook.elegida = null;
});

const marca = Date.now().toString(36);
let contador = 0;
/** Una persona nueva de Facebook, distinta en cada prueba y en cada ancho de pantalla (solo dígitos, como los de Facebook). */
const nueva = (nombre: string, proyecto: string, extra: Partial<Cuenta> = {}): Cuenta => ({
  id: `${Date.now()}${contador++}${proyecto.replace(/\D/g, "")}`,
  name: `Ana ${nombre}`,
  email: `a9-${marca}-${proyecto}-${nombre}@facebook-ingreso.test`,
  ...extra,
});

/** El código de 6 números del correo más reciente para esa dirección. */
async function codigoDelCorreo(destino: string): Promise<string> {
  let hallado = "";
  await expect
    .poll(
      () => {
        let archivos: string[] = [];
        try {
          archivos = readdirSync(CARPETA).map((n) => join(CARPETA, n));
        } catch {
          return "";
        }
        for (const archivo of archivos.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)) {
          const crudo = readFileSync(archivo, "utf8");
          const enBase64 = [...crudo.matchAll(/Content-Transfer-Encoding: base64\r?\n(?:[^\r\n]+\r?\n)*\r?\n([A-Za-z0-9+/=\r\n]+)/gi)].map((m) => Buffer.from(m[1]!, "base64").toString("utf8"));
          const texto = [crudo, ...enBase64].join("\n");
          const codigo = texto.toLowerCase().includes(destino.toLowerCase()) ? /con Facebook es (\d{6})/.exec(texto) : null;
          if (codigo) return (hallado = codigo[1]!);
        }
        return "";
      },
      { timeout: 15_000, message: `No llegó el correo con el código para ${destino}` },
    )
    .not.toBe("");
  return hallado;
}

const botonFacebook = (page: Page) => page.getByRole("link", { name: "Continuar con Facebook" });
const sinDesplazamientoLateral = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
const altoTactil = (l: Locator) => l.evaluate((e) => Math.max((e as HTMLElement).offsetHeight, parseFloat(getComputedStyle(e, "::after").minHeight) || 0));
const captura = async (page: Page, nombre: string, proyecto: string) => {
  if (CAPTURAS) await page.screenshot({ path: join(CAPTURAS, `despues-${nombre}-${proyecto.replace(/\D/g, "")}.png`) });
};
/** Con el teclado abierto la pantalla de celular se reduce a la mitad: el botón principal debe seguir a la vista. */
const siguePorEncimaDelTeclado = async (boton: Locator) => expect((await boton.boundingBox())!.y + (await boton.boundingBox())!.height).toBeLessThan(420);

test("el ingreso tiene «Continuar con Facebook», táctil y sin desplazarse de lado", async ({ page, isMobile }, info) => {
  await page.goto("/login");
  const boton = botonFacebook(page);
  await expect(boton).toBeVisible();
  await expect(boton).toHaveAttribute("href", "/api/auth/facebook/start?from=login");
  expect(await altoTactil(boton)).toBeGreaterThanOrEqual(44);
  if (isMobile) expect((await boton.boundingBox())!.width).toBeGreaterThan(200);
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(2000);
  await captura(page, "ingreso", info.project.name);
});

test("el registro también lo trae, debajo del formulario", async ({ page }, info) => {
  await page.goto("/registro");
  await expect(botonFacebook(page)).toBeVisible();
  await expect(botonFacebook(page)).toHaveAttribute("href", "/api/auth/facebook/start?from=registro");
  expect(await altoTactil(botonFacebook(page))).toBeGreaterThanOrEqual(44);
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(1500);
  await captura(page, "registro", info.project.name);
});

test("crea la cuenta con Facebook sin contraseña: confirma el correo con un código y entra", async ({ page, isMobile }, info) => {
  const ana = nueva("crea", info.project.name);
  facebook.elegida = ana;
  await page.goto("/login");
  await botonFacebook(page).click();
  await expect(page).toHaveURL(/\/registro\/facebook#/);
  await expect(page.getByRole("heading", { name: "Un último paso" })).toBeVisible();
  const correo = page.getByLabel("Correo");
  const negocio = page.getByLabel("Nombre del negocio");
  await expect(correo).toHaveValue(ana.email!); // Facebook lo dio: ya viene escrito
  await expect(negocio).toHaveValue(ana.name);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  const pedir = page.getByRole("button", { name: "Enviarme el código" });
  if (isMobile) {
    expect(await altoTactil(pedir)).toBeGreaterThanOrEqual(44);
    await siguePorEncimaDelTeclado(pedir);
    expect(await correo.getAttribute("inputmode")).toBe("email");
    expect(await negocio.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  }
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(1500);
  await captura(page, "datos", info.project.name);

  await negocio.fill(`Tienda de ${ana.name}`);
  await pedir.click();
  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible();
  const codigo = page.getByLabel("Código de 6 números");
  await expect(codigo).toHaveAttribute("inputmode", "numeric");
  await expect(codigo).toHaveAttribute("autocomplete", "one-time-code");
  const entrar = page.getByRole("button", { name: "Entrar" });
  if (isMobile) {
    expect(await altoTactil(entrar)).toBeGreaterThanOrEqual(44);
    expect(await codigo.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    await siguePorEncimaDelTeclado(entrar);
  }
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(1500);
  await captura(page, "codigo", info.project.name);

  await codigo.fill(await codigoDelCorreo(ana.email!));
  await entrar.click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  const sesion = await (await page.request.post("/api/auth/refresh")).json();
  expect(sesion.user).toMatchObject({ email: ana.email, tienePassword: false });
  expect(sesion.user.accounts[0]).toMatchObject({ name: `Tienda de ${ana.name}`, role: "OWNER", plan: "Demo" });
});

test("si Facebook no entrega correo, Redzy lo pide antes de crear la cuenta", async ({ page }, info) => {
  const ana = nueva("sin-correo", info.project.name, { email: undefined });
  const suyo = `a9-${marca}-${info.project.name}-escrito@facebook-ingreso.test`;
  facebook.elegida = ana;
  await page.goto("/registro");
  await botonFacebook(page).click();
  await expect(page).toHaveURL(/\/registro\/facebook#/);
  await expect(page.getByLabel("Correo")).toHaveValue("");
  await page.getByRole("button", { name: "Enviarme el código" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "correo válido" })).toBeVisible(); // sin correo no hay cuenta
  await page.getByLabel("Correo").fill(suyo);
  await page.getByRole("button", { name: "Enviarme el código" }).click();
  await page.getByLabel("Código de 6 números").fill(await codigoDelCorreo(suyo));
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  expect((await (await page.request.post("/api/auth/refresh")).json()).user.email).toBe(suyo);
});

test("un código equivocado no entra y deja intentar otra vez", async ({ page }, info) => {
  const ana = nueva("mal-codigo", info.project.name);
  facebook.elegida = ana;
  await page.goto("/login");
  await botonFacebook(page).click();
  await page.getByRole("button", { name: "Enviarme el código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "no es el correcto" })).toBeVisible();
  await expect(page).toHaveURL(/\/registro\/facebook/);
  await page.getByLabel("Código de 6 números").fill(await codigoDelCorreo(ana.email!));
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
});

test("la segunda vez entra directo, sin escribir nada, aunque Facebook ya no dé el correo", async ({ page }, info) => {
  const ana = nueva("vuelve", info.project.name);
  facebook.elegida = ana;
  await page.goto("/registro");
  await botonFacebook(page).click();
  await page.getByRole("button", { name: "Enviarme el código" }).click();
  await page.getByLabel("Código de 6 números").fill(await codigoDelCorreo(ana.email!));
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });

  await page.context().clearCookies(); // sale: se borra la sesión
  facebook.elegida = { id: ana.id, name: ana.name }; // y Facebook ya no entrega el correo
  await page.goto("/login");
  await botonFacebook(page).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  await expect(page.getByLabel("Código de 6 números")).toHaveCount(0);
});

test("quien ya tiene cuenta con ese correo entra a esa cuenta (con el código) y no se crea otra", async ({ page }) => {
  // El gerente de la base de pruebas. Siempre el mismo identificador: la segunda vez ya está unido y entra directo.
  facebook.elegida = { id: "7770001", name: "Gerente de pruebas", email: "GERENTE@redzilla.co" };
  await page.goto("/login");
  await botonFacebook(page).click();
  await page.waitForURL(/\/(registro\/facebook#|bandeja)/);
  if (/registro\/facebook/.test(page.url())) {
    await page.getByRole("button", { name: "Enviarme el código" }).click();
    await page.getByLabel("Código de 6 números").fill(await codigoDelCorreo("gerente@redzilla.co"));
    await page.getByRole("button", { name: "Entrar" }).click();
  }
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 20_000 });
  const sesion = await (await page.request.post("/api/auth/refresh")).json();
  expect(sesion.user.email).toBe("gerente@redzilla.co");
  expect(sesion.user.accounts.length).toBeGreaterThan(0);
});

test("si no da permiso en Facebook, vuelve con un mensaje claro y puede intentar con su correo", async ({ page }, info) => {
  facebook.negar = true;
  await page.goto("/login");
  await botonFacebook(page).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("alert").filter({ hasText: "No diste permiso en Facebook" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ingresar" })).toBeVisible();
  await sinDesplazamientoLateral(page);
  await page.waitForTimeout(1500);
  await captura(page, "ingreso-sin-permiso", info.project.name);

  await page.goto("/registro");
  await botonFacebook(page).click();
  await expect(page).toHaveURL(/\/registro/);
  await expect(page.getByRole("alert").filter({ hasText: "No diste permiso en Facebook" })).toBeVisible();
});

test("un enlace de «último paso» inventado o vencido no crea nada", async ({ page, isMobile }) => {
  await page.goto("/registro/facebook#inventado-inventado-inventado");
  await expect(page.getByRole("alert").filter({ hasText: "no es válido" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviarme el código" })).toBeDisabled();
  await sinDesplazamientoLateral(page);
  if (isMobile) expect(await altoTactil(page.getByRole("link", { name: "Empezar otra vez" }))).toBeGreaterThanOrEqual(44);
  await page.goto("/registro/facebook");
  await expect(page.getByText("Este enlace está incompleto")).toBeVisible();
});

test("si no se puede abrir la sesión al volver de Facebook, lo dice sin culpar a la cuenta", async ({ page }) => {
  await page.route("**/api/auth/refresh", (r) => r.fulfill({ status: 500, json: { message: "x" } }));
  await page.goto("/ingreso/facebook");
  await expect(page.getByText("No se pudo abrir la sesión")).toBeVisible();
  await expect(page.getByRole("link", { name: "Volver al ingreso" })).toBeVisible();
});
