import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * A2 · Prueba de 5 días: la pastilla «Te quedan N días» está en el encabezado de todas las pantallas
 * (barra de arriba en computador, encabezado propio en celular) y un toque lleva a Suscripción.
 * Corre en los proyectos de celular (360, 375, 390) y de escritorio (1024, 1366, 1440).
 */
const DIA = 86_400_000;
const enCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const pastilla = (page: Page) => page.locator('[data-testid="contador-de-prueba"]:visible');

/** Pone el plan de la cuenta en la sesión que recibe la web, sin tocar la base. El administrador de la plataforma nunca se bloquea: se prueba con otro usuario. */
async function conPrueba(page: Page, parche: Record<string, unknown>, rol: Rol = "gerente") {
  const sesion = JSON.parse(sesionDe(rol));
  sesion.user.isPlatformAdmin = false;
  sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, ...parche }));
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
}

/** Faltan `dias` días (y un rato): el contador redondea hacia arriba, como en la pantalla. */
const quedan = (dias: number) => ({ plan: "Demo", planVenceEl: new Date(Date.now() + (dias - 0.5) * DIA).toISOString() });

test.describe("A2 · contador de la prueba", () => {
  test("una cuenta con 3 días de prueba muestra «Te quedan 3 días» y un toque lleva a pagar", async ({ app }) => {
    await conPrueba(app, quedan(3));
    await abrir(app, "/bandeja");
    await expect(pastilla(app)).toHaveText("Te quedan 3 días");
    await expect(pastilla(app)).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    await pastilla(app).click();
    await expect(app).toHaveURL(/\/suscripcion/, { timeout: 20_000 });
  });

  test("recién registrada muestra los 5 días", async ({ app }) => {
    await conPrueba(app, quedan(5));
    await abrir(app, "/bandeja");
    await expect(pastilla(app)).toHaveText("Te quedan 5 días");
  });

  test("el último día dice «Te queda 1 día» en singular", async ({ app }) => {
    await conPrueba(app, quedan(1));
    await abrir(app, "/bandeja");
    await expect(pastilla(app)).toHaveText("Te queda 1 día");
  });

  test("está en todas las pantallas del menú, no solo en la Bandeja", async ({ app }) => {
    await conPrueba(app, quedan(4));
    for (const ruta of ["/bandeja", "/contactos", "/pipeline", "/inicio", "/difusiones", "/suscripcion"]) {
      await abrir(app, ruta);
      await expect(pastilla(app), ruta).toHaveText("Te quedan 4 días");
    }
  });

  // A4 cambió esto a propósito: una prueba vencida no salta a otra dirección, la cuenta ve en su lugar la pantalla de bloqueo (en celular la pastilla ya
  // no sale) y desde ahí se puede pagar. El detalle de esa pantalla lo prueba cuenta-bloqueada.spec.ts.
  test("vencida muestra la pantalla de bloqueo y sigue llevando a pagar", async ({ app }) => {
    await conPrueba(app, { plan: "Demo", planVenceEl: new Date(Date.now() - DIA).toISOString() });
    // El precio se simula, como en cuenta-bloqueada.spec.ts: la prueba no depende de lo que el servidor tenga sembrado.
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: { precioMensualCop: 80_000, meses: 1, pagos: [] } }));
    await abrir(app, "/bandeja");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    await expect(app.getByRole("button", { name: /^Pagar/ })).toBeVisible();
    // La pastilla de la barra de arriba sigue en computador; el encabezado del celular se oculta con el bloqueo.
    if (enCelular(app)) await expect(pastilla(app)).toHaveCount(0);
    else await expect(pastilla(app)).toHaveText("Prueba vencida");
  });

  test("una cuenta que ya paga no ve la pastilla", async ({ app }) => {
    await conPrueba(app, { plan: "Básico", planVenceEl: new Date(Date.now() + 20 * DIA).toISOString() });
    await abrir(app, "/bandeja");
    await expect(pastilla(app)).toHaveCount(0);
    await expect(app.getByTestId("encabezado-movil")).toHaveCount(0);
  });

  test("el administrador de la plataforma nunca queda bloqueado por una prueba vencida", async ({ app }) => {
    const sesion = JSON.parse(sesionDe("gerente"));
    sesion.user.isPlatformAdmin = true;
    sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, plan: "Demo", planVenceEl: new Date(Date.now() - DIA).toISOString() }));
    await app.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
    await abrir(app, "/bandeja");
    await expect(app).toHaveURL(/\/bandeja/);
  });

  test("la pastilla se lee entera y se toca con el dedo", async ({ app }) => {
    await conPrueba(app, quedan(3));
    await abrir(app, "/bandeja");
    const caja = (await pastilla(app).boundingBox())!;
    const ancho = app.viewportSize()!.width;
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
    if (enCelular(app)) expect(caja.height).toBeGreaterThanOrEqual(44);
    // El texto no se corta: cabe en una sola línea dentro de la pastilla.
    const sobra = await pastilla(app).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(sobra).toBeLessThanOrEqual(0);
  });
});

