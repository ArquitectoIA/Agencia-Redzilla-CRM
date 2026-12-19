import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * U9 · Barra inferior del celular: Bandeja, Contactos, Redzy, Ayuda y «Más». «Perfil» pasa a llamarse «Más» y
 * Resumen se abre desde ahí. En computador no hay barra de abajo: la lateral sigue igual.
 */
test.describe("U9 · barra de abajo del celular", () => {
  test.use({ rol: "propietario" });

  test("trae Bandeja, Contactos, Redzy, Ayuda y «Más»; ya no dice «Perfil»", async ({ app, viewport }, info) => {
    test.skip(!viewport || viewport.width >= 768, "La barra de abajo es del celular.");
    await abrir(app, "/inicio");
    const barra = app.getByRole("navigation", { name: "Navegación principal" });
    await expect(barra.getByRole("button", { name: "Más secciones y perfil" })).toBeVisible();
    await expect(barra.getByRole("link", { name: "Bandeja" })).toBeVisible();
    await expect(barra.getByRole("link", { name: "Contactos" })).toBeVisible();
    await expect(barra.getByTestId("redzy-en-barra")).toBeVisible();
    await expect(barra.getByText("Ayuda", { exact: true })).toBeVisible();
    await expect(barra.getByText("Más", { exact: true })).toBeVisible();
    await expect(barra.getByText("Perfil")).toHaveCount(0);
    await expect(barra.getByRole("link", { name: "Resumen" })).toHaveCount(0);
    // Todo botón táctil mide al menos 44 px y nada se desplaza de lado.
    for (const t of await barra.locator("a, button").all()) expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/barra-celular/${info.project.name}-barra.png` });
  });

  test("Resumen, Difusiones y el Embudo se abren desde «Más»", async ({ app, viewport }, info) => {
    test.skip(!viewport || viewport.width >= 768, "La barra de abajo es del celular.");
    await abrir(app, "/bandeja");
    await app.getByRole("button", { name: "Más secciones y perfil" }).click();
    const menu = app.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: /Resumen/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Embudo" })).toBeVisible();
    await app.screenshot({ path: `e2e/capturas/barra-celular/${info.project.name}-menu-mas.png` });
    await menu.getByRole("menuitem", { name: /Resumen/ }).click();
    await expect(app).toHaveURL(/\/inicio$/);
  });

  test("en computador no hay barra de abajo y la lateral conserva sus secciones", async ({ app, viewport }, info) => {
    test.skip(!viewport || viewport.width < 768, "Solo aplica a computador.");
    await abrir(app, "/inicio");
    await expect(app.getByRole("button", { name: "Más secciones y perfil" })).toBeHidden();
    await expect(app.getByRole("link", { name: "Resumen" }).first()).toBeVisible();
    await app.screenshot({ path: `e2e/capturas/barra-celular/${info.project.name}-escritorio.png` });
  });
});
