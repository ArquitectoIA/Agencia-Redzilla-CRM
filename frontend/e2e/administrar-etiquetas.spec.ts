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
    await dialogo.getByRole("list", { name: "Etiquetas" }).getByRole("radio", { name: "Color #ef4444" }).click();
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

  test("«Nueva etiqueta» crea la etiqueta y se la pone a los contactos elegidos con el buscador", async ({ app }) => {
    const puestas: string[] = [];
    await app.route((url) => url.pathname.endsWith("/api/tags"), (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({ status: 200, json: { id: "etiqueta-nueva", name: "Por pagar", color: "#ef4444", category: null } });
    });
    await app.route((url) => url.pathname.includes("/api/tags/persons/"), (route) => {
      puestas.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
      return route.fulfill({ status: 200, json: {} });
    });
    await abrir(app, "/bandeja?vista=todas");
    await app.getByRole("button", { name: /Filtrar por etiqueta|Etiquetas:/ }).click();
    await app.getByRole("menuitem", { name: "Nueva etiqueta" }).click();
    const dialogo = app.getByRole("dialog", { name: "Nueva etiqueta" });
    await expect(dialogo.getByRole("button", { name: "Crear etiqueta" })).toBeDisabled();
    await dialogo.getByPlaceholder(/Por pagar/).fill("Por pagar");
    await dialogo.getByLabel("Buscar contacto").fill("Carlos");
    await dialogo.getByRole("list", { name: "Contactos" }).getByRole("checkbox").first().click();
    await expect(dialogo.getByRole("list", { name: "Contactos elegidos" }).getByRole("listitem")).toHaveCount(1);
    await dialogo.getByRole("button", { name: "Crear etiqueta" }).click();
    await expect.poll(() => puestas.length).toBe(1);
    expect(puestas[0]).toMatch(/^POST \/api\/tags\/persons\/[^/]+\/etiqueta-nueva$/);
    await expect(dialogo).toBeHidden();
  });

  test("cada etiqueta dice cuántos chats tiene, los lista y deja cambiar las etiquetas de varios contactos a la vez", async ({ app }) => {
    const cambios: string[] = [];
    await app.route((url) => url.pathname.includes("/api/tags/persons/"), (route) => {
      cambios.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
      return route.fulfill({ status: 200, json: {} });
    });
    const dialogo = await abrirAdministrador(app);
    await expect(dialogo.getByRole("list", { name: "Etiquetas" }).getByText(/\d+ chats?|Sin chats/).first()).toBeVisible();
    await dialogo.getByRole("button", { name: /^Ver los chats con Interesado/ }).click();
    await expect(dialogo.getByRole("heading", { name: "Interesado" })).toBeVisible();
    const lista = dialogo.getByRole("list", { name: "Chats con esta etiqueta" });
    await expect(lista).toBeVisible();
    // Sin elegir a nadie no hay panel de cambios; con uno elegido aparece, y «Elegir todos» los marca a todos.
    await expect(dialogo.getByRole("group", { name: "Cambiar etiquetas de los elegidos" })).toHaveCount(0);
    const filas = lista.getByRole("checkbox");
    const total = await filas.count();
    expect(total).toBeGreaterThan(1);
    await filas.first().click();
    await expect(dialogo.getByRole("group", { name: "Cambiar etiquetas de los elegidos" })).toContainText("1 elegido");
    await dialogo.getByRole("checkbox", { name: /^Elegir todos/ }).click();
    const panel = dialogo.getByRole("group", { name: "Cambiar etiquetas de los elegidos" });
    await expect(panel).toContainText(`${total} elegidos`);
    // Todos tienen «Interesado»: no se puede añadir, y «Quitar» se la quita a todos de una vez.
    await expect(panel.getByRole("button", { name: "Añadir Interesado" })).toBeDisabled();
    await panel.getByRole("button", { name: "Quitar Interesado" }).click();
    await expect.poll(() => cambios.length).toBe(total);
    expect(cambios.every((c) => c.startsWith("DELETE "))).toBe(true);
    await dialogo.getByRole("button", { name: "Volver a las etiquetas" }).click();
    await expect(dialogo.getByRole("list", { name: "Etiquetas" })).toBeVisible();
  });

  test("las opciones «Etiquetas» del chat y de la fila siguen donde estaban", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const fila = app.locator('a[href^="/bandeja/"]').first();
    await fila.click({ button: "right" });
    await expect(app.getByRole("menuitem", { name: "Etiquetas…" })).toBeVisible();
    await app.keyboard.press("Escape");
    await fila.click();
    await expect(app.getByRole("button", { name: "Etiquetas", exact: true })).toBeVisible();
  });
});
