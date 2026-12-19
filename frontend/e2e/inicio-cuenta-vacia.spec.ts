import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, USUARIOS } from "./fixtures";

/**
 * U10 · Inicio de la cuenta vacía. Mientras la cuenta esté incompleta, los «Primeros pasos» van arriba del Resumen, el saludo se
 * achica en celular para que la lista quepa en la primera vista, la lista no aparece de golpe al cargar y quien tiene pasos por
 * hacer entra al Resumen y no a la Bandeja. Corre en todos los anchos; para el PR se revisan 375 px y 1366 px.
 * Qué cuenta ve la lista lo decide el servidor (backend/test/primeros-pasos.e2e-spec.ts); aquí se simula su respuesta.
 */
const IDS = ["whatsapp", "ia", "equipo", "mensaje", "redzy"] as const;
const movil = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

/** `hechos`: cuántos pasos de arriba hacia abajo ya están hechos (solo cuenta si la lista es visible). */
function respuesta(visible: boolean, hechos = 0) {
  const pasos = IDS.map((id, i) => ({ id, hecho: visible ? i < hechos : true }));
  return { visible, hechos: pasos.filter((p) => p.hecho).length, total: IDS.length, pasos };
}

/** Servidor de mentira de la lista. Exige sesión (token y cuenta activa): si se pregunta antes de guardarla, responde 401. */
async function simular(page: Page, visible: boolean, demoraMs = 0, hechos = 0) {
  const pedidas = { total: 0 };
  await page.route("**/api/ayuda/primeros-pasos", async (route) => {
    pedidas.total++;
    const cabeceras = route.request().headers();
    if (!cabeceras["authorization"] || !cabeceras["x-account-id"]) return route.fulfill({ status: 401, json: { message: "Sin sesión" } });
    if (demoraMs) await new Promise((r) => setTimeout(r, demoraMs));
    await route.fulfill({ json: respuesta(visible, hechos) }).catch(() => undefined);
  });
  return pedidas;
}

const lista = (page: Page) => page.getByRole("region", { name: "Primeros pasos" });
const saludo = (page: Page) => page.getByTestId("saludo");
const sinSalto = async (page: Page) => expect(await desplazamientoHorizontal(page)).toBe(0);

async function ingresar(page: Page, correo: string) {
  await page.addInitScript(() => {
    window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
    window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
  });
  await page.goto("/login");
  await page.getByPlaceholder("Correo de Acceso").first().fill(correo);
  await page.getByPlaceholder("Tu contraseña").fill(process.env.E2E_PASSWORD ?? "Redzy2026!");
  await page.getByRole("button", { name: /^(Ingresar|Entrar|Iniciar sesión)/ }).first().click();
}

