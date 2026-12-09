import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Al crear una etiqueta, además de los 8 colores de siempre se puede elegir uno personalizado: con la paleta, escribiendo
 * el código (#RRGGBB) o con rojo/verde/azul. La creación se intercepta para no ensuciar el catálogo de la demostración.
 */
async function abrirDialogo(app: Page) {
  await abrir(app, "/bandeja?vista=todas");
  await app.getByRole("button", { name: /Filtrar por etiqueta|Etiquetas:/ }).click();
  await app.getByRole("menuitem", { name: "Administrar etiquetas" }).click();
  const v = app.getByRole("dialog", { name: "Administrar etiquetas" });
  await expect(v).toBeVisible();
  return v;
}

test.describe("Color personalizado de una etiqueta", () => {
  test("el código, el rojo/verde/azul y la paleta se mantienen al día entre sí y se manda el color elegido", async ({ app }) => {
    const enviados: { name?: string; color?: string }[] = [];
    await app.route((url) => url.pathname.endsWith("/api/tags"), async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      enviados.push(route.request().postDataJSON());
      await route.fulfill({ status: 500, json: { message: "simulado" } });
    });
    const v = await abrirDialogo(app);
    await expect(v.getByLabel("Código del color")).toHaveCount(0);
    await v.getByRole("button", { name: "Color personalizado" }).click();

    await v.getByLabel("Código del color").fill("#12ab9f");
    await expect(v.getByLabel("Rojo", { exact: true })).toHaveValue("18");
    await expect(v.getByLabel("Verde", { exact: true })).toHaveValue("171");
    await expect(v.getByLabel("Azul", { exact: true })).toHaveValue("159");
    await expect(v.getByLabel("Paleta de colores")).toHaveValue("#12ab9f");

    await v.getByLabel("Rojo", { exact: true }).fill("255");
    await v.getByLabel("Verde", { exact: true }).fill("0");
    await v.getByLabel("Azul", { exact: true }).fill("128");
    await expect(v.getByLabel("Código del color")).toHaveValue("#ff0080");

    await v.getByPlaceholder(/Por pagar/).fill("Color propio");
    await v.getByRole("button", { name: "Crear etiqueta" }).click();
    await expect.poll(() => enviados.length).toBe(1);
    expect(enviados[0]).toEqual({ name: "Color propio", color: "#ff0080" });
  });

  test("un código incompleto no cambia el color y los de siempre siguen funcionando", async ({ app }) => {
    const v = await abrirDialogo(app);
    await v.getByRole("button", { name: "Color personalizado" }).click();
    const antes = await v.getByLabel("Paleta de colores").inputValue();
    await v.getByLabel("Código del color").fill("#12");
    await expect(v.getByLabel("Paleta de colores")).toHaveValue(antes);
    await v.getByRole("radio", { name: "Color #ef4444" }).click();
    await expect(v.getByLabel("Código del color")).toHaveValue("#ef4444");
    await expect(v.getByRole("radio", { name: "Color #ef4444" })).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("Color personalizado: quien no administra etiquetas", () => {
  test.use({ rol: "asesor" });
  test("pone y quita etiquetas desde el chat, pero no ve cómo crearlas ni el color", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const primera = app.locator('a[href^="/bandeja/"]').first();
    await expect(primera).toBeVisible();
    await primera.click({ button: "right" });
    await app.getByRole("menuitem", { name: "Etiquetas…" }).click();
    const v = app.getByRole("dialog", { name: "Etiquetas" });
    await expect(v).toBeVisible();
    await expect(v.getByRole("checkbox").first()).toBeVisible();
    await expect(app.getByRole("button", { name: "Color personalizado" })).toHaveCount(0);
    await app.keyboard.press("Escape");
    // Y no tiene «Administrar etiquetas»: crear, editar y borrar es de administración.
    await app.getByRole("button", { name: /Filtrar por etiqueta|Etiquetas:/ }).click();
    await expect(app.getByRole("menuitem", { name: "Administrar etiquetas" })).toHaveCount(0);
  });
});
