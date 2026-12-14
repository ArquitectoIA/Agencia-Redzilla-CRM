import type { Locator, Page } from "@playwright/test";
import { sesionDe, type Rol } from "./fixtures";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/** C6 · WhatsApp de asistencia: botón de ayuda fijo en toda la app (M13). */
/** Número falso con el que se levanta la web de pruebas (`playwright.config.ts`): sin un número exigido, un enlace sin destinatario pasaría. */
const NUMERO = (process.env.NEXT_PUBLIC_SOPORTE_WHATSAPP || "573000000000").replace(/\D/g, "");
const boton = (page: Page) => page.getByRole("button", { name: "Ayuda", exact: true });
const panel = (page: Page) => page.getByRole("dialog", { name: "Ayuda" });
const escribir = (page: Page) => panel(page).getByRole("link", { name: "Escribir por WhatsApp" });
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;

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

async function seCruzan(a: Locator, b: Locator) {
  const x = (await a.boundingBox())!;
  const y = (await b.boundingBox())!;
  return x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height;
}

/** El botón se ve entero dentro de la pantalla y es lo que recibe el toque en su centro. */
async function seVeYSeToca(page: Page) {
  await expect(boton(page)).toBeVisible();
  const b = (await boton(page).boundingBox())!;
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(ancho(page));
  expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await boton(page).click({ trial: true });
}

