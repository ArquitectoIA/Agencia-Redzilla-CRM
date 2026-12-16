import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * U4 · Flujos en celular (módulo M8). En celular el flujo se ve como lista de pasos y cada paso se edita en una hoja
 * inferior; en computador sigue el lienzo. El flujo de prueba es un grafo con una condición, un camino «no» vacío y un
 * paso suelto, que la lista no puede perder ni reconectar.
 */
type Paso = { id: string; position: { x: number; y: number }; data: Record<string, unknown> };
type Union = { id: string; source: string; target: string; sourceHandle?: string | null };
type Guardado = { graph: { nodes: Paso[]; edges: Union[] } };

const flujo = {
  id: "e2e-lista", name: "Prueba lista", isActive: false, trigger: { type: "MESSAGE_RECEIVED", keywords: [] },
  graph: {
    nodes: [
      { id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } },
      { id: "c", position: { x: 0, y: 150 }, data: { kind: "condition", field: "message_contains", value: "precio" } },
      { id: "a", position: { x: -140, y: 300 }, data: { kind: "action", action: "send_message", text: "Te cuento el precio" } },
      { id: "w", position: { x: -140, y: 450 }, data: { kind: "wait", minutes: 30 } },
      { id: "s", position: { x: 400, y: 150 }, data: { kind: "action", action: "internal_note", text: "Paso suelto" } },
    ],
    edges: [
      { id: "e1", source: "t", target: "c" },
      { id: "e2", source: "c", target: "a", sourceHandle: "yes" },
      { id: "e3", source: "a", target: "w" },
    ],
  },
  runs: [], runCount: 0, lastRunAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
};

async function abrirFlujo(page: Page) {
  const guardados: Guardado[] = [];
  await page.route("**/api/automations/e2e-lista", (route) => {
    if (route.request().method() === "PATCH") guardados.push(route.request().postDataJSON());
    return route.fulfill({ json: flujo });
  });
  await abrir(page, "/automatizaciones/e2e-lista");
  return guardados;
}

async function guardar(page: Page, guardados: Guardado[]) {
  const antes = guardados.length;
  await page.getByRole("button", { name: /^Guardar/ }).click();
  await expect.poll(() => guardados.length).toBe(antes + 1);
  return guardados.at(-1)!.graph;
}

const esCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

