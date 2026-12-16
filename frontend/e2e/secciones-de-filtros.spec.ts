import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, filasDeSeccion, seccionDeFiltros, tituloDeSeccion } from "./ayudas-filtros";

/**
 * Las secciones de la columna de filtros se abren y se cierran con su título. De fábrica solo Atención y Etiquetas entran abiertas, «Todas» nunca se cierra, y lo
 * que cada persona deja cerrado se recuerda al recargar y al volver (por persona, en el navegador).
 */
test.describe("Secciones de los filtros", () => {
  test("de fábrica solo Atención y Etiquetas entran abiertas; lo que se abre o cierra se recuerda", async ({ app }) => {
    await app.addInitScript(() => window.localStorage.setItem("e2e.filtros-de-fabrica", "1"));
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    for (const t of ["Atención", "Etiquetas"]) await expect(tituloDeSeccion(app, t)).toHaveAttribute("aria-expanded", "true");
    for (const t of ["Canales y números", "Asesores", "Reparto", "Otros"]) await expect(tituloDeSeccion(app, t)).toHaveAttribute("aria-expanded", "false");
    await tituloDeSeccion(app, "Asesores").click();
    await app.reload();
    await abrirFiltros(app);
    await expect(tituloDeSeccion(app, "Asesores")).toHaveAttribute("aria-expanded", "true");
    await expect(tituloDeSeccion(app, "Etiquetas")).toHaveAttribute("aria-expanded", "true");
  });

  test("se cierran y se abren, y «Todas» no tiene título que cerrar", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    // Se mira dentro de la sección Atención: en el celular «Sin responder» también está en la fila de atajos de arriba.
    const sinResponder = seccionDeFiltros(app, "Atención").getByRole("button", { name: /^Sin responder/ });
    await expect(sinResponder).toBeVisible();
    await tituloDeSeccion(app, "Atención").click();
    await expect(tituloDeSeccion(app, "Atención")).toHaveAttribute("aria-expanded", "false");
    await expect(sinResponder).toHaveCount(0);
    await expect(app.getByRole("button", { name: /^Todas/ }).first()).toBeVisible();
    await tituloDeSeccion(app, "Atención").click();
    await expect(sinResponder).toBeVisible();
  });

  test("los números de Atención van en rojo y los de Reparto en negro", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    const fondo = (seccion: string) =>
      seccionDeFiltros(app, seccion)
        .locator("button[aria-pressed] span")
        .filter({ hasText: /^\d+$/ })
        .first()
        .evaluate((e) => getComputedStyle(e).backgroundColor);
    const rojoAtencion = await fondo("Atención");
    const negroReparto = await fondo("Reparto");
    expect(rojoAtencion).not.toBe(negroReparto);
    // Rojo: domina el canal rojo sobre el verde y el azul.
    const [r, g, b] = rojoAtencion.match(/\d+/g)!.map(Number);
    expect(r).toBeGreaterThan(g + 80);
    expect(r).toBeGreaterThan(b + 80);
  });

  test("lo que se deja cerrado se recuerda al recargar", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await tituloDeSeccion(app, "Reparto").click();
    await tituloDeSeccion(app, "Etiquetas").click();
    await app.reload();
    await abrirFiltros(app);
    await expect(tituloDeSeccion(app, "Reparto")).toHaveAttribute("aria-expanded", "false");
    await expect(tituloDeSeccion(app, "Etiquetas")).toHaveAttribute("aria-expanded", "false");
    await expect(tituloDeSeccion(app, "Atención")).toHaveAttribute("aria-expanded", "true");
    // Se deja como estaba para no afectar a otras pruebas.
    await tituloDeSeccion(app, "Reparto").click();
    await tituloDeSeccion(app, "Etiquetas").click();
  });

  test("una sección cerrada con algo marcado dice cuántos hay, y «Quitar» limpia la abierta", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await filasDeSeccion(app, "Etiquetas").nth(1).click();
    await expect(app).toHaveURL(/etiqueta=/);
    await tituloDeSeccion(app, "Etiquetas").click();
    await expect(tituloDeSeccion(app, "Etiquetas")).toContainText("1");
    await tituloDeSeccion(app, "Etiquetas").click();
    await seccionDeFiltros(app, "Etiquetas").getByRole("button", { name: "Quitar" }).click();
    await expect(app).not.toHaveURL(/etiqueta=/);
  });
});