test.describe("Ayuda por WhatsApp", () => {
  for (const ruta of ["/bandeja", "/contactos", "/inicio", "/suscripcion", "/ajustes"]) {
    test(`el botón está en ${ruta} y lleva el nombre de la cuenta`, async ({ app }) => {
      await abrir(app, ruta);
      await seVeYSeToca(app);
      expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
      await boton(app).click();
      await esElEnlaceDeAyuda(escribir(app), nombreDeCuenta());
    });
  }

  test("con la cuenta bloqueada solo queda Suscripción y el botón sigue ahí", async ({ app }) => {
    const cuenta = await conCuenta(app, { plan: "DEMO", planVenceEl: "2020-01-01T00:00:00.000Z" });
    await abrir(app, "/bandeja");
    await expect(app).toHaveURL(/\/suscripcion/);
    await seVeYSeToca(app);
    // Se mide antes de abrir: con el cuadrito abierto, el resto de la pantalla queda fuera del alcance.
    expect(await seCruzan(boton(app), app.getByRole("link", { name: "Pagar" }))).toBe(false);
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

  test("después del pago, mientras no haya enlace, dice que el grupo estará listo pronto", async ({ app }) => {
    await conCuenta(app, { plan: "PRO", planVenceEl: null });
    await abrir(app, "/bandeja");
    await boton(app).click();
    await expect(panel(app)).toContainText("Tu grupo estará listo pronto");
    await expect(panel(app)).not.toContainText("Al pagar");
    await expect(escribir(app)).toBeVisible();
  });

  test("después del pago muestra el enlace al grupo cuando la cuenta lo tiene", async ({ app }) => {
    await conCuenta(app, { plan: "PRO", planVenceEl: null, grupoSoporteUrl: "https://chat.whatsapp.com/abc123" });
    await abrir(app, "/bandeja");
    await boton(app).click();
    await expect(panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" })).toHaveAttribute("href", "https://chat.whatsapp.com/abc123");
  });

  test("en una conversación no tapa la barra de escribir, el botón de enviar ni la barra de abajo", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    if (ancho(app) < 768) expect(await seCruzan(boton(app), app.getByRole("navigation", { name: "Navegación principal" }))).toBe(false);
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    const caja = app.getByPlaceholder(/Escribe un mensaje|Nota visible/);
    await expect(caja).toBeVisible();
    const barra = app.getByTestId("barra-de-escribir");
    await seVeYSeToca(app);
    expect(await seCruzan(boton(app), barra)).toBe(false);
    // Con un texto largo la caja crece y el botón sube con ella.
    const antes = (await barra.boundingBox())!.height;
    // Queda libre la franja de «Ir al último», que flota justo encima de la barra.
    const holgura = async () => (await barra.boundingBox())!.y - ((await boton(app).boundingBox())!.y + (await boton(app).boundingBox())!.height);
    await expect.poll(holgura).toBeGreaterThanOrEqual(44);
    await caja.fill("uno\ndos\ntres\ncuatro\ncinco");
    await expect.poll(async () => (await barra.boundingBox())!.height).toBeGreaterThan(antes);
    await expect.poll(holgura).toBeGreaterThanOrEqual(44);
    await caja.fill("");
  });

  test("la lista de respuestas rápidas queda libre: el botón no la tapa", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    const caja = app.getByPlaceholder(/Escribe un mensaje|Nota visible/);
    await caja.fill("/");
    await expect(app.getByTestId("lista-de-rapidas")).toBeVisible();
    await expect(boton(app)).toBeHidden();
    await caja.fill("");
    await expect(boton(app)).toBeVisible();
  });

  test("al elegir varios chats el botón se aparta de la barra de acciones", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.getByRole("button", { name: "Elegir varios chats" }).click();
    await app.getByRole("checkbox", { name: /Elegir Carlos Andrés Pérez/ }).click();
    await expect(app.getByRole("toolbar", { name: "Acciones sobre los chats elegidos" })).toBeVisible();
    await expect(boton(app)).toBeHidden();
  });

  // Celular y tableta vertical: en los dos la lista ocupa todo el ancho y el botón flota sobre su esquina.
  for (const [w, h] of [[390, 420], [820, 420]] as const) {
    test(`a ${w} px, con la lista de chats al final el botón no tapa el último`, async ({ app }) => {
      await app.setViewportSize({ width: w, height: h });
      await abrir(app, "/bandeja?vista=todas");
      const ultimo = app.locator('a[href^="/bandeja/"]:visible').filter({ hasText: /\S/ }).last();
      await expect(ultimo).toBeVisible();
      await ultimo.evaluate((el) => {
        for (let p = el.parentElement; p; p = p.parentElement) p.scrollTop = p.scrollHeight;
      });
      await expect.poll(() => seCruzan(boton(app), ultimo)).toBe(false);
    });
  }

  test.describe("en Nueva difusión", () => {
    test.use({ rol: "propietario" });

    test("el botón no tapa «Siguiente» con la página al final", async ({ app }) => {
      await app.setViewportSize({ width: 390, height: 600 });
      await abrir(app, "/difusiones/nueva");
      const siguiente = app.getByRole("button", { name: "Siguiente", exact: true });
      await siguiente.evaluate((el) => {
        for (let p = el.parentElement; p; p = p.parentElement) p.scrollTop = p.scrollHeight;
      });
      await expect.poll(() => seCruzan(boton(app), siguiente)).toBe(false);
    });
  });

  test("al salir de la conversación el botón vuelve a su sitio", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const sitio = (await boton(app).boundingBox())!.y;
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await expect(app.getByPlaceholder(/Escribe un mensaje|Nota visible/)).toBeVisible();
    await expect.poll(async () => (await boton(app).boundingBox())!.y).toBeLessThan(sitio);
    await app.goBack();
    await expect.poll(async () => (await boton(app).boundingBox())!.y).toBe(sitio);
  });

  test("en Contactos no tapa «Página siguiente»", async ({ app }) => {
    // Dos páginas simuladas: con los pocos contactos de la semilla no hay paginación.
    const contacto = (n: number) => ({ id: `c${n}`, name: `Contacto ${n}`, ownerId: null, assigneeIds: [], status: "NEW", followUp: false, lineId: null, source: null, city: null, score: null, createdAt: "2026-12-01T15:00:00.000Z", updatedAt: "2026-12-01T15:00:00.000Z", identifiers: [], tags: [] });
    await app.route(/\/api\/contacts\?/, (route) => route.fulfill({ json: { items: Array.from({ length: 50 }, (_, i) => contacto(i + 1)), nextCursor: "p50", total: 120 } }));
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr")).toHaveCount(50);
    const siguiente = app.getByRole("button", { name: "Página siguiente" });
    // Hasta el final de la lista: es donde la persona ya no puede correr más la pantalla.
    await siguiente.evaluate((el) => {
      for (let p = el.parentElement; p; p = p.parentElement) p.scrollTop = p.scrollHeight;
    });
    expect(await seCruzan(boton(app), siguiente)).toBe(false);
  });

  test("un enlace de grupo que no es de WhatsApp no se muestra", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: null, grupoSoporteUrl: "https://chat.whatsapp.com.malo.example/abc" });
    await abrir(app, "/bandeja");
    await boton(app).click();
    await expect(panel(app)).toContainText("Tu grupo estará listo pronto");
    await expect(panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" })).toHaveCount(0);
  });

  test("los avisos emergentes salen sin chocar con el botón", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    // Copiar el teléfono del cliente avisa en todos los anchos.
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await app.getByRole("button", { name: /copiar teléfono/i }).first().click();
    const aviso = app.locator("[data-sonner-toast]").first();
    await expect(aviso).toBeVisible();
    // Entero por encima del botón: con el aviso en su sitio de fábrica (abajo del todo) tampoco se cruzaban, y no probaba nada.
    await expect.poll(async () => {
      const a = (await aviso.boundingBox())!;
      return a.y + a.height - (await boton(app).boundingBox())!.y;
    }).toBeLessThanOrEqual(0);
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
    await seVeYSeToca(app);
    await boton(app).click();
    await expect.poll(async () => Math.round((await panel(app).boundingBox())!.y + (await panel(app).boundingBox())!.height)).toBe(740);
    expect(Math.round((await panel(app).boundingBox())!.width)).toBe(375);
    for (const tocable of [escribir(app), panel(app).getByRole("link", { name: "Abrir mi grupo de soporte" }), panel(app).getByRole("button", { name: "Cerrar" })]) {
      expect(Math.round((await tocable.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    }
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    await panel(app).getByRole("button", { name: "Cerrar" }).click();
    await expect(panel(app)).toHaveCount(0);
  });

  test("en la conversación no tapa la barra de escribir", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    const barra = app.getByTestId("barra-de-escribir");
    await expect(barra).toBeVisible();
    await seVeYSeToca(app);
    expect(await seCruzan(boton(app), barra)).toBe(false);
  });
});