test.describe("Flujos en celular (U4)", () => {
  test("en computador sigue el lienzo con su paleta y sin la lista", async ({ app }) => {
    test.skip(esCelular(app), "Solo en computador");
    await abrirFlujo(app);
    await expect(app.locator(".react-flow")).toBeVisible();
    await expect(app.getByRole("button", { name: "Condición", exact: true })).toBeVisible();
    await expect(app.getByRole("list", { name: "Pasos del flujo" })).toHaveCount(0);
  });

  test("muestra el flujo como lista de pasos, con los caminos sí y no y los pasos sueltos aparte", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    await abrirFlujo(app);
    const pasos = app.getByRole("list", { name: "Pasos del flujo" }).getByRole("button");
    await expect(pasos.filter({ hasText: "Disparador" })).toBeVisible();
    await expect(pasos.filter({ hasText: "Condición" })).toBeVisible();
    await expect(pasos.filter({ hasText: "Te cuento el precio" })).toBeVisible();
    await expect(pasos.filter({ hasText: "30 minutos" })).toBeVisible();
    // El camino «no» no lleva a nada todavía: ofrece agregar uno.
    await expect(app.getByRole("button", { name: "Agregar un paso en este camino" })).toBeVisible();
    // El paso suelto se ve aparte y avisa que el flujo no lo ejecuta.
    await expect(app.getByRole("heading", { name: "Sin unir" })).toBeVisible();
    await expect(app.getByRole("list", { name: "Pasos sin unir" }).getByRole("button", { name: /Paso suelto/ })).toBeVisible();
    // Dice con claridad qué solo se hace en computador.
    await expect(app.getByText(/para mover pasos de lugar o unir caminos a mano, abre este flujo en un computador/)).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("todo lo que se toca mide al menos 44 px de alto y nada se corta", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    await abrirFlujo(app);
    for (const boton of await app.getByRole("main").getByRole("button").all()) {
      if (!(await boton.isVisible())) continue;
      const caja = await boton.boundingBox();
      expect(caja?.height ?? 0, `«${(await boton.innerText()) || (await boton.getAttribute("aria-label"))}» mide ${caja?.height}`).toBeGreaterThanOrEqual(44);
    }
    for (const t of await app.getByRole("main").getByRole("list", { name: "Pasos del flujo" }).locator("button span.break-words").all()) {
      expect(await t.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    }
  });

  test("cada paso se abre y se edita en una hoja inferior, y lo editado se guarda sin perder lo suelto", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    await app.getByText("Te cuento el precio").click();
    const hoja = app.getByRole("dialog");
    await expect(hoja).toBeVisible();
    // Sube desde abajo, a todo el ancho, sin tapar el botón principal.
    const caja = (await hoja.boundingBox())!;
    const ancho = app.viewportSize()!.width;
    expect(caja.x).toBeLessThanOrEqual(0.5);
    expect(caja.width).toBeGreaterThanOrEqual(ancho - 1);
    expect(caja.y + caja.height).toBeGreaterThanOrEqual(app.viewportSize()!.height - 1);
    const texto = hoja.getByRole("textbox");
    await texto.fill("Hola, el precio es 50 000");
    await hoja.getByRole("button", { name: "Listo" }).click();
    await expect(hoja).toHaveCount(0);
    await expect(app.getByText("Enviar mensaje: Hola, el precio es 50 000")).toBeVisible();
    const grafo = await guardar(app, guardados);
    expect(grafo.nodes.find((n) => n.id === "a")?.data).toMatchObject({ text: "Hola, el precio es 50 000" });
    expect(grafo.nodes.map((n) => n.id).sort()).toEqual(["a", "c", "s", "t", "w"]);
    expect(grafo.edges.map((e) => `${e.source}>${e.target}:${e.sourceHandle ?? ""}`).sort()).toEqual(["a>w:", "c>a:yes", "t>c:"]);
  });

  test("la hoja se cierra con el botón Cerrar", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    await abrirFlujo(app);
    await app.getByText("30 minutos").click();
    const hoja = app.getByRole("dialog");
    await expect(hoja.getByRole("spinbutton")).toHaveAttribute("inputmode", "numeric");
    const cerrar = hoja.getByRole("button", { name: "Cerrar" });
    expect((await cerrar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await cerrar.click();
    await expect(hoja).toHaveCount(0);
  });

  test("agrega un paso en el camino «no» de la condición, con una posición para el lienzo", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    await app.getByRole("button", { name: "Agregar un paso en este camino" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Nota interna" }).click();
    // Queda elegido para editarlo.
    const hoja = app.getByRole("dialog");
    await hoja.getByRole("textbox").fill("No hay precio");
    await hoja.getByRole("button", { name: "Listo" }).click();
    await expect(app.getByText("Nota interna: No hay precio")).toBeVisible();
    const grafo = await guardar(app, guardados);
    const nuevo = grafo.nodes.find((n) => !["t", "c", "a", "w", "s"].includes(n.id))!;
    expect(nuevo.data).toMatchObject({ kind: "action", action: "internal_note", text: "No hay precio" });
    expect(Number.isFinite(nuevo.position.x) && Number.isFinite(nuevo.position.y)).toBe(true);
    expect(nuevo.position.y).toBeGreaterThan(450);
    expect(grafo.edges).toContainEqual(expect.objectContaining({ source: "c", target: nuevo.id, sourceHandle: "no" }));
    expect(grafo.edges).toContainEqual(expect.objectContaining({ source: "c", target: "a", sourceHandle: "yes" }));
    expect(grafo.nodes.find((n) => n.id === "s")).toBeTruthy();
  });

  test("agrega un paso en el medio eligiendo dónde va y no corta el flujo", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    await app.getByRole("button", { name: "Agregar paso", exact: true }).click();
    const hoja = app.getByRole("dialog");
    await hoja.getByRole("combobox").selectOption({ label: "Después de «Enviar mensaje: Te cuento el precio»" });
    await hoja.getByRole("button", { name: "Poner etiqueta" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Listo" }).click();
    const grafo = await guardar(app, guardados);
    const nuevo = grafo.nodes.find((n) => !["t", "c", "a", "w", "s"].includes(n.id))!;
    expect(grafo.edges.map((e) => `${e.source}>${e.target}:${e.sourceHandle ?? ""}`).sort()).toEqual([`${nuevo.id}>w:`, `a>${nuevo.id}:`, "c>a:yes", "t>c:"].sort());
  });

  test("quitar un paso del medio vuelve a unir el anterior con el siguiente", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    await app.getByText("Te cuento el precio").click();
    await app.getByRole("dialog").getByRole("button", { name: "Quitar paso" }).click();
    await expect(app.getByRole("dialog")).toHaveCount(0);
    await expect(app.getByText("Te cuento el precio")).toHaveCount(0);
    const grafo = await guardar(app, guardados);
    expect(grafo.edges.map((e) => `${e.source}>${e.target}:${e.sourceHandle ?? ""}`).sort()).toEqual(["c>w:yes", "t>c:"]);
    expect(grafo.nodes.map((n) => n.id).sort()).toEqual(["c", "s", "t", "w"]);
  });

  test("quitar una condición avisa y deja sus pasos en «Sin unir», sin perderlos", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    await app.getByRole("list", { name: "Pasos del flujo" }).getByRole("button", { name: /Condición/ }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Quitar paso" }).click();
    await expect(app.getByText(/quedaron sin unir/)).toBeVisible();
    await expect(app.getByRole("list", { name: "Pasos sin unir" }).getByRole("button", { name: /Te cuento el precio/ })).toBeVisible();
    const grafo = await guardar(app, guardados);
    expect(grafo.nodes.map((n) => n.id).sort()).toEqual(["a", "s", "t", "w"]);
    expect(grafo.edges.map((e) => `${e.source}>${e.target}`)).toEqual(["a>w"]);
  });
});