test.describe("Inicio de la cuenta vacía", () => {
  test.describe("propietario de una cuenta incompleta", () => {
    test.use({ rol: "propietario" });

    test("los primeros pasos van arriba de todo, antes del saludo", async ({ app }) => {
      await simular(app, true);
      await abrir(app, "/inicio");
      await expect(lista(app)).toBeVisible();
      const l = (await lista(app).boundingBox())!;
      const s = (await saludo(app).boundingBox())!;
      expect(l.y).toBeLessThan(s.y);
      await expect(saludo(app)).toHaveAttribute("data-compacto", "true");
      await sinSalto(app);
    });

    test("en celular la lista ocupa la primera vista: saludo de una línea, primer paso a la vista y sin nada encima", async ({ app }, info) => {
      test.skip(!movil(app), "Solo celular");
      await simular(app, true);
      await abrir(app, "/inicio");
      const vp = app.viewportSize()!;
      await expect(lista(app)).toBeVisible();
      // El saludo achicado deja el nombre; ni el párrafo ni ninguno de los cuatro botones se ven.
      const s = saludo(app);
      await expect(s.locator("p")).toHaveCount(2);
      await expect(s.locator("p").first()).toBeVisible(); // «Buenas tardes,»
      await expect(s.locator("p").nth(1)).toBeHidden(); // el párrafo con la cifra del día
      for (const nombre of ["Ir a la bandeja", "Nuevo contacto", "Nueva oportunidad", "Programar seguimiento"]) await expect(s.getByRole("link", { name: nombre })).toBeHidden();
      const caja = (await s.boundingBox())!;
      expect(caja.height).toBeLessThan(vp.height * 0.2);
      // El título, la barra de avance y el primer paso con su botón se ven sin bajar.
      const avance = (await lista(app).getByRole("progressbar").boundingBox())!;
      expect(avance.y + avance.height).toBeLessThanOrEqual(vp.height);
      const boton = lista(app).getByTestId("paso-whatsapp").getByRole("link");
      const primero = (await boton.boundingBox())!;
      expect(primero.y + primero.height).toBeLessThanOrEqual(vp.height);
      expect(primero.height).toBeGreaterThanOrEqual(44);
      // Nada lo tapa (ni la barra inferior): lo que está encima del centro del botón es el propio botón.
      const tapado = await boton.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const arriba = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !(arriba && el.contains(arriba));
      });
      expect(tapado).toBe(false);
      await sinSalto(app);
      await app.screenshot({ path: `e2e/capturas/inicio-cuenta-vacia/${info.project.name}.png` });
    });

    test("en computador el saludo conserva su párrafo y sus botones", async ({ app }, info) => {
      test.skip(movil(app), "Solo computador");
      await simular(app, true);
      await abrir(app, "/inicio");
      await expect(lista(app)).toBeVisible();
      await expect(saludo(app).locator("p").nth(1)).toBeVisible();
      for (const nombre of ["Ir a la bandeja", "Nuevo contacto", "Nueva oportunidad", "Programar seguimiento"]) await expect(saludo(app).getByRole("link", { name: nombre })).toBeVisible();
      await sinSalto(app);
      await app.screenshot({ path: `e2e/capturas/inicio-cuenta-vacia/${info.project.name}.png` });
    });

    test("mientras carga se reserva el sitio y, al llegar la lista, nada de la pantalla se mueve", async ({ app }) => {
      await simular(app, true, 1200);
      await abrir(app, "/inicio");
      const reserva = app.getByTestId("primeros-pasos-cargando");
      await expect(reserva).toBeVisible();
      // Ya con la reserva el saludo está achicado (no se agranda ni se achica al llegar la lista).
      await expect(saludo(app)).toHaveAttribute("data-compacto", "true");
      await sinSalto(app);
      const antes = (await reserva.boundingBox())!;
      const saludoAntes = (await saludo(app).boundingBox())!;
      await expect(lista(app)).toBeVisible();
      await expect(reserva).toHaveCount(0);
      const despues = (await lista(app).boundingBox())!;
      const saludoDespues = (await saludo(app).boundingBox())!;
      expect(despues.y).toBe(antes.y);
      expect(despues.height).toBeCloseTo(antes.height, 0);
      expect(saludoDespues.y).toBeCloseTo(saludoAntes.y, 0);
      expect(saludoDespues.height).toBe(saludoAntes.height);
      await sinSalto(app);
    });

    test("con pasos ya hechos la lista mide lo mismo que la reserva y nada se mueve", async ({ app }) => {
      await simular(app, true, 1200, 2);
      await abrir(app, "/inicio");
      const reserva = app.getByTestId("primeros-pasos-cargando");
      await expect(reserva).toBeVisible();
      const antes = (await reserva.boundingBox())!;
      const saludoAntes = (await saludo(app).boundingBox())!;
      await expect(lista(app)).toBeVisible();
      await expect(lista(app).getByTestId("primeros-pasos-avance")).toHaveText("2 de 5");
      const despues = (await lista(app).boundingBox())!;
      const saludoDespues = (await saludo(app).boundingBox())!;
      expect(despues.height).toBeCloseTo(antes.height, 0);
      expect(saludoDespues.y).toBeCloseTo(saludoAntes.y, 0);
      await sinSalto(app);
    });

    test("la reserva no repite los identificadores de la lista real", async ({ app }) => {
      await simular(app, true, 2000);
      await abrir(app, "/inicio");
      await expect(app.getByTestId("primeros-pasos-cargando")).toBeVisible();
      await expect(app.getByTestId("primeros-pasos")).toHaveCount(0);
      await expect(app.getByTestId("primeros-pasos-avance")).toHaveCount(0);
      await expect(app.getByRole("region", { name: "Primeros pasos" })).toHaveCount(0);
      await expect(lista(app)).toBeVisible();
    });

    test("la raíz espera una respuesta que llega antes del límite (1 s): entra al Resumen", async ({ app }) => {
      await simular(app, true, 1_000);
      await app.goto("/");
      await expect(app).toHaveURL(/\/inicio$/, { timeout: 8_000 });
    });

    test("si la lista falla (500) en el Resumen, la reserva se quita enseguida y el saludo vuelve a completo", async ({ app }) => {
      await app.route("**/api/ayuda/primeros-pasos", (route) => route.fulfill({ status: 500, json: { message: "Error" } }));
      await abrir(app, "/inicio");
      // Con reintentos la reserva duraría unos 3 s; sin ellos se quita de inmediato.
      await expect(app.getByTestId("primeros-pasos-cargando")).toHaveCount(0, { timeout: 1_500 });
      await expect(saludo(app)).toHaveAttribute("data-compacto", "false", { timeout: 1_500 });
      await expect(lista(app)).toHaveCount(0);
    });

    test("la raíz entra al Resumen cuando faltan pasos", async ({ app }) => {
      await simular(app, true);
      await app.goto("/");
      await expect(app).toHaveURL(/\/inicio$/);
      await expect(lista(app)).toBeVisible();
    });

    test("la raíz entra a la Bandeja cuando la cuenta ya está completa", async ({ app }) => {
      await simular(app, false);
      await app.goto("/");
      await expect(app).toHaveURL(/\/bandeja/);
    });

    test("la raíz entra a la Bandeja si el servidor falla", async ({ app }) => {
      await app.route("**/api/ayuda/primeros-pasos", (route) => route.abort());
      await app.goto("/");
      await expect(app).toHaveURL(/\/bandeja/);
    });

    test("la raíz no se queda esperando a un servidor que no contesta: a los 1,5 s entra a la Bandeja", async ({ app }) => {
      await simular(app, true, 15_000);
      await app.goto("/");
      // Con la respuesta a 15 s, solo el tiempo límite de 1,5 s puede llevarla a la Bandeja antes de estos 6 s.
      await expect(app).toHaveURL(/\/bandeja/, { timeout: 6_000 });
    });
  });

  test.describe("cuenta completa", () => {
    test.use({ rol: "propietario" });

    test("sin lista: el saludo queda completo, también en celular, y no hay desplazamiento de lado", async ({ app }) => {
      await simular(app, false);
      await abrir(app, "/inicio");
      await expect(saludo(app)).toHaveAttribute("data-compacto", "false");
      await expect(lista(app)).toHaveCount(0);
      await expect(saludo(app).getByRole("link", { name: "Ir a la bandeja" })).toBeVisible();
      await expect(saludo(app).locator("p").nth(1)).toBeVisible();
      await sinSalto(app);
    });
  });

  test.describe("asesor", () => {
    test.use({ rol: "asesor" });

    test("su Resumen no pide la lista ni pinta reserva, y la raíz lo manda a la Bandeja", async ({ app }) => {
      const pedidas = await simular(app, false);
      await abrir(app, "/inicio");
      await expect(app.getByRole("heading", { level: 1 })).toBeVisible();
      await app.waitForTimeout(1_500);
      expect(pedidas.total).toBe(0);
      await expect(lista(app)).toHaveCount(0);
      await expect(app.getByTestId("primeros-pasos-cargando")).toHaveCount(0);
      await app.goto("/");
      await expect(app).toHaveURL(/\/bandeja/);
    });
  });

  test.describe("sin sesión", () => {
    test("una renovación de sesión que tarda 1 s es legítima: la raíz espera y entra al Resumen", async ({ page }) => {
      await simular(page, true);
      await page.route("**/api/auth/refresh", async (route) => {
        await new Promise((r) => setTimeout(r, 1_000));
        await route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("propietario") }).catch(() => undefined);
      });
      await page.goto("/");
      await expect(page).toHaveURL(/\/inicio$/, { timeout: 12_000 });
    });

    test("si la renovación de la sesión no contesta, la raíz no se queda cargando: a los 5 s sigue a la Bandeja", async ({ page }) => {
      await page.route("**/api/auth/refresh", () => new Promise(() => undefined)); // nunca contesta
      await page.goto("/");
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 9_000 });
    });

    test("la raíz lleva a ingresar y nunca al Resumen", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/login/);
      expect(page.url()).not.toContain("/inicio");
    });
  });

  test.describe("ingreso por correo", () => {
    // Cada inicio de sesión cuenta para el límite de la API: se prueba en dos anchos.
    test.beforeEach(({}, info) => {
      test.skip(!["escritorio-1366", "movil-375"].includes(info.project.name), "Solo 1366 px y 375 px");
    });

    test("quien tiene pasos por hacer entra al Resumen: la pregunta lleva la sesión, se hace una sola vez y no hay reserva ni salto", async ({ page }) => {
      const pedidas = await simular(page, true);
      // Anota si alguna vez se pintó la reserva de carga (aunque sea un instante).
      await page.addInitScript(() => {
        const mirar = () => {
          if (document.querySelector('[data-testid="primeros-pasos-cargando"]')) (window as unknown as { __reservaVista: boolean }).__reservaVista = true;
        };
        new MutationObserver(mirar).observe(document, { childList: true, subtree: true });
      });
      await ingresar(page, USUARIOS.propietario);
      await expect(page).toHaveURL(/\/inicio$/, { timeout: 15_000 });
      await expect(lista(page)).toBeVisible();
      await page.waitForTimeout(800);
      // El Resumen usa la respuesta que ya se pidió al ingresar: ni vuelve a preguntar ni reserva sitio.
      expect(pedidas.total).toBe(1);
      expect(await page.evaluate(() => (window as unknown as { __reservaVista?: boolean }).__reservaVista ?? false)).toBe(false);
    });

    test("el equipo de la plataforma sin cuentas sigue yendo a Empresas aunque la lista diga que faltan pasos", async ({ page }) => {
      // Sin exigir sesión ni cuenta: si la web preguntara igual, la lista diría «faltan pasos» y la mandaría al Resumen.
      await page.route("**/api/ayuda/primeros-pasos", (route) => route.fulfill({ json: respuesta(true) }));
      // El ingreso real del operador, pero sin ninguna cuenta de cliente.
      await page.route("**/api/auth/login", async (route) => {
        const real = await route.fetch();
        const cuerpo = await real.json();
        await route.fulfill({ response: real, json: { ...cuerpo, user: { ...cuerpo.user, accounts: [], agencies: [] } } });
      });
      await ingresar(page, USUARIOS.operador);
      await expect(page).toHaveURL(/\/admin\/empresas/, { timeout: 15_000 });
    });

    test("con la cuenta completa entra a la Bandeja", async ({ page }) => {
      await simular(page, false);
      await ingresar(page, USUARIOS.propietario);
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 15_000 });
    });

    test("si la pregunta falla (500), el ingreso no falla: entra a la Bandeja", async ({ page }) => {
      await page.route("**/api/ayuda/primeros-pasos", (route) => route.fulfill({ status: 500, json: { message: "Error" } }));
      await ingresar(page, USUARIOS.propietario);
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 15_000 });
      await expect(page.getByText("No pudimos conectar")).toHaveCount(0);
    });

    test("si el servidor tarda mucho en contestar, el ingreso no espera: entra a la Bandeja", async ({ page }) => {
      await simular(page, true, 20_000);
      await ingresar(page, USUARIOS.propietario);
      // Las animaciones del ingreso duran unos 2 s y el tiempo límite 1,5 s en paralelo; con la respuesta a 20 s solo el límite explica la Bandeja.
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 10_000 });
    });

    test("el asesor entra a la Bandeja", async ({ page }) => {
      await simular(page, false);
      await ingresar(page, USUARIOS.asesor);
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 15_000 });
    });
  });

  // Entradas que no pasan por el formulario de ingreso: se les da la sesión real del propietario y se simula la respuesta de la lista.
  test.describe("registro y Google con la lista simulada", () => {
    async function entrarPorVerificacion(page: Page) {
      await page.route("**/api/auth/register/verify", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("propietario") }));
      await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("propietario") }));
      await page.goto("/registro/verificar#token-de-prueba");
      await page.getByLabel("Contraseña").fill("ClaveSegura-2026");
      await page.getByRole("button", { name: "Verificar y entrar" }).click();
    }
    async function entrarPorGoogle(page: Page) {
      await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("propietario") }));
      await page.goto("/ingreso/google");
    }

    test("registro con la cuenta incompleta entra al Resumen", async ({ page }) => {
      await simular(page, true);
      await entrarPorVerificacion(page);
      await expect(page).toHaveURL(/\/inicio$/, { timeout: 15_000 });
    });

    test("registro con la cuenta completa entra a la Bandeja (quien ya tenía cuenta)", async ({ page }) => {
      await simular(page, false);
      await entrarPorVerificacion(page);
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 15_000 });
    });

    test("registro con el servidor lento entra a la Bandeja sin esperar", async ({ page }) => {
      await simular(page, true, 20_000);
      await entrarPorVerificacion(page);
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 10_000 });
    });

    test("Google con la cuenta incompleta entra al Resumen", async ({ page }) => {
      await simular(page, true);
      await entrarPorGoogle(page);
      await expect(page).toHaveURL(/\/inicio$/, { timeout: 15_000 });
    });

    test("Google con la cuenta completa entra a la Bandeja", async ({ page }) => {
      await simular(page, false);
      await entrarPorGoogle(page);
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 15_000 });
    });

    test("Google con el servidor lento entra a la Bandeja sin esperar", async ({ page }) => {
      await simular(page, true, 20_000);
      await entrarPorGoogle(page);
      await expect(page).toHaveURL(/\/bandeja/, { timeout: 10_000 });
    });
  });

  test.describe("usuario sin cuentas activas", () => {
    test("al terminar el registro de un usuario sin cuentas no entra al Resumen", async ({ page }) => {
      const usuario = { id: "u-sin-cuentas", name: "Sin Cuentas", email: "sin-cuentas@registro.test", isPlatformAdmin: false, accounts: [], agencies: [], bienvenidaVista: true, tienePassword: true, conGoogle: false };
      await page.route("**/api/auth/register/verify", (route) => route.fulfill({ json: { accessToken: "token-de-prueba", expiresIn: 900, user: usuario } }));
      await page.goto("/registro/verificar#token-de-prueba");
      await page.getByLabel("Contraseña").fill("ClaveSegura-2026");
      await page.getByRole("button", { name: "Verificar y entrar" }).click();
      await expect(page).toHaveURL(/\/(bandeja|login)/, { timeout: 15_000 });
      expect(page.url()).not.toContain("/inicio");
    });
  });
});
