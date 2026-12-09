import { abrir, expect, test } from "./fixtures";

/**
 * «Administrar etiquetas»: cambiar nombre y color o borrar una etiqueta del catálogo. El servidor se simula: no se toca
 * el catálogo real. Cada contacto apunta a la etiqueta por su id, así que un solo cambio vale para todos.
 */
const abrirAdministrador = async (page: import("@playwright/test").Page) => {
  await abrir(page, "/bandeja?vista=todas");
  await page.getByRole("button", { name: /Filtrar por etiqueta|Etiquetas:/ }).click();
  await page.getByRole("menuitem", { name: "Administrar etiquetas" }).click();
  const dialogo = page.getByRole("dialog", { name: "Administrar etiquetas" });
  await expect(dialogo).toBeVisible();
  return dialogo;
};

test.describe("Administrar etiquetas", () => {
  test("se abre desde el filtro de etiquetas y lista el catálogo con editar y borrar", async ({ app }) => {
    const dialogo = await abrirAdministrador(app);
    await expect(dialogo.getByRole("button", { name: /^Editar / }).first()).toBeVisible();
    await expect(dialogo.getByRole("button", { name: /^Borrar / }).first()).toBeVisible();
  });

  test("cambiar nombre y color manda el cambio a esa etiqueta", async ({ app }) => {
    let cambio: { url: string; body: Record<string, unknown> } | undefined;
    await app.route(/\/api\/tags\/[a-z0-9]+$/, (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      cambio = { url: route.request().url(), body: route.request().postDataJSON() };
      return route.fulfill({ status: 200, json: { id: "x", name: "Cliente VIP", color: "#ef4444", category: null } });
    });
    const dialogo = await abrirAdministrador(app);
    await dialogo.getByRole("button", { name: /^Editar / }).first().click();
    await dialogo.getByLabel("Nombre de la etiqueta").fill("  Cliente VIP ");
    await dialogo.getByRole("radio", { name: "Color #ef4444" }).click();
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(() => cambio?.body).toEqual({ name: "Cliente VIP", color: "#ef4444" });
    await expect(dialogo.getByLabel("Nombre de la etiqueta")).toHaveCount(0);
  });

  test("borrar pide confirmar y avisa que se quita de todos los contactos", async ({ app }) => {
    let borrada = false;
    await app.route(/\/api\/tags\/[a-z0-9]+$/, (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      borrada = true;
      return route.fulfill({ status: 204 });
    });
    const dialogo = await abrirAdministrador(app);
    await dialogo.getByRole("button", { name: /^Borrar / }).first().click();
    await expect(dialogo.getByText(/Se quitará de/)).toBeVisible();
    expect(borrada).toBe(false);
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    expect(borrada).toBe(false);
    await dialogo.getByRole("button", { name: /^Borrar / }).first().click();
    await dialogo.getByRole("button", { name: "Sí, borrar" }).click();
    await expect.poll(() => borrada).toBe(true);
  });

  test("los campos de texto tienen el borde oscuro, bien visible", async ({ app }) => {
    const dialogo = await abrirAdministrador(app);
    await dialogo.getByRole("button", { name: /^Editar / }).first().click();
    const suma = await dialogo.getByLabel("Nombre de la etiqueta").evaluate((el) => {
      (el as HTMLElement).blur();
      // El navegador puede dar el color en varios formatos: se pinta en un lienzo para leer su rojo, verde y azul.
      const lienzo = document.createElement("canvas").getContext("2d")!;
      lienzo.fillStyle = getComputedStyle(el).borderTopColor;
      lienzo.fillRect(0, 0, 1, 1);
      const [r, g, b] = lienzo.getImageData(0, 0, 1, 1).data;
      return r! + g! + b!;
    });
    // El borde de las tarjetas (#e7e5e4) suma 690; el de los campos tiene que ser claramente más oscuro.
    expect(suma).toBeLessThan(540);
  });
});
