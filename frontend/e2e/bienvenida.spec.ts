import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * C1 · Ventana de bienvenida y sección «Ayuda». Corre en todos los anchos del proyecto; el celular (375 px) y el
 * computador (1366 px) son los que se revisan para el PR. La marca «ya la vio» se simula en la sesión que recibe la web;
 * que el servidor la guarde solo para la persona que la pide lo prueba backend/test/bienvenida.e2e-spec.ts.
 */
const celular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;
const LLAMADA = process.env.NEXT_PUBLIC_LLAMADA_URL || "https://calendar.app.google/redzy-prueba";

/** La web recibe la sesión del rol con la bienvenida por ver (o ya vista). Cuenta los avisos al servidor de «ya la vio». */
async function conBienvenida(page: Page, rol: Rol, vista = false) {
  const sesion = JSON.parse(sesionDe(rol));
  sesion.user.bienvenidaVista = vista;
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
  const avisos = { vistas: 0 };
  await page.route("**/api/ayuda/bienvenida/vista", (route) => {
    avisos.vistas++;
    return route.fulfill({ json: { vista: true } });
  });
  return avisos;
}

const ventana = (page: Page) => page.getByRole("dialog", { name: /^¡Hola, / });
const explorar = (page: Page) => page.getByRole("button", { name: "Explorar por mi cuenta" });
const llamada = (page: Page) => page.getByRole("link", { name: "Agendar llamada gratis" });

test.describe("Ventana de bienvenida", () => {
  test.use({ rol: "propietario" });

  test("en el primer ingreso Redzy saluda por el nombre y ofrece la llamada o explorar (el tour queda oculto hasta C4)", async ({ app }) => {
    await conBienvenida(app, "propietario");
    await abrir(app, "/bandeja");
    const v = ventana(app);
    await expect(v).toBeVisible();
    await expect(v.getByRole("heading", { name: "¡Hola, Daniel!" }).or(v.getByText(/^¡Hola, \S+!$/))).toBeVisible();
    await expect(v.getByRole("img", { name: "Redzy te saluda" })).toBeVisible();
    await expect(llamada(app)).toHaveAttribute("href", LLAMADA);
    await expect(llamada(app)).toHaveAttribute("target", "_blank");
    await expect(explorar(app)).toBeVisible();
    await expect(app.getByRole("button", { name: "Hacer el tour" })).toHaveCount(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("los botones son grandes, van uno debajo del otro y nada se corta", async ({ app }) => {
    await conBienvenida(app, "propietario");
    await abrir(app, "/bandeja");
    await expect(ventana(app)).toBeVisible();
    // Espera a que termine la animación de apertura: antes de eso la ventana todavía mide menos.
    await expect.poll(async () => Math.abs((await llamada(app).boundingBox())!.x - (await explorar(app).boundingBox())!.x), { intervals: [100, 200, 400] }).toBeLessThan(1);
    const cajas = [await llamada(app).boundingBox(), await explorar(app).boundingBox()];
    for (const c of cajas) expect(c!.height).toBeGreaterThanOrEqual(44);
    // Uno debajo del otro: mismo borde izquierdo, el segundo empieza donde acaba el primero.
    expect(Math.abs(cajas[0]!.x - cajas[1]!.x)).toBeLessThan(1);
    expect(cajas[1]!.y).toBeGreaterThanOrEqual(cajas[0]!.y + cajas[0]!.height);
    const imagen = await ventana(app).getByRole("img", { name: "Redzy te saluda" }).boundingBox();
    expect(imagen!.y + imagen!.height).toBeLessThanOrEqual(cajas[0]!.y); // Redzy arriba de los botones
    const vp = app.viewportSize()!;
    for (const c of cajas) expect(c!.x + c!.width).toBeLessThanOrEqual(vp.width);
    if (celular(app)) {
      // Hoja a pantalla completa.
      const hoja = await ventana(app).boundingBox();
      expect(Math.round(hoja!.width)).toBe(vp.width);
      expect(Math.round(hoja!.height)).toBe(vp.height);
    }
  });

  for (const salida of ["Explorar por mi cuenta", "Cerrar", "Escape"]) {
    test(`salir con «${salida}» la da por vista, una sola vez, y no vuelve a salir`, async ({ app }) => {
      const avisos = await conBienvenida(app, "propietario");
      await abrir(app, "/contactos");
      await expect(ventana(app)).toBeVisible();
      if (salida === "Escape") await app.keyboard.press("Escape");
      else await app.getByRole("button", { name: salida, exact: true }).click();
      await expect(ventana(app)).toHaveCount(0);
      await expect.poll(() => avisos.vistas).toBe(1);
      // Cambiar de pantalla dentro de la app no la vuelve a abrir.
      await app.getByRole("link", { name: "Ayuda", exact: true }).click();
      await expect(app).toHaveURL(/\/ayuda$/);
      await expect(ventana(app)).toHaveCount(0);
      // Sigue siendo un solo aviso después de navegar: el sondeo de arriba pasa con el primero y no vería un segundo.
      await app.waitForTimeout(500);
      expect(avisos.vistas).toBe(1);
    });
  }

  test("si la sesión se renueva justo al cerrarla, el servidor no la vuelve a abrir", async ({ app }) => {
    await conBienvenida(app, "propietario");
    // El primer aviso al servidor recibe 401: la web renueva la sesión y recibe, como siempre en esta prueba, «aún no la vio».
    let primera = true;
    await app.route("**/api/ayuda/bienvenida/vista", (route) => {
      if (primera) {
        primera = false;
        return route.fulfill({ status: 401, json: { message: "Unauthorized" } });
      }
      return route.fulfill({ json: { vista: true } });
    });
    await abrir(app, "/contactos");
    await expect(ventana(app)).toBeVisible();
    await explorar(app).click();
    await expect.poll(() => primera).toBe(false);
    await app.waitForTimeout(1500);
    await expect(ventana(app)).toHaveCount(0);
  });

  test("«Agendar llamada gratis» abre el calendario y también da la bienvenida por vista", async ({ app }) => {
    const avisos = await conBienvenida(app, "propietario");
    await abrir(app, "/bandeja");
    await app.context().route(LLAMADA, (r) => r.fulfill({ contentType: "text/html", body: "<title>Calendario</title>" }));
    const [nueva] = await Promise.all([app.context().waitForEvent("page"), llamada(app).click()]);
    expect(nueva.url()).toBe(LLAMADA);
    await expect(ventana(app)).toHaveCount(0);
    await expect.poll(() => avisos.vistas).toBe(1);
  });

  test("quien ya la vio no la ve al entrar", async ({ app }) => {
    await conBienvenida(app, "propietario", true);
    await abrir(app, "/bandeja");
    await expect(ventana(app)).toHaveCount(0);
  });

  test("sale antes que el aviso de instalar la app, que espera a que se cierre", async ({ app }) => {
    await conBienvenida(app, "propietario");
    await app.addInitScript(() => {
      // Un celular que aún no instaló la app: el aviso de instalar sí corresponde.
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36" });
      window.localStorage.removeItem("redzy.pwa.install-guide-seen");
    });
    await abrir(app, "/bandeja");
    const instalar = app.getByRole("dialog", { name: "Instala Redzy en tu dispositivo" });
    await expect(ventana(app)).toBeVisible();
    // includeHidden: un diálogo tapado por otro sería «oculto» para el árbol de accesibilidad y la prueba pasaría en vacío.
    await expect(app.getByRole("dialog", { name: "Instala Redzy en tu dispositivo", includeHidden: true })).toHaveCount(0);
    await explorar(app).click();
    await expect(ventana(app)).toHaveCount(0);
    await expect(instalar).toBeVisible();
  });

  test("con la cuenta bloqueada no sale ni se da por vista, y «Ayuda» sigue abierta", async ({ app }) => {
    const avisos = await conBienvenida(app, "propietario");
    const sesion = JSON.parse(sesionDe("propietario"));
    sesion.user.bienvenidaVista = false;
    sesion.user.isPlatformAdmin = false;
    sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, plan: "Básico", planVenceEl: new Date(Date.now() - 5 * 86_400_000).toISOString() }));
    await app.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
    await abrir(app, "/contactos");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    await expect(ventana(app)).toHaveCount(0);
    // La ayuda no se cierra con la cuenta en pausa.
    await app.getByRole("link", { name: "Ayuda", exact: true }).first().click();
    await expect(app).toHaveURL(/\/ayuda$/);
    await expect(app.getByRole("link", { name: "Escribir por WhatsApp" })).toBeVisible();
    await expect(app.getByTestId("pantalla-bloqueada")).toHaveCount(0);
    await expect(ventana(app)).toHaveCount(0);
    expect(avisos.vistas).toBe(0);
  });

  test("en «Suscripción» no tapa el pago ni se da por vista", async ({ app }) => {
    const avisos = await conBienvenida(app, "propietario");
    await abrir(app, "/suscripcion");
    await expect(app.getByRole("heading", { name: /Suscripci/ }).first()).toBeVisible();
    await expect(ventana(app)).toHaveCount(0);
    expect(avisos.vistas).toBe(0);
  });

});

