import { abrir, expect, test } from "./fixtures";

/** En el celular la ficha ocupa toda la pantalla y no repite el título «Ficha»; el botón de cerrar sigue a la derecha. */
test("en el celular la ficha no muestra el título «Ficha» y se cierra con su X", async ({ app }) => {
  test.skip((app.viewportSize()?.width ?? 1280) >= 640, "Solo en el celular");
  await abrir(app, "/bandeja?vista=todas");
  await app.locator('a[href^="/bandeja/"]').first().click();
  await app.getByRole("button", { name: "Ver ficha" }).first().click();
  const ficha = app.getByRole("complementary", { name: "Ficha del contacto" });
  await expect(ficha).toBeVisible();
  // El título sigue para lectores de pantalla, pero no se ve.
  await expect(ficha.getByRole("heading", { name: "Ficha", exact: true })).toHaveCSS("position", "absolute");
  const cerrar = (await ficha.getByRole("button", { name: "Cerrar ficha" }).boundingBox())!;
  expect(cerrar.x + cerrar.width).toBeGreaterThan((app.viewportSize()?.width ?? 0) - 24);
  await ficha.getByRole("button", { name: "Cerrar ficha" }).click();
  await expect(ficha).toHaveCount(0);
});
