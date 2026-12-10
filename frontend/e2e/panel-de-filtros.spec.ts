import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, abrirListas, botonDeFiltros, columnaDeFiltros, elegirVista, enColumna, esperarVista, panelDeFiltros } from "./ayudas-filtros";

/**
 * Filtros de la Bandeja: en pantallas desde 1280 px son una columna fija a la izquierda (y el menú oscuro de la app se
 * recorta a íconos); por debajo, una sola fila «Filtrando por» que se abre en una lista. En los dos casos: dos grupos
 * (Atención y Reparto), Favoritos y Etiquetas, y aparte Archivadas y Bloqueados.
 */
const nombres = (textos: string[]) => textos.map((t) => t.replace(/\s*\d+\s*$/, "").replace(/\s+/g, " ").trim());

test.describe("Filtros de la bandeja (columna y desplegable)", () => {
  test("al abrir muestra Atención y Reparto con las vistas del gerente, en orden", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(app.getByRole("heading", { name: "Atención" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Reparto" })).toBeVisible();
    const vistas = await panelDeFiltros(app).getByRole("button").allInnerTexts();
    // «Todas» va primero, sola; después Atención y Reparto.
    expect(nombres(vistas)).toEqual(["Todas", "Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí", "Sin asignar", "Con la IA"]);
  });

  test("la vista activa va marcada, y al entrar es «Todas»", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(panelDeFiltros(app).getByRole("button", { name: /^Todas/ })).toHaveAttribute("aria-pressed", "true");
    await expect(panelDeFiltros(app).getByRole("button", { name: /^Sin responder/ })).toHaveAttribute("aria-pressed", "false");
  });

  test("las vistas con pendientes muestran su cantidad", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(panelDeFiltros(app).getByRole("button", { name: /^Sin responder\s*\d+/ })).toBeVisible();
  });

  test("Archivadas y Bloqueados están aparte de las vistas y llevan a su lista", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(app.getByRole("button", { name: /Archivadas/ })).toBeVisible();
    await expect(app.getByRole("button", { name: /Bloqueados/ })).toBeVisible();
    await expect(panelDeFiltros(app).getByRole("button", { name: /Archivadas|Bloqueados/ })).toHaveCount(0);
    await app.getByRole("button", { name: /Archivadas/ }).click();
    await expect(app).toHaveURL(/archivadas/);
    if (enColumna(app)) await expect(app.getByRole("button", { name: /Archivadas/ })).toHaveAttribute("aria-pressed", "true");
    else await expect(app.getByRole("button", { name: /Volver a la bandeja/ })).toBeVisible();
  });

  test("las etiquetas siguen siendo un desplegable", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirListas(app);
    await expect(app.getByRole("menuitem", { name: /Favoritos/ })).toBeVisible();
  });

  test("«Administrar etiquetas» sigue abierta al tocar dentro de ella: el panel no se la lleva", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirListas(app);
    await app.getByRole("menuitem", { name: "Administrar etiquetas" }).click();
    const ventana = app.getByRole("dialog", { name: "Administrar etiquetas" });
    await expect(ventana).toBeVisible();
    await ventana.getByRole("heading").first().click();
    await expect(ventana).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(ventana).toHaveCount(0);
  });
});

