import { abrir, expect, test } from "./fixtures";
import { abrirAdministrador, abrirFiltros, filaDeFavoritos, seccionDeFiltros, botonDeFiltros, columnaDeFiltros, elegirVista, enColumna, esperarVista, panelDeFiltros } from "./ayudas-filtros";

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
    // «Todas» va primero y sola; después Atención y Reparto.
    const n = nombres(vistas);
    expect(n[0]).toBe("Todas");
    const deVistas = new Set(["Todas", "Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí", "Sin asignar", "Con la IA"]);
    expect(n.filter((x) => deVistas.has(x))).toEqual(["Todas", "Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí", "Sin asignar", "Con la IA"]);
  });

  test("el orden de arriba abajo: Todas, Canales, Asesores, Atención, Reparto, Etiquetas, Etapas, Etiquetas del sistema y Otros", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    const y = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!.y;
    const ys = [
      await y(panelDeFiltros(app).getByRole("button", { name: /^Todas/ })),
      await y(app.getByRole("heading", { name: "Canales y números" })),
      await y(app.getByRole("heading", { name: "Asesores" })),
      await y(app.getByRole("heading", { name: "Atención" })),
      await y(app.getByRole("heading", { name: "Reparto" })),
      await y(app.getByRole("heading", { name: "Etiquetas", exact: true })),
      await y(app.getByRole("heading", { name: "Etapas", exact: true })),
      await y(app.getByRole("heading", { name: "Etiquetas del sistema", exact: true })),
      await y(app.getByRole("heading", { name: "Otros" })),
    ];
    expect(ys).toEqual([...ys].sort((p, q) => p - q));
    expect(new Set(ys).size).toBe(9);
    // «Otros» junta Favoritos, Archivadas y Bloqueados como filas iguales a las demás, sin flechas.
    for (const nombre of [/^Favoritos/, /^Archivadas/, /^Bloqueados/]) await expect(seccionDeFiltros(app, "Otros").getByRole("button", { name: nombre })).toBeVisible();
    await expect(seccionDeFiltros(app, "Otros").locator("svg.lucide-chevron-right")).toHaveCount(0);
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

  test("las etiquetas son una sección con sus casillas y «Favoritos» va aparte, suelto", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(filaDeFavoritos(app)).toBeVisible();
    await expect(seccionDeFiltros(app, "Etiquetas").getByRole("button").first()).toBeVisible();
    await expect(seccionDeFiltros(app, "Etiquetas").getByRole("button", { name: /Favoritos/ })).toHaveCount(0);
  });

  test("«Administrar etiquetas» sigue abierta al tocar dentro de ella: el panel no se la lleva", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    const ventana = await abrirAdministrador(app);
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
    const lista = await app.getByPlaceholder(/Nombre, @usuario/).boundingBox();
    expect(menu!.width).toBeLessThanOrEqual(70);
    expect(columna!.x).toBeGreaterThanOrEqual(menu!.x + menu!.width - 1);
    expect(lista!.x).toBeGreaterThan(columna!.x + columna!.width - 1);
    // Más ancha que antes (272 px): ahora lleva asesores, etiquetas y canales, y la lista de chats cede ese espacio.
    expect(columna!.width).toBeGreaterThanOrEqual(260);
    expect(columna!.width).toBeLessThanOrEqual(290);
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

  test("Escape con la ventana de etiquetas abierta cierra la ventana (el botón de arriba está fuera del panel y lo cierra al tocarlo)", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    const ventana = await abrirAdministrador(app);
    await expect(panelDeFiltros(app)).toHaveCount(0);
    await app.keyboard.press("Escape");
    await expect(ventana).toHaveCount(0);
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
    const deVistas = new Set(["Todas", "Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí", "Sin asignar", "Con la IA"]);
    expect(nombres(vistas).filter((x) => deVistas.has(x))).toEqual(["Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí"]);
    // No filtra por responsable: no ve la sección de asesores.
    await expect(app.getByRole("heading", { name: "Asesores" })).toHaveCount(0);
  });
});
