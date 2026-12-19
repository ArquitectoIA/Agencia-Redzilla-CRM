/**
 * A1 · Registro público: crear la cuenta desde el ingreso, verificar el correo y recuperar la contraseña.
 *
 * La API de las pruebas no envía correos: sin credenciales los escribe en `backend/data/mail` (o en `E2E_MAIL_DIR`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

const CARPETA = process.env.E2E_MAIL_DIR ?? join(__dirname, "../../backend/data/mail");

/** Texto de un `.eml` con sus partes ya decodificadas. */
function leer(ruta: string): string {
  const crudo = readFileSync(ruta, "utf8");
  const enBase64 = [...crudo.matchAll(/Content-Transfer-Encoding: base64\r?\n(?:[^\r\n]+\r?\n)*\r?\n([A-Za-z0-9+/=\r\n]+)/gi)].map((m) => Buffer.from(m[1]!, "base64").toString("utf8"));
  const enQp = Buffer.from(crudo.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");
  return [crudo, enQp, ...enBase64].join("\n");
}

/** El enlace a `ruta` del correo más reciente para esa dirección. */
async function enlaceDelCorreo(destino: string, ruta: string): Promise<string> {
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
          const texto = leer(archivo);
          const enlace = texto.includes(destino) ? new RegExp(`${ruta}#[A-Za-z0-9_-]{20,}`).exec(texto) : null;
          if (enlace) return (hallado = enlace[0]);
        }
        return "";
      },
      { timeout: 15_000, message: `No llegó el correo con ${ruta}` },
    )
    .not.toBe("");
  return hallado;
}

async function sinDesplazamientoLateral(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}
/** Alto de la zona que responde al toque, contando la ampliación invisible (`::after`). Sin contar la animación de entrada. */
const altoTactil = (l: Locator) => l.evaluate((e) => Math.max((e as HTMLElement).offsetHeight, parseFloat(getComputedStyle(e, "::after").minHeight) || 0));

test("desde el ingreso se llega a crear cuenta", async ({ page, isMobile }) => {
  await page.goto("/login");
  const enlace = page.getByRole("link", { name: "Crear cuenta" });
  await expect(enlace).toBeVisible();
  if (isMobile) {
    expect(await altoTactil(enlace)).toBeGreaterThanOrEqual(44);
    expect(await altoTactil(page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }))).toBeGreaterThanOrEqual(44);
  }
  await sinDesplazamientoLateral(page);
  await enlace.click();
  await expect(page).toHaveURL(/\/registro$/);
  await expect(page.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible();
});

test("el formulario va en una columna, con el teclado de cada campo, y avisa lo que falta", async ({ page, isMobile }) => {
  await page.goto("/registro");
  const nombre = page.getByLabel("Nombre del negocio");
  const correo = page.getByLabel("Correo");
  const clave = page.getByLabel("Contraseña");
  const boton = page.getByRole("button", { name: "Crear cuenta" });
  await expect(correo).toHaveAttribute("type", "email");
  await expect(correo).toHaveAttribute("inputmode", "email");
  await expect(clave).toHaveAttribute("autocomplete", "new-password");

  await boton.click();
  await expect(page.getByText("Escribe el nombre de tu negocio")).toBeVisible();
  await expect(page.getByText("Escribe un correo válido")).toBeVisible();
  await expect(page.getByText("Usa al menos 10 caracteres")).toBeVisible();

  // La tarjeta entra con animación: las medidas se toman cuando ya se quedó quieta.
  await page.locator(".login-tarjeta").evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const cajas = await Promise.all([nombre, correo, clave, boton].map((l) => l.boundingBox()));
  for (let i = 1; i < cajas.length; i++) {
    expect(cajas[i]!.y).toBeGreaterThan(cajas[i - 1]!.y);
    expect(Math.abs(cajas[i]!.x - cajas[0]!.x)).toBeLessThan(1);
  }
  if (isMobile) for (const caja of cajas) expect(caja!.height).toBeGreaterThanOrEqual(43.5);
  await sinDesplazamientoLateral(page);
});

test("en celular, «Crear cuenta» sigue a la vista con el teclado abierto", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Solo aplica al celular");
  const { width } = page.viewportSize()!;
  // El teclado deja cerca de 460 px de alto.
  await page.setViewportSize({ width, height: 460 });
  await page.goto("/registro");
  await page.getByLabel("Contraseña").focus();
  await expect(page.getByRole("button", { name: "Crear cuenta" })).toBeInViewport({ ratio: 1 });
});

test("crear la cuenta, verificar el correo y recuperar la contraseña", async ({ page }, info) => {
  // Con la API real y su límite de intentos: basta un computador y un celular.
  test.skip(!["escritorio-1366", "movil-375"].includes(info.project.name), "Recorrido completo en 1366 y 375 px");
  test.setTimeout(120_000);
  const correo = `a1-${info.project.name}-${Date.now()}@registro.test`;

  await page.goto("/registro");
  await page.getByLabel("Nombre del negocio").fill("Tienda de Prueba");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill("ClaveSegura-2026");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible();
  await page.getByRole("button", { name: "Reenviar correo" }).click();
  await expect(page.getByText("Te lo enviamos otra vez.")).toBeVisible();
  await sinDesplazamientoLateral(page);

  await page.goto(await enlaceDelCorreo(correo, "/registro/verificar"));
  await page.getByLabel("Contraseña").fill("ClaveSegura-2026");
  await page.getByRole("button", { name: "Verificar y entrar" }).click();
  // U10: una cuenta recién creada está vacía y entra al Resumen, donde están los primeros pasos.
  await expect(page).toHaveURL(/\/inicio/, { timeout: 30_000 });

  // Otro día, desde un navegador sin sesión: olvidó la contraseña.
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }).click();
  await page.getByLabel("Correo de tu cuenta").fill(correo);
  await page.getByRole("button", { name: "Enviar instrucciones" }).click();
  await expect(page.getByText("Si ese correo tiene cuenta, te enviamos un enlace.")).toBeVisible();

  await page.goto(await enlaceDelCorreo(correo, "/clave/nueva"));
  await page.getByLabel("Contraseña nueva").fill("ClaveNueva-2027");
  await page.getByRole("button", { name: "Guardar y entrar" }).click();
  await expect(page).toHaveURL(/\/bandeja/, { timeout: 30_000 });
});

test("un enlace que ya no sirve lo dice y ofrece pedir otro", async ({ page }, info) => {
  test.skip(!["escritorio-1366", "movil-375"].includes(info.project.name), "Recorrido en 1366 y 375 px");
  await page.goto("/registro/verificar#enlace-inventado-000000000000");
  await page.getByLabel("Contraseña").fill("ClaveSegura-2026");
  await page.getByRole("button", { name: "Verificar y entrar" }).click();
  await expect(page.getByText("no es válido o ya venció")).toBeVisible();
  await expect(page.getByRole("link", { name: "Pedir otro enlace" })).toBeVisible();
});