test.describe("Filtros en columna fija (desde 1280 px)", () => {
  test.beforeEach(async ({ app }) => {
    test.skip(!enColumna(app), "La columna fija solo existe desde 1280 px");
    // La vista (menú y ficha) también vive en el servidor: se simula «sin elegir» para no guardar nada de verdad.
    await app.route(/\/api\/members\/me\/view$/, (route) => route.fulfill({ json: { ficha: null, menuCompacto: null } }));
  });

  test("están siempre a la vista, sin botón que abrir, y la vista activa va marcada", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(columnaDeFiltros(app)).toBeVisible();
    await expect(panelDeFiltros(app)).toBeVisible();
    await expect(botonDeFiltros(app)).toHaveCount(0);
    await esperarVista(app, "Todas");
  });

  test("elegir una vista la deja en la dirección y la columna sigue ahí", async ({ app }) => {
    await abrir(app, "/bandeja");
    await elegirVista(app, /^Vencidas/);
    await expect(app).toHaveURL(/vista=vencidas/);
    await expect(columnaDeFiltros(app)).toBeVisible();
    await esperarVista(app, "Vencidas");
    await esperarVista(app, "Todas", false);
  });

  test("la columna queda a la izquierda de la lista, con el menú de la app recortado a íconos", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(columnaDeFiltros(app)).toBeVisible();
    const menu = await app.locator("aside").first().boundingBox();
    const columna = await columnaDeFiltros(app).boundingBox();
    const lista = await app.getByRole("heading", { name: "Bandeja" }).boundingBox();
    expect(menu!.width).toBeLessThanOrEqual(70);
    expect(columna!.x).toBeGreaterThanOrEqual(menu!.x + menu!.width - 1);
    expect(lista!.x).toBeGreaterThan(columna!.x + columna!.width - 1);
    expect(columna!.width).toBeGreaterThanOrEqual(190);
    expect(columna!.width).toBeLessThanOrEqual(230);
  });

  test("aunque la persona haya dejado el menú expandido, en la Bandeja arranca en íconos; el botón sigue y expande solo por ahora", async ({ app }) => {
    await app.route(/\/api\/members\/me\/view$/, (route) => route.fulfill({ json: { ficha: null, menuCompacto: false } }));
    await abrir(app, "/bandeja");
    await expect(columnaDeFiltros(app)).toBeVisible();
    expect((await app.locator("aside").first().boundingBox())!.width).toBeLessThanOrEqual(70);
    await app.getByRole("button", { name: "Expandir menú" }).click();
    await expect.poll(async () => (await app.locator("aside").first().boundingBox())!.width).toBeGreaterThan(200);
    await expect(columnaDeFiltros(app)).toBeVisible();
    await app.getByRole("button", { name: "Contraer menú" }).click();
    await expect.poll(async () => (await app.locator("aside").first().boundingBox())!.width).toBeLessThanOrEqual(70);
  });

  test("en Archivadas la columna sigue ahí y se sale de la lista eligiendo una vista", async ({ app }) => {
    await abrir(app, "/bandeja");
    await app.getByRole("button", { name: /Archivadas/ }).click();
    await expect(app).toHaveURL(/archivadas/);
    await expect(columnaDeFiltros(app)).toBeVisible();
    await expect(panelDeFiltros(app).getByRole("button", { pressed: true })).toHaveCount(0);
    await expect(app.getByRole("button", { name: /Volver a la bandeja/ })).toHaveCount(0);
    await elegirVista(app, /^Vencidas/);
    await expect(app).not.toHaveURL(/archivadas/);
    await expect(app).toHaveURL(/vista=vencidas/);
  });
});

test.describe("Filtros en desplegable (bajo 1280 px)", () => {
  test.beforeEach(({ app }) => {
    test.skip(enColumna(app), "El desplegable solo existe bajo 1280 px");
  });

  test("arranca cerrado y la fila dice qué filtro está activo", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(botonDeFiltros(app)).toHaveAttribute("aria-expanded", "false");
    await expect(botonDeFiltros(app)).toContainText("Todas");
    await expect(panelDeFiltros(app)).toHaveCount(0);
    await expect(columnaDeFiltros(app)).toHaveCount(0);
  });

  test("elegir una vista cierra el panel, la deja en la dirección y en la fila", async ({ app }) => {
    await abrir(app, "/bandeja");
    await elegirVista(app, /^Vencidas/);
    await expect(app).toHaveURL(/vista=vencidas/);
    await expect(panelDeFiltros(app)).toHaveCount(0);
    await expect(botonDeFiltros(app)).toContainText("Vencidas");
    await expect(botonDeFiltros(app)).toHaveAttribute("aria-expanded", "false");
  });

  test("Escape cierra el panel", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await app.keyboard.press("Escape");
    await expect(panelDeFiltros(app)).toHaveCount(0);
  });

  test("no obliga a desplazarse de lado, ni a 360 px", async ({ app }) => {
    await app.setViewportSize({ width: 360, height: 740 });
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    const contenedor = app.locator("#panel-de-filtros");
    const exceso = await contenedor.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(exceso).toBeLessThanOrEqual(0);
  });

  test("tocar fuera lo cierra", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await app.getByPlaceholder(/Nombre, @usuario/).click();
    await expect(panelDeFiltros(app)).toHaveCount(0);
  });

  test("Escape con el menú de etiquetas abierto cierra solo el menú", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirListas(app);
    await expect(app.getByRole("menu")).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(app.getByRole("menu")).toHaveCount(0);
    await expect(panelDeFiltros(app)).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(panelDeFiltros(app)).toHaveCount(0);
  });

  test("al cerrar, el foco vuelve al botón «Filtrando por»", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await app.keyboard.press("Escape");
    await expect(botonDeFiltros(app)).toBeFocused();
    await elegirVista(app, /^Vencidas/);
    await expect(botonDeFiltros(app)).toBeFocused();
  });

  test("el botón solo apunta al panel mientras existe", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(botonDeFiltros(app)).not.toHaveAttribute("aria-controls", /.+/);
    await abrirFiltros(app);
    await expect(botonDeFiltros(app)).toHaveAttribute("aria-controls", "panel-de-filtros");
  });
});

test.describe("Filtros del asesor", () => {
  test.use({ rol: "asesor" });
  test("el asesor ve solo sus vistas y entra por «Asignadas a mí»", async ({ app }) => {
    await abrir(app, "/bandeja");
    await esperarVista(app, "Asignadas a mí");
    await abrirFiltros(app);
    const vistas = await panelDeFiltros(app).getByRole("button").allInnerTexts();
    expect(nombres(vistas)).toEqual(["Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí"]);
  });
});
