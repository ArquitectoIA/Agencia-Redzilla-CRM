import { abrir, expect, test } from "./fixtures";

/**
 * En el celular no hay barra lateral: la barra de abajo solo tiene las secciones principales y «Ayuda». Difusiones se
 * alcanza desde el menú «Perfil», y solo la ve quien tiene permiso (M1, M2).
 */
test.describe("Difusiones en el menú del celular", () => {
  test.beforeEach(({ viewport }) => {
    test.skip(!viewport || viewport.width >= 768, "Solo aplica al celular: en escritorio está la barra lateral.");
  });

  test.describe("con permiso (propietario)", () => {
    test.use({ rol: "propietario" });

    test("el menú Perfil ofrece Difusiones y lleva a la lista", async ({ app }, info) => {
      await abrir(app, "/inicio");
      await app.getByRole("button", { name: "Perfil y más secciones" }).click();
      const entrada = app.getByRole("menuitem", { name: "Difusiones" });
      await expect(entrada).toBeVisible();
      await app.screenshot({ path: `e2e/capturas/difusiones-lista/${info.project.name}-menu-perfil.png` });
      await entrada.click();
      await expect(app).toHaveURL(/\/difusiones$/);
      await expect(app.getByRole("heading", { name: "Difusiones" })).toBeVisible();
    });
  });

  test.describe("sin permiso (observador)", () => {
    test.use({ rol: "observador" });

    test("el menú Perfil no ofrece Difusiones", async ({ app }) => {
      await abrir(app, "/inicio");
      await app.getByRole("button", { name: "Perfil y más secciones" }).click();
      await expect(app.getByRole("menuitem", { name: "Cerrar sesión" })).toBeVisible();
      await expect(app.getByRole("menuitem", { name: "Difusiones" })).toHaveCount(0);
    });
  });
});
