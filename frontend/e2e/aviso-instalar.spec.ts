import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * U5 · El aviso de instalar la app es una franja (no una ventana) y no sale en el primer ingreso. Corre en todos los anchos;
 * el celular (375 px) y el computador (1366 px) son los que se revisan para el PR.
 * `fixtures.ts` marca los avisos como vistos: aquí se quitan esas marcas y se simula un celular.
 */
const ANDROID = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const celular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

/** La web recibe la sesión con la bienvenida ya vista (o por ver) y un navegador de celular que no tiene la app instalada. */
async function entrar(page: Page, { agente = ANDROID, bienvenidaVista = true, avisosVistos = false } = {}) {
  const sesion = JSON.parse(sesionDe("propietario"));
  sesion.user.bienvenidaVista = bienvenidaVista;
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
  await page.route("**/api/ayuda/bienvenida/vista", (route) => route.fulfill({ json: { vista: true } }));
  await page.addInitScript(
    ({ agente, avisosVistos }) => {
      Object.defineProperty(navigator, "userAgent", { get: () => agente });
      // Solo la primera carga parte sin marca: al recargar vale lo que la persona dejó guardado.
      if (!avisosVistos && !window.sessionStorage.getItem("e2e.primera")) {
        window.sessionStorage.setItem("e2e.primera", "1");
        window.localStorage.removeItem("redzy.pwa.install-guide-seen");
      }
    },
    { agente, avisosVistos },
  );
}

const franja = (page: Page) => page.getByTestId("aviso-instalar");
const dialogoDeInstalar = (page: Page) => page.getByRole("dialog", { name: "Instala Redzy en tu dispositivo", includeHidden: true });

