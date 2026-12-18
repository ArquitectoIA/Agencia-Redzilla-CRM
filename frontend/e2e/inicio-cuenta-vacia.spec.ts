import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test, USUARIOS } from "./fixtures";

/**
 * U10 · Inicio de la cuenta vacía. Mientras la cuenta esté incompleta, los «Primeros pasos» van arriba del Resumen, el saludo se
 * achica en celular para que la lista quepa en la primera vista, la lista no aparece de golpe al cargar y quien tiene pasos por
 * hacer entra al Resumen y no a la Bandeja. Corre en todos los anchos; para el PR se revisan 375 px y 1366 px.
 * Qué cuenta ve la lista lo decide el servidor (backend/test/primeros-pasos.e2e-spec.ts); aquí se simula su respuesta.
 */
const IDS = ["whatsapp", "ia", "equipo", "mensaje", "redzy"] as const;
const movil = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

function respuesta(visible: boolean) {
  const pasos = IDS.map((id) => ({ id, hecho: !visible }));
  return { visible, hechos: visible ? 0 : IDS.length, total: IDS.length, pasos };
}

async function simular(page: Page, visible: boolean, demoraMs = 0) {
  await page.route("**/api/ayuda/primeros-pasos", async (route) => {
    if (demoraMs) await new Promise((r) => setTimeout(r, demoraMs));
    await route.fulfill({ json: respuesta(visible) });
  });
}

const lista = (page: Page) => page.getByRole("region", { name: "Primeros pasos" });

test.describe("Inicio de la cuenta vacía", () => {
  test.describe("propietario de una cuenta incompleta", () => {
    test.use({ rol: "propietario" });

    test("los primeros pasos van arriba de todo, antes del saludo", async ({ app }) => {
      await simular(app, true);
      await abrir(app, "/inicio");
      await expect(lista(app)).toBeVisible();
      const l = (await lista(app).boundingBox())!;
      const saludo = (await app.getByTestId("saludo").boundingBox())!;
      expect(l.y).toBeLessThan(saludo.y);
      await expect(app.getByTestId("saludo")).toHaveAttribute("data-compacto", "true");
      expect(await desplazamientoHorizontal(app)).toBe(0);
    });

    test("en celular la lista ocupa la primera vista: sin botones del saludo y con el primer paso visible", async ({ app }, info) => {
      test.skip(!movil(app), "Solo celular");
      await simular(app, true);
      await abrir(app, "/inicio");
      const vp = app.viewportSize()!;
      await expect(lista(app)).toBeVisible();
      // El saludo achicado deja el nombre pero no el párrafo ni los cuatro botones grandes.
      await expect(app.getByTestId("saludo").getByRole("link", { name: "Ir a la bandeja" })).toBeHidden();
      const saludo = (await app.getByTestId("saludo").boundingBox())!;
      expect(saludo.height).toBeLessThan(vp.height * 0.2);
      // El título, la barra de avance y el primer paso con su botón se ven sin bajar.
      const avance = (await lista(app).getByRole("progressbar").boundingBox())!;
      expect(avance.y + avance.height).toBeLessThanOrEqual(vp.height);
      const primero = (await lista(app).getByTestId("paso-whatsapp").getByRole("link").boundingBox())!;
      expect(primero.y + primero.height).toBeLessThanOrEqual(vp.height);
      expect(primero.height).toBeGreaterThanOrEqual(44);
      await app.screenshot({ path: `e2e/capturas/inicio-cuenta-vacia/${info.project.name}.png` });
    });

    test("en computador el saludo conserva sus botones", async ({ app }, info) => {
      test.skip(movil(app), "Solo computador");
      await simular(app, true);
      await abrir(app, "/inicio");
      await expect(lista(app)).toBeVisible();
      await expect(app.getByTestId("saludo").getByRole("link", { name: "Ir a la bandeja" })).toBeVisible();
      await app.screenshot({ path: `e2e/capturas/inicio-cuenta-vacia/${info.project.name}.png` });
    });

    test("mientras carga se reserva el sitio de la lista y luego ocupa ese mismo lugar", async ({ app }) => {
      await simular(app, true, 1200);
      await abrir(app, "/inicio");
      const reserva = app.getByTestId("primeros-pasos-cargando");
      await expect(reserva).toBeVisible();
      const antes = (await reserva.boundingBox())!;
      await expect(lista(app)).toBeVisible();
      await expect(reserva).toHaveCount(0);
      const despues = (await lista(app).boundingBox())!;
      expect(despues.y).toBe(antes.y);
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

    test("la raíz entra a la Bandeja si el servidor no contesta a tiempo", async ({ app }) => {
      await app.route("**/api/ayuda/primeros-pasos", (route) => route.abort());
      await app.goto("/");
      await expect(app).toHaveURL(/\/bandeja/);
    });
  });

  test.describe("cuenta completa", () => {
    test.use({ rol: "propietario" });

    test("sin lista: el saludo queda completo, también en celular", async ({ app }) => {
      await simular(app, false);
      await abrir(app, "/inicio");
      await expect(app.getByTestId("saludo")).toHaveAttribute("data-compacto", "false");
      await expect(lista(app)).toHaveCount(0);
      await expect(app.getByTestId("saludo").getByRole("link", { name: "Ir a la bandeja" })).toBeVisible();
    });
  });

  test.describe("asesor", () => {
    test.use({ rol: "asesor" });

    test("entra a la Bandeja y su Resumen no trae primeros pasos ni pide la lista", async ({ app }) => {
      let pedida = false;
      await app.route("**/api/ayuda/primeros-pasos", (route) => {
        pedida = true;
        return route.fulfill({ json: respuesta(false) });
      });
      await app.goto("/");
      await expect(app).toHaveURL(/\/bandeja/);
      await abrir(app, "/inicio");
      await expect(lista(app)).toHaveCount(0);
      await expect(app.getByTestId("primeros-pasos-cargando")).toHaveCount(0);
      expect(pedida).toBe(true); // La raíz sí pregunta (no sabe aún el rol); el Resumen del asesor no.
    });
  });

  test.describe("ingreso por correo", () => {
    test("quien tiene pasos por hacer entra al Resumen", async ({ page }, info) => {
      // Cada inicio de sesión cuenta para el límite de la API: se prueba en dos anchos.
      test.skip(!["escritorio-1366", "movil-375"].includes(info.project.name), "Solo 1366 px y 375 px");
      await page.addInitScript(() => {
        window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
        window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
      });
      await simular(page, true);
      await page.goto("/login");
      await page.getByPlaceholder("Correo de Acceso").first().fill(USUARIOS.propietario);
      await page.getByPlaceholder("Tu contraseña").fill(process.env.E2E_PASSWORD ?? "Redzy2026!");
      await page.getByRole("button", { name: /^(Ingresar|Entrar|Iniciar sesión)/ }).first().click();
      await expect(page).toHaveURL(/\/inicio$/, { timeout: 15_000 });
      await expect(lista(page)).toBeVisible();
    });
  });
});
