import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * Prueba de humo de la Bandeja en los anchos de la especificación (escritorio 1024, 1366 y 1440; móvil 360 y 390).
 * Comprueba lo básico: la aplicación abre con una sesión real, la lista muestra las conversaciones de la demo,
 * se puede abrir una y la página no se desborda de lado. Las pruebas de cada arreglo viven en su propio archivo.
 */
test.describe("Bandeja: humo", () => {
  test("abre la bandeja con sesión y muestra las conversaciones de la demo", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(app.getByRole("heading", { name: "Bandeja", exact: true })).toBeVisible();
    await expect(app.getByPlaceholder(/Nombre, @usuario/)).toBeVisible();
    // La demo trae conversaciones; con la vista inicial («Sin responder») hay al menos una.
    await expect(app.locator('a[href^="/bandeja/"]').first()).toBeVisible();
  });

  test("abre una conversación y muestra su chat y su caja de escribir", async ({ app }) => {
    await abrir(app, "/bandeja");
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(app).toHaveURL(/\/bandeja\/[a-z0-9]+/);
    // El chat de arriba puede tener la ventana de 24 h cerrada: entonces en vez de la caja de escribir sale su aviso.
    await expect(app.getByPlaceholder(/Escribe un mensaje/).or(app.getByText(/ventana de 24 horas está cerrada|Aún no te ha escrito\./))).toBeVisible();
  });

  test("la página no tiene desplazamiento horizontal", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(app.locator('a[href^="/bandeja/"]').first()).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });
});

test.describe("Bandeja: roles", () => {
  test.use({ rol: "observador" });
  test("el observador ve la bandeja pero no puede escribir", async ({ app }) => {
    await abrir(app, "/bandeja");
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(app.getByText("Tienes acceso de solo lectura.")).toBeVisible();
    await expect(app.getByPlaceholder(/Escribe un mensaje/)).toHaveCount(0);
  });
});

test.describe("Aislamiento entre empresas", () => {
  test.use({ rol: "otraEmpresa" });
  test("otra empresa no ve las conversaciones de Redzilla Demo", async ({ app }) => {
    // Lo que entrega la API a esa empresa (no depende del ancho: en móvil la pantalla no muestra el nombre de la empresa).
    const lista = app.waitForResponse((r) => /\/api\/conversations\?/.test(r.url()) && r.request().method() === "GET");
    await abrir(app, "/bandeja");
    const respuesta = await lista;
    expect(respuesta.status()).toBe(200);
    expect((await respuesta.json()).items).toEqual([]);
    await expect(app.getByRole("heading", { name: "Bandeja", exact: true })).toBeVisible();
    await expect(app.getByText("María Fernanda López")).toHaveCount(0);
    await expect(app.getByText("Laura Gómez")).toHaveCount(0);
  });
});
