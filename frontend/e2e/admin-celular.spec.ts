import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * U8 · Administrador en celular: «Empresas», «Consumo IA» e «IA de la plataforma» entran al menú «Perfil» del celular
 * (solo para el equipo de la plataforma) y cada empresa se ve como tarjeta, sin tabla ancha ni desplazamiento de lado.
 * Se prueba en celular (375 px) y en computador (1366 px).
 */
const ENTRADAS = ["Empresas", "Consumo IA", "IA de la plataforma"];

const esCelular = (ancho?: number) => (ancho ?? 0) < 768;

test.describe("Menú del administrador en celular", () => {
  test.describe("equipo de la plataforma", () => {
    test.use({ rol: "operador" });

    test("el menú Perfil trae las tres entradas y cada una lleva a su pantalla", async ({ app }, info) => {
      test.skip(!esCelular(app.viewportSize()?.width), "Solo celular: en computador están en la barra lateral.");
      await abrir(app, "/admin/empresas");
      await app.getByRole("button", { name: "Perfil y más secciones" }).click();
      for (const nombre of ENTRADAS) {
        const entrada = app.getByRole("menuitem", { name: nombre });
        await expect(entrada).toBeVisible();
        expect((await entrada.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await app.screenshot({ path: `e2e/capturas/admin-celular/${info.project.name}-menu.png` });
      await app.getByRole("menuitem", { name: "Consumo IA" }).click();
      await expect(app).toHaveURL(/\/admin\/consumo-ia$/);
      await expect(app.getByRole("heading", { name: "Consumo de IA", level: 1 })).toBeVisible();
    });

    test("en computador las tres entradas siguen en la barra lateral", async ({ app }) => {
      test.skip(esCelular(app.viewportSize()?.width), "Solo computador.");
      await abrir(app, "/admin/empresas");
      for (const nombre of ENTRADAS) await expect(app.getByRole("link", { name: nombre })).toBeVisible();
    });

    test("cada empresa es una tarjeta con plan, periodo, fecha, Entrar y Suspender, sin desplazar de lado", async ({ app }, info) => {
      await abrir(app, "/admin/empresas");
      await expect(app.getByRole("heading", { name: "Empresas", level: 1 })).toBeVisible();
      if (esCelular(app.viewportSize()?.width)) {
        const tarjetas = app.getByTestId("tarjeta-empresa");
        await expect(tarjetas.first()).toBeVisible();
        await expect(app.locator("table:visible")).toHaveCount(0);
        const primera = tarjetas.first();
        await expect(primera.getByRole("combobox", { name: /^Plan de / })).toBeVisible();
        await expect(primera.getByRole("combobox", { name: /^Periodo de renovación de / })).toBeVisible();
        await expect(primera.getByLabel(/^Fecha de renovación del plan de /)).toBeVisible();
        for (const boton of [primera.getByRole("button", { name: "Entrar" }), primera.getByRole("button", { name: /^Suspender / }), primera.getByRole("button", { name: /^Activar / })]) {
          const caja = await boton.boundingBox();
          expect(caja?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
      } else {
        await expect(app.getByTestId("tarjeta-empresa").first()).toBeHidden();
        await expect(app.locator("table:visible")).toHaveCount(1);
      }
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await app.screenshot({ path: `e2e/capturas/admin-celular/${info.project.name}-empresas.png`, fullPage: true });
    });

    test("suspender desde la tarjeta pide confirmar y cancelar no cambia nada", async ({ app }) => {
      test.skip(!esCelular(app.viewportSize()?.width), "Solo celular.");
      await abrir(app, "/admin/empresas");
      const primera = app.getByTestId("tarjeta-empresa").first();
      await expect(primera).toBeVisible();
      const suspender = primera.getByRole("button", { name: /^Suspender / });
      test.skip((await suspender.count()) === 0, "La primera empresa ya está suspendida.");
      await suspender.click();
      const ventana = app.getByRole("dialog", { name: "Suspender empresa" });
      await expect(ventana).toBeVisible();
      // La ventana sube desde abajo: queda pegada al borde inferior.
      const alto = app.viewportSize()?.height ?? 0;
      await expect
        .poll(async () => {
          const caja = await ventana.boundingBox();
          return Math.abs((caja?.y ?? 0) + (caja?.height ?? 0) - alto);
        })
        .toBeLessThanOrEqual(2);
      await ventana.getByRole("button", { name: "Cancelar" }).click();
      await expect(ventana).toBeHidden();
      await expect(primera.getByRole("button", { name: /^Suspender / })).toBeVisible();
    });

    test("Consumo IA no desplaza de lado", async ({ app }, info) => {
      await abrir(app, "/admin/consumo-ia");
      await expect(app.getByRole("heading", { name: "Consumo de IA", level: 1 })).toBeVisible();
      await expect(app.getByText("Gasto del mes")).toBeVisible();
      await expect(app.getByRole("heading", { name: "Conversaciones que más consumen" })).toBeVisible();
      await expect(app.getByRole("heading", { name: "Precios por modelo" })).toBeVisible();
      if (esCelular(app.viewportSize()?.width)) await expect(app.locator("table:visible")).toHaveCount(0);
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await app.screenshot({ path: `e2e/capturas/admin-celular/${info.project.name}-consumo.png`, fullPage: true });
    });
  });

  test.describe("propietario de una empresa", () => {
    test.use({ rol: "propietario" });

    test("no ve las entradas del administrador en el menú del celular", async ({ app }) => {
      test.skip(!esCelular(app.viewportSize()?.width), "Solo celular.");
      await abrir(app, "/inicio");
      await app.getByRole("button", { name: "Perfil y más secciones" }).click();
      await expect(app.getByRole("menuitem", { name: "Cerrar sesión" })).toBeVisible();
      for (const nombre of ENTRADAS) await expect(app.getByRole("menuitem", { name: nombre })).toHaveCount(0);
    });
  });
});
