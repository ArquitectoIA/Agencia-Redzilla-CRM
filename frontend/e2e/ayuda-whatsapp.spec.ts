import type { Locator, Page } from "@playwright/test";
import { sesionDe, type Rol } from "./fixtures";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/** C6 · WhatsApp de asistencia: «Ayuda», resaltada, en la barra de arriba (tableta y computador) o en la de abajo (celular). */
/** Número falso con el que se levanta la web de pruebas (`playwright.config.ts`): sin un número exigido, un enlace sin destinatario pasaría. */
const NUMERO = (process.env.NEXT_PUBLIC_SOPORTE_WHATSAPP || "573000000000").replace(/\D/g, "");
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;
const enCelular = (page: Page) => ancho(page) < 768;
const barraDeAbajo = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
const boton = (page: Page) => page.getByRole("button", { name: "Ayuda", exact: true });
const panel = (page: Page) => page.getByRole("dialog", { name: "Ayuda" });
const escribir = (page: Page) => panel(page).getByRole("link", { name: "Escribir por WhatsApp" });

/** Cambia datos del plan de la cuenta en la sesión que recibe la web, sin tocar la base. */
async function conCuenta(page: Page, parche: Record<string, unknown>, rol: Rol = "gerente") {
  const sesion = JSON.parse(sesionDe(rol));
  sesion.user.isPlatformAdmin = false;
  sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, ...parche }));
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
  return sesion.user.accounts[0].name as string;
}

const nombreDeCuenta = (rol: Rol = "gerente") => JSON.parse(sesionDe(rol)).user.accounts[0].name as string;

/** El enlace abre el WhatsApp del equipo con el nombre de la cuenta ya escrito, en otra pestaña. */
async function esElEnlaceDeAyuda(enlace: Locator, cuenta: string) {
  const href = (await enlace.getAttribute("href"))!;
  expect(href.startsWith(`https://wa.me/${NUMERO}?text=`)).toBe(true);
  expect(decodeURIComponent(href.split("?text=")[1]!)).toBe(`Hola, necesito ayuda con Redzilla CRM. Mi cuenta es «${cuenta}».`);
  await expect(enlace).toHaveAttribute("target", "_blank");
  await expect(enlace).toHaveAttribute("rel", /noopener/);
}

/** Hay un solo botón, está en la barra que toca, se ve entero y es lo que recibe el toque. Nada flota sobre el contenido. */
async function estaEnSuBarra(page: Page) {
  await expect(boton(page)).toHaveCount(1);
  await expect(boton(page)).toBeVisible();
  const b = (await boton(page).boundingBox())!;
  const alto = page.viewportSize()!.height;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(ancho(page));
  if (enCelular(page)) {
    await expect(barraDeAbajo(page).getByRole("button", { name: "Ayuda", exact: true })).toBeVisible();
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.y + b.height).toBeLessThanOrEqual(alto);
    expect(b.y).toBeGreaterThan(alto - 90);
  } else {
    expect(b.height).toBeGreaterThanOrEqual(ancho(page) < 1024 ? 44 : 36);
    expect(b.y + b.height).toBeLessThanOrEqual(50);
  }
  await boton(page).click({ trial: true });
}