test.describe("Bienvenida del asesor invitado", () => {
  test.use({ rol: "asesor" });

  test("es más corta: sin llamada ni pasos de configuración, solo explorar", async ({ app }) => {
    await conBienvenida(app, "asesor");
    await abrir(app, "/bandeja");
    await expect(ventana(app)).toBeVisible();
    await expect(llamada(app)).toHaveCount(0);
    await expect(explorar(app)).toBeVisible();
    expect((await explorar(app).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe("Sección «Ayuda»", () => {
  test.use({ rol: "propietario" });

  test("el botón «Ayuda» de la barra lleva a la sección, en computador y en celular", async ({ app }) => {
    await conBienvenida(app, "propietario", true);
    await abrir(app, "/contactos");
    const enlace = app.getByRole("link", { name: "Ayuda", exact: true });
    await expect(enlace).toBeVisible();
    if (celular(app)) expect((await enlace.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await enlace.click();
    await expect(app).toHaveURL(/\/ayuda$/);
    await expect(app.getByRole("heading", { name: "Ayuda", level: 1 })).toBeVisible();
    await expect(app.getByRole("link", { name: "Escribir por WhatsApp" })).toBeVisible();
    await expect(app.getByText("Aprende", { exact: true })).toBeVisible();
    await expect(app.getByRole("link", { name: "Ayuda", exact: true })).toHaveAttribute("aria-current", "page");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("«Ver la bienvenida otra vez» la reabre, y al cerrarla no se anota nada nuevo", async ({ app }) => {
    const avisos = await conBienvenida(app, "propietario", true);
    await abrir(app, "/ayuda");
    const boton = app.getByRole("button", { name: "Ver la bienvenida otra vez" });
    if (celular(app)) expect((await boton.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await boton.click();
    await expect(ventana(app)).toBeVisible();
    await expect(llamada(app)).toBeVisible();
    await explorar(app).click();
    await expect(ventana(app)).toHaveCount(0);
    await expect(app).toHaveURL(/\/ayuda$/);
    expect(avisos.vistas).toBe(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});
