import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, abrirListas, botonDeFiltros, elegirVista, panelDeFiltros } from "./ayudas-filtros";

/**
 * Panel «Filtrando por» de la Bandeja: una sola fila que dice qué filtro está activo y se abre en una lista
 * con dos grupos (Atención y Reparto), más Favoritos, Etiquetas, Archivadas y Bloqueados.
 */
const nombres = (textos: string[]) => textos.map((t) => t.replace(/\s*\d+\s*$/, "").replace(/\s+/g, " ").trim());

test.describe("Panel de filtros", () => {
  test("arranca cerrado y la fila dice qué filtro está activo", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(botonDeFiltros(app)).toHaveAttribute("aria-expanded", "false");
    await expect(botonDeFiltros(app)).toContainText("Sin responder");
    await expect(panelDeFiltros(app)).toHaveCount(0);
  });

  test("al abrir muestra Atención y Reparto con las vistas del gerente, en orden", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(app.getByRole("heading", { name: "Atención" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Reparto" })).toBeVisible();
    const vistas = await panelDeFiltros(app).getByRole("button").allInnerTexts();
    expect(nombres(vistas)).toEqual(["Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí", "Sin asignar", "Con la IA", "Todas"]);
  });

  test("la vista activa va marcada", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await expect(panelDeFiltros(app).getByRole("button", { name: /^Todas/ })).toHaveAttribute("aria-pressed", "true");
    await expect(panelDeFiltros(app).getByRole("button", { name: /^Sin responder/ })).toHaveAttribute("aria-pressed", "false");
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

  test("las vistas con pendientes muestran su cantidad", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(panelDeFiltros(app).getByRole("button", { name: /^Sin responder\s*\d+/ })).toBeVisible();
  });

  test("Archivadas y Bloqueados están en el panel, separados de las vistas", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(app.getByRole("button", { name: /Archivadas/ })).toBeVisible();
    await expect(app.getByRole("button", { name: /Bloqueados/ })).toBeVisible();
    await expect(panelDeFiltros(app).getByRole("button", { name: /Archivadas|Bloqueados/ })).toHaveCount(0);
    await app.getByRole("button", { name: /Archivadas/ }).click();
    await expect(app).toHaveURL(/archivadas/);
    await expect(app.getByRole("button", { name: /Volver a la bandeja/ })).toBeVisible();
  });

  test("las etiquetas siguen siendo un desplegable dentro del panel", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await app.getByRole("button", { name: /^(Filtrar por etiqueta|Etiquetas?: )/ }).click();
    await expect(app.getByRole("menuitem", { name: /Favoritos/ })).toBeVisible();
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
    await app.getByPlaceholder(/Buscar por nombre/).click();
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

test.describe("Panel de filtros del asesor", () => {
  test.use({ rol: "asesor" });
  test("el asesor ve solo sus vistas y entra por «Asignadas a mí»", async ({ app }) => {
    await abrir(app, "/bandeja");
    await expect(botonDeFiltros(app)).toContainText("Asignadas a mí");
    await abrirFiltros(app);
    const vistas = await panelDeFiltros(app).getByRole("button").allInnerTexts();
    expect(nombres(vistas)).toEqual(["Sin responder", "No leídas", "Requiere asesor", "Vencidas", "Asignadas a mí"]);
  });
});