test.describe("Ayuda por WhatsApp", () => {
  for (const ruta of ["/bandeja", "/contactos", "/inicio", "/suscripcion", "/ajustes"]) {
    test(`el botón está en ${ruta} y lleva el nombre de la cuenta`, async ({ app }) => {
      await abrir(app, ruta);
      await estaEnSuBarra(app);
      expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
      await boton(app).click();
      await esElEnlaceDeAyuda(escribir(app), nombreDeCuenta());
    });
  }

  test.describe("en tableta", () => {
    test.use({ rol: "propietario" });

    // Con «Ayuda» la barra de arriba dejó de caber: «Configuración» quedaba fuera y no está en el menú lateral.
    for (const [w, h] of [[768, 1024], [1024, 768]] as const) {
      test(`a ${w} px todo lo de la barra de arriba cabe en la pantalla`, async ({ app }, info) => {
        test.skip(info.project.name !== "escritorio-1366", "El ancho se fija aquí: basta en un proyecto");
        await app.setViewportSize({ width: w, height: h });
        for (const ruta of ["/bandeja", "/seguimientos"]) {
          await abrir(app, ruta);
          const barra = app.locator("header").filter({ has: boton(app) });
          const ultimo = barra.getByRole("link", { name: "Configuración" });
          await expect(ultimo).toBeVisible();
          await expect.poll(async () => Math.round((await ultimo.boundingBox())!.x + (await ultimo.boundingBox())!.width)).toBeLessThanOrEqual(w);
          await expect(barra.getByRole("switch", { name: "Modo Compacto" })).toBeInViewport({ ratio: 1 });
        }
      });
    }
  });

  test("con la cuenta bloqueada solo queda la pantalla de bloqueo y el botón sigue ahí", async ({ app }) => {
    const cuenta = await conCuenta(app, { plan: "DEMO", planVenceEl: "2020-01-01T00:00:00.000Z" });
    await abrir(app, "/bandeja");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    await estaEnSuBarra(app);
    await boton(app).click();
    await esElEnlaceDeAyuda(escribir(app), cuenta);
    await expect(panel(app)).toContainText("Al pagar tendrás un grupo de soporte dedicado");
  });

  test("en la prueba anuncia el grupo de soporte y no enseña ningún enlace de grupo", async ({ app }) => {
    await conCuenta(app, { plan: "DEMO", planVenceEl: null, grupoSoporteUrl: "https://chat.whatsapp.com/abc123" });
    await abrir(app, "/bandeja");
    await boton(app).click();
    await expect(panel(app)).toContainText("Al pagar tendrás un grupo de soporte dedicado");
    await expect(panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" })).toHaveCount(0);
  });

  test("con la cuenta pagada y sin enlace todavía, dice que el grupo estará listo pronto", async ({ app }) => {
    await conCuenta(app, { plan: "Pro", planVenceEl: null });
    await abrir(app, "/bandeja");
    await boton(app).click();
    await expect(panel(app)).toContainText("Tu grupo estará listo pronto");
    await expect(panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" })).toHaveCount(0);
  });

  test("con la cuenta pagada y el enlace creado, abre el grupo", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: null, grupoSoporteUrl: "https://chat.whatsapp.com/abc123" });
    await abrir(app, "/bandeja");
    await boton(app).click();
    await expect(panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" })).toHaveAttribute("href", "https://chat.whatsapp.com/abc123");
    await expect(panel(app)).not.toContainText("Al pagar tendrás");
  });

  test("un enlace de grupo que no es de WhatsApp no se muestra", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: null, grupoSoporteUrl: "https://chat.whatsapp.com.malo.example/abc" });
    await abrir(app, "/bandeja");
    await boton(app).click();
    await expect(panel(app)).toContainText("Tu grupo estará listo pronto");
    await expect(panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" })).toHaveCount(0);
  });

  test("en el celular, Ayuda ocupa el lugar de Difusiones y Difusiones pasa a Perfil", async ({ app }) => {
    test.skip(!enCelular(app), "La barra de abajo es del celular");
    await conCuenta(app, {}, "gerente");
    await abrir(app, "/bandeja");
    await expect(barraDeAbajo(app).getByRole("link", { name: /Difusiones|Embudo/ })).toHaveCount(0);
    await barraDeAbajo(app).getByRole("button", { name: "Perfil y más secciones" }).click();
    await expect(app.getByRole("menuitem", { name: "Embudo" })).toBeVisible();
  });
});

test.describe("Ayuda al conectar un canal (propietario)", () => {
  test.use({ rol: "propietario" });

  test("la ventana «Conectar un canal» trae su propio enlace de ayuda", async ({ app }) => {
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
    await app.getByRole("main").getByRole("button", { name: /Conectar (un )?canal/ }).first().click();
    const ventana = app.getByRole("dialog", { name: "Conectar un canal" });
    await esElEnlaceDeAyuda(ventana.getByRole("link", { name: "¿Necesitas ayuda para conectar?" }), nombreDeCuenta("propietario"));
  });
});

test.describe("Ayuda en la pantalla de ingreso", () => {
  test("usa el mismo número del equipo", async ({ page }) => {
    await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 401, json: { message: "sin sesión" } }));
    await page.goto("/login");
    const enlace = page.getByRole("link", { name: /Necesitas ayuda/ });
    await expect(enlace).toBeVisible();
    expect((await enlace.getAttribute("href"))!.startsWith(`https://wa.me/${NUMERO}?text=`)).toBe(true);
  });
});

/** Estándar de celular: 375 px, enlaces de 44 px y el cuadrito sube desde abajo con un botón claro para cerrarlo. */
test.describe("Ayuda en el celular a 375 px", () => {
  test.use({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
  test.beforeEach(() => test.skip(test.info().project.name !== "movil-390", "Basta con correrlo una vez"));

  test("el cuadrito sube desde abajo, a todo el ancho, y se cierra con «Cerrar»", async ({ app }) => {
    await conCuenta(app, { plan: "PRO", planVenceEl: null, grupoSoporteUrl: "https://chat.whatsapp.com/abc123" });
    await abrir(app, "/bandeja");
    await estaEnSuBarra(app);
    await boton(app).click();
    await expect.poll(async () => Math.round((await panel(app).boundingBox())!.y + (await panel(app).boundingBox())!.height)).toBe(740);
    await expect.poll(async () => Math.round((await panel(app).boundingBox())!.width)).toBe(375);
    for (const tocable of [escribir(app), panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" }), panel(app).getByRole("button", { name: "Cerrar" })]) {
      expect(Math.round((await tocable.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    }
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    await panel(app).getByRole("button", { name: "Cerrar" }).click();
    await expect(panel(app)).toHaveCount(0);
  });
});