test.describe("A2 · dónde queda la pastilla", () => {
  test("en celular va en el encabezado de arriba, arriba del contenido y sin tapar la barra de abajo", async ({ app }) => {
    test.skip(!enCelular(app), "Solo celular");
    await conPrueba(app, quedan(3));
    await abrir(app, "/bandeja");
    const encabezado = app.getByTestId("encabezado-movil");
    await expect(encabezado).toBeVisible();
    await expect(encabezado.getByTestId("contador-de-prueba")).toBeVisible();
    const e = (await encabezado.boundingBox())!;
    expect(e.y).toBeLessThanOrEqual(1);
    const barra = (await app.getByRole("navigation", { name: "Navegación principal" }).boundingBox())!;
    expect(e.y + e.height).toBeLessThanOrEqual(barra.y);
  });

  test("en celular, con el nombre de la cuenta muy largo, nada se corta ni se desplaza de lado", async ({ app }) => {
    test.skip(!enCelular(app), "Solo celular");
    await conPrueba(app, { ...quedan(2), name: "Agencia de Publicidad y Mercadeo Digital del Valle de Aburrá S.A.S." });
    await abrir(app, "/bandeja");
    await expect(pastilla(app)).toHaveText("Te quedan 2 días");
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    const caja = (await pastilla(app).boundingBox())!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(app.viewportSize()!.width);
  });

  test("en celular, dentro de una conversación no hay encabezado y la barra de escribir queda libre", async ({ app }) => {
    test.skip(!enCelular(app), "Solo celular");
    await conPrueba(app, quedan(3));
    await abrir(app, "/bandeja");
    const primera = app.locator('a[href^="/bandeja/"]').first();
    test.skip((await primera.count()) === 0, "La base de pruebas no tiene conversaciones");
    await primera.click();
    await expect(app).toHaveURL(/\/bandeja\/[^/]+/);
    await expect(app.getByTestId("encabezado-movil")).toHaveCount(0);
  });

  test("en computador va en la barra de arriba, junto a Ayuda, y no sale el encabezado del celular", async ({ app }) => {
    test.skip(enCelular(app), "Solo computador");
    await conPrueba(app, quedan(3));
    await abrir(app, "/bandeja");
    await expect(app.getByTestId("encabezado-movil")).toBeHidden();
    const barra = app.locator("header").filter({ has: pastilla(app) });
    await expect(barra).toBeVisible();
    await expect(barra.getByRole("link", { name: "Ayuda", exact: true })).toBeVisible();
    const caja = (await pastilla(app).boundingBox())!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(app.viewportSize()!.width);
  });
});

test.describe("A2 · aviso del día 4 y del día 5 dentro de la app", () => {
  const aviso = (page: Page) => page.getByTestId("aviso-de-prueba");

  test("el día 4 (quedan 2 días) avisa y lleva a pagar con un toque de 44 px", async ({ app }) => {
    await conPrueba(app, quedan(2));
    await abrir(app, "/bandeja");
    await expect(aviso(app)).toContainText("Tu prueba termina en 2 días");
    const pagar = aviso(app).getByRole("link", { name: "Pagar ahora" });
    if (enCelular(app)) expect((await pagar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    await pagar.click();
    await expect(app).toHaveURL(/\/suscripcion/);
  });

  test("el día 5 (queda 1 día) dice que es el último día", async ({ app }) => {
    await conPrueba(app, quedan(1));
    await abrir(app, "/bandeja");
    await expect(aviso(app)).toContainText("Hoy es el último día de tu prueba");
  });

  test("los días 1 a 3 no avisan, solo la pastilla", async ({ app }) => {
    await conPrueba(app, quedan(3));
    await abrir(app, "/bandeja");
    await expect(pastilla(app)).toBeVisible();
    await expect(aviso(app)).toHaveCount(0);
  });

  test("se cierra y ese día no vuelve a salir, ni al recargar", async ({ app }) => {
    await conPrueba(app, quedan(2));
    await abrir(app, "/bandeja");
    await aviso(app).getByRole("button", { name: "Cerrar aviso" }).click();
    await expect(aviso(app)).toHaveCount(0);
    await abrir(app, "/contactos");
    await expect(aviso(app)).toHaveCount(0);
  });

  test("una cuenta que ya paga no recibe el aviso", async ({ app }) => {
    await conPrueba(app, { plan: "Básico", planVenceEl: new Date(Date.now() + 1.5 * DIA).toISOString() });
    await abrir(app, "/bandeja");
    await expect(aviso(app)).toHaveCount(0);
  });
});