test.describe("Aviso de instalar la app (franja)", () => {
  test.use({ rol: "propietario" });

  test("sale como franja, no como ventana, y no tapa nada", async ({ app }) => {
    await entrar(app);
    await abrir(app, "/bandeja");
    await expect(franja(app)).toBeVisible();
    await expect(franja(app).getByText("Instala Redzy")).toBeVisible();
    await expect(app.getByRole("dialog")).toHaveCount(0);
    await expect(dialogoDeInstalar(app)).toHaveCount(0);
    // La franja está en el flujo de la página: se puede seguir usando la app con ella puesta.
    const caja = (await franja(app).boundingBox())!;
    const vp = app.viewportSize()!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(vp.width);
    expect(caja.height).toBeLessThan(vp.height / 3);
    // La barra de abajo sigue a la vista y la franja no la toca: la franja pertenece al área de arriba (queda sobre la lista).
    if (celular(app)) {
      const barra = (await app.getByRole("navigation", { name: "Navegación principal" }).boundingBox())!;
      expect(barra.y + barra.height).toBeLessThanOrEqual(vp.height + 1);
      expect(caja.y).toBeLessThan(barra.y);
    }
    for (const boton of [franja(app).getByRole("button", { name: "Cerrar aviso" }), franja(app).getByRole("button", { name: "Cómo instalar" })]) {
      const c = (await boton.boundingBox())!;
      if (celular(app)) expect(c.height).toBeGreaterThanOrEqual(44);
    }
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("en el primer ingreso (la bienvenida por ver) no sale, ni al cerrarla", async ({ app }) => {
    await entrar(app, { bienvenidaVista: false });
    await abrir(app, "/bandeja");
    const bienvenida = app.getByRole("dialog", { name: /^¡Hola, / });
    await expect(bienvenida).toBeVisible();
    await expect(franja(app)).toHaveCount(0);
    await app.getByRole("button", { name: "Explorar por mi cuenta" }).click();
    await expect(bienvenida).toHaveCount(0);
    await app.waitForTimeout(500);
    await expect(franja(app)).toHaveCount(0);
    await expect(dialogoDeInstalar(app)).toHaveCount(0);
  });

  test("en el primer ingreso el dispositivo se registra aunque la franja no salga", async ({ app }) => {
    await entrar(app, { bienvenidaVista: false });
    await abrir(app, "/bandeja");
    await expect(franja(app)).toHaveCount(0);
    await expect.poll(() => app.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration())), { timeout: 8_000 }).toBe(true);
  });

  test("en celular, dentro de un chat la franja se esconde (ni con los pasos abiertos) y la caja de escribir queda entera; al volver, reaparece", async ({ app }) => {
    await entrar(app, { agente: IPHONE });
    await abrir(app, "/bandeja");
    const boton = franja(app).getByRole("button", { name: "Cómo instalar" });
    await boton.click();
    await expect(franja(app).getByRole("listitem")).toHaveCount(3);
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(app).toHaveURL(/\/bandeja\/[^/]+/);
    // Donde el chat ocupa toda la pantalla (menos de 1024 px) se esconde; en pantallas anchas hay sitio y sigue a la vista.
    if ((app.viewportSize()?.width ?? 0) < 1024) await expect(franja(app)).toBeHidden();
    else await expect(franja(app)).toBeVisible();
    const caja = app.getByPlaceholder(/Escribe un mensaje/);
    await expect(caja).toBeVisible();
    const vp = app.viewportSize()!;
    const c = (await caja.boundingBox())!;
    expect(c.y + c.height).toBeLessThanOrEqual(vp.height);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    if (celular(app)) {
      await app.getByRole("link", { name: "Volver", exact: true }).or(app.getByRole("button", { name: "Volver" })).first().click();
      await expect(app).toHaveURL(/\/bandeja(\?.*)?$/);
      await expect(franja(app)).toBeVisible();
    }
  });

  test("en iPhone «Cómo instalar» despliega los tres pasos y caben en la pantalla", async ({ app }) => {
    await entrar(app, { agente: IPHONE });
    await abrir(app, "/bandeja");
    const boton = franja(app).getByRole("button", { name: "Cómo instalar" });
    await expect(boton).toHaveAttribute("aria-expanded", "false");
    await expect(franja(app).getByRole("listitem")).toHaveCount(0);
    await boton.click();
    await expect(boton).toHaveAttribute("aria-expanded", "true");
    const pasos = franja(app).getByRole("listitem");
    await expect(pasos).toHaveCount(3);
    await expect(franja(app).getByText("Agregar a inicio")).toBeVisible();
    const vp = app.viewportSize()!;
    const caja = (await franja(app).boundingBox())!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(vp.width);
    expect(caja.height).toBeLessThanOrEqual(vp.height * 0.6); // sigue quedando app a la vista
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await boton.click();
    await expect(pasos).toHaveCount(0);
  });

  test("con el evento de instalación del navegador ofrece «Instalar Redzy» y lo lanza", async ({ app }) => {
    await entrar(app);
    await app.addInitScript(() => {
      window.addEventListener("load", () => {
        const e = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
        e.prompt = async () => void ((window as unknown as { __instalar: number }).__instalar = 1);
        e.userChoice = Promise.resolve({ outcome: "accepted" });
        setTimeout(() => window.dispatchEvent(e), 300);
      });
    });
    await abrir(app, "/bandeja");
    const instalar = franja(app).getByRole("button", { name: "Instalar Redzy" });
    await expect(instalar).toBeVisible();
    if (celular(app)) expect((await instalar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await instalar.click();
    await expect(franja(app)).toHaveCount(0);
    expect(await app.evaluate(() => (window as unknown as { __instalar?: number }).__instalar)).toBe(1);
  });

  test("«Cerrar aviso» la quita y no vuelve a salir al recargar", async ({ app }) => {
    await entrar(app);
    await abrir(app, "/bandeja");
    await franja(app).getByRole("button", { name: "Cerrar aviso" }).click();
    await expect(franja(app)).toHaveCount(0);
    expect(await app.evaluate(() => window.localStorage.getItem("redzy.pwa.install-guide-seen"))).toBe("1");
    await app.reload();
    await expect(app.locator("main").first()).toBeVisible();
    await app.waitForTimeout(500);
    await expect(franja(app)).toHaveCount(0);
  });

  test("en un computador no se ofrece instalar", async ({ app }) => {
    await entrar(app, { agente: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36" });
    await abrir(app, "/bandeja");
    await app.waitForTimeout(500);
    await expect(franja(app)).toHaveCount(0);
  });

  test("después de instalar, el aviso de notificaciones también es una franja", async ({ app }) => {
    await entrar(app, { avisosVistos: true });
    await app.addInitScript(() => window.localStorage.removeItem("redzy.pwa.push-prompt-seen"));
    await app.route("**/api/push/public-key", (route) => route.fulfill({ json: { enabled: true, publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" } }));
    await abrir(app, "/bandeja");
    const aviso = app.getByTestId("aviso-notificaciones");
    await expect(aviso).toBeVisible();
    await expect(app.getByRole("dialog")).toHaveCount(0);
    await expect(aviso.getByRole("button", { name: "Activar avisos" })).toBeVisible();
    if (celular(app)) expect((await aviso.getByRole("button", { name: "Cerrar aviso" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await aviso.getByRole("button", { name: "Cerrar aviso" }).click();
    await expect(aviso).toHaveCount(0);
  });
});
