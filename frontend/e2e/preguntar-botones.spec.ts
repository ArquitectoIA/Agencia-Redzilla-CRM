import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * E2 · Preguntas con botones en los flujos (módulo M8). El paso «Preguntar» lleva el texto, de 1 a 3 botones, el dato del contacto
 * donde se guarda la respuesta y el tiempo límite. Cada botón y «No respondió» son caminos propios. En computador se arma en el
 * lienzo; en celular, en la lista de pasos de U4 (hoja inferior). La API se contesta con un flujo de prueba: aquí se prueba lo
 * que ve y guarda la pantalla; el flujo real contra la base lo prueba `backend/test/preguntas-botones.e2e-spec.ts`.
 */
type Paso = { id: string; position: { x: number; y: number }; data: Record<string, unknown> };
type Union = { id: string; source: string; target: string; sourceHandle?: string | null };
type Guardado = { graph: { nodes: Paso[]; edges: Union[] } };

const flujo = {
  id: "e2e-pregunta", name: "Prueba pregunta", isActive: false, trigger: { type: "MESSAGE_RECEIVED", keywords: [] },
  graph: {
    nodes: [
      { id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } },
      { id: "q", position: { x: 0, y: 150 }, data: { kind: "question", text: "¿Qué te interesa?", buttons: [{ id: "b1", title: "Casas" }, { id: "b2", title: "Apartamentos" }], field: "Interés", timeoutMinutes: 60 } },
      { id: "n", position: { x: -280, y: 300 }, data: { kind: "action", action: "internal_note", text: "Quiere casas" } },
    ],
    edges: [
      { id: "e1", source: "t", target: "q" },
      { id: "e2", source: "q", target: "n", sourceHandle: "btn:b1" },
    ],
  },
  runs: [], runCount: 0, lastRunAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
};

async function abrirFlujo(page: Page) {
  const guardados: Guardado[] = [];
  await page.route("**/api/automations/e2e-pregunta", (route) => {
    if (route.request().method() === "PATCH") guardados.push(route.request().postDataJSON());
    return route.fulfill({ json: flujo });
  });
  await abrir(page, "/automatizaciones/e2e-pregunta");
  return guardados;
}

async function guardar(page: Page, guardados: Guardado[]) {
  const antes = guardados.length;
  await page.getByRole("button", { name: /^Guardar/ }).click();
  await expect.poll(() => guardados.length).toBe(antes + 1);
  return guardados.at(-1)!.graph;
}

const esCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const uniones = (g: { edges: Union[] }) => g.edges.map((e) => `${e.source}>${e.target}:${e.sourceHandle ?? ""}`).sort();

test.describe("Preguntar con botones en el lienzo (computador)", () => {
  test("el paso trae una salida por botón y una para quien no responde", async ({ app }) => {
    test.skip(esCelular(app), "Solo en computador");
    await abrirFlujo(app);
    const tarjeta = app.locator(".react-flow__node").filter({ hasText: "¿Qué te interesa?" });
    await expect(tarjeta).toBeVisible();
    // Un punto de entrada y tres de salida: Casas, Apartamentos y «sin respuesta».
    await expect(tarjeta.locator(".react-flow__handle.source")).toHaveCount(3);
    await expect(tarjeta.locator(".react-flow__handle.target")).toHaveCount(1);
    await expect(tarjeta.getByText("Casas", { exact: true })).toBeVisible();
    await expect(tarjeta.getByText("Apartamentos", { exact: true })).toBeVisible();
    await expect(tarjeta.getByText("SIN RESP.")).toBeVisible();
  });

  test("se agrega desde la paleta, se arma en el panel y se guarda con sus botones, el dato y el tiempo", async ({ app }) => {
    test.skip(esCelular(app), "Solo en computador");
    const guardados = await abrirFlujo(app);
    await app.getByRole("button", { name: "Preguntar con botones" }).click();
    const panel = app.locator("aside").last();
    await panel.getByLabel("Pregunta").fill("¿Cuándo quieres visitarnos?");
    await panel.getByLabel("Botón 1", { exact: true }).fill("Hoy");
    await panel.getByLabel("Botón 2", { exact: true }).fill("Mañana");
    await panel.getByRole("button", { name: "Agregar botón" }).click();
    await panel.getByLabel("Botón 3", { exact: true }).fill("Otro día");
    // Máximo tres botones de WhatsApp.
    await expect(panel.getByRole("button", { name: "Agregar botón" })).toBeDisabled();
    await expect(panel.getByLabel("Botón 1", { exact: true })).toHaveAttribute("maxlength", "20");
    await panel.getByLabel("Guardar la respuesta en").fill("Visita");
    await panel.getByLabel("Esperar la respuesta (minutos)").fill("120");
    const grafo = await guardar(app, guardados);
    const nuevo = grafo.nodes.find((n) => !["t", "q", "n"].includes(n.id))!;
    expect(nuevo.data).toEqual({
      kind: "question",
      text: "¿Cuándo quieres visitarnos?",
      buttons: [{ id: "b1", title: "Hoy" }, { id: "b2", title: "Mañana" }, { id: "b3", title: "Otro día" }],
      field: "Visita",
      timeoutMinutes: 120,
    });
    expect(Number.isFinite(nuevo.position.x) && Number.isFinite(nuevo.position.y)).toBe(true);
    // Entra a continuación del último paso del camino principal (aquí, la pregunta que ya había no tiene salida libre: queda a su lado).
    expect(grafo.edges.some((e) => e.target === nuevo.id)).toBe(true);
  });

  test("quitar un botón quita también el camino que salía de él", async ({ app }) => {
    test.skip(esCelular(app), "Solo en computador");
    const guardados = await abrirFlujo(app);
    await app.locator(".react-flow__node").filter({ hasText: "¿Qué te interesa?" }).click();
    const panel = app.locator("aside").last();
    await panel.getByRole("button", { name: "Quitar el botón 1" }).click();
    const grafo = await guardar(app, guardados);
    expect((grafo.nodes.find((n) => n.id === "q")!.data as { buttons: unknown[] }).buttons).toEqual([{ id: "b2", title: "Apartamentos" }]);
    expect(uniones(grafo)).toEqual(["t>q:"]);
  });
});

test.describe("Preguntar con botones en celular (lista de pasos de U4)", () => {
  test("la lista muestra la pregunta con un camino por botón y uno para «No respondió», sin desplazarse de lado", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    await abrirFlujo(app);
    const lista = app.getByRole("list", { name: "Pasos del flujo" });
    await expect(lista.getByRole("button", { name: /Preguntar.*¿Qué te interesa\?.*Casas \/ Apartamentos/ })).toBeVisible();
    await expect(lista.getByText("BOTÓN «Casas»")).toBeVisible();
    await expect(lista.getByText("BOTÓN «Apartamentos»")).toBeVisible();
    await expect(lista.getByText("NO RESPONDIÓ")).toBeVisible();
    // Casas ya lleva a un paso; los otros dos caminos ofrecen agregar uno.
    await expect(lista.getByRole("button", { name: /Quiere casas/ })).toBeVisible();
    await expect(lista.getByRole("button", { name: "Agregar un paso en este camino" })).toHaveCount(2);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("se agrega en la hoja inferior y se configura en una columna, con campos de 44 px y teclado numérico para el tiempo", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    await app.getByRole("button", { name: "Agregar paso", exact: true }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Preguntar con botones" }).click();
    const hoja = app.getByRole("dialog");
    await expect(hoja.getByLabel("Pregunta")).toBeVisible();
    const ancho = app.viewportSize()!.width;
    for (const campo of [hoja.getByLabel("Botón 1", { exact: true }), hoja.getByLabel("Botón 2", { exact: true }), hoja.getByLabel("Guardar la respuesta en"), hoja.getByLabel("Esperar la respuesta (minutos)")]) {
      const caja = (await campo.boundingBox())!;
      expect(Math.round(caja.height)).toBeGreaterThanOrEqual(44);
      expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
    }
    await expect(hoja.getByLabel("Esperar la respuesta (minutos)")).toHaveAttribute("inputmode", "numeric");
    await hoja.getByLabel("Pregunta").fill("¿Quieres que te llamemos?");
    await hoja.getByLabel("Botón 1", { exact: true }).fill("Sí, llámenme");
    await hoja.getByLabel("Botón 2", { exact: true }).fill("Prefiero escribir");
    await hoja.getByLabel("Guardar la respuesta en").fill("Contacto preferido");
    // Con el teclado abierto el botón principal sigue a la vista.
    const listo = hoja.getByRole("button", { name: "Listo" });
    const caja = (await listo.boundingBox())!;
    expect(caja.y + caja.height).toBeLessThanOrEqual(app.viewportSize()!.height);
    await listo.click();
    await expect(hoja).toHaveCount(0);
    await expect(app.getByRole("list", { name: "Pasos del flujo" }).getByRole("button", { name: /Sí, llámenme \/ Prefiero escribir/ })).toBeVisible();
    const grafo = await guardar(app, guardados);
    const nuevo = grafo.nodes.find((n) => !["t", "q", "n"].includes(n.id))!;
    expect(nuevo.data).toMatchObject({ kind: "question", text: "¿Quieres que te llamemos?", field: "Contacto preferido", timeoutMinutes: 60, buttons: [{ id: "b1", title: "Sí, llámenme" }, { id: "b2", title: "Prefiero escribir" }] });
  });

  test("todo lo que se toca mide al menos 44 px, también dentro de la hoja de la pregunta, y el texto no se corta", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    await abrirFlujo(app);
    await app.getByRole("list", { name: "Pasos del flujo" }).getByRole("button", { name: /¿Qué te interesa\?/ }).click();
    const hoja = app.getByRole("dialog");
    await expect(hoja.getByLabel("Pregunta")).toHaveValue("¿Qué te interesa?");
    for (const boton of await hoja.getByRole("button").all()) {
      if (!(await boton.isVisible())) continue;
      const caja = await boton.boundingBox();
      expect(Math.round(caja?.height ?? 0), `«${(await boton.innerText()) || (await boton.getAttribute("aria-label"))}» mide ${caja?.height}`).toBeGreaterThanOrEqual(44);
    }
    expect(await desplazamientoHorizontal(app)).toBe(0);
    // Tres botones como máximo; el tercero cierra la puerta al cuarto.
    await hoja.getByRole("button", { name: "Agregar botón" }).click();
    await expect(hoja.getByRole("button", { name: "Agregar botón" })).toBeDisabled();
    // Dos botones que dicen lo mismo se avisan, porque WhatsApp no los acepta.
    await hoja.getByLabel("Botón 3", { exact: true }).fill("casas");
    await expect(hoja.getByRole("alert")).toContainText("Dos botones dicen lo mismo");
  });

  test("agrega un paso en el camino «No respondió» y queda unido a esa salida", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    const lista = app.getByRole("list", { name: "Pasos del flujo" });
    await lista.locator("li").filter({ hasText: "NO RESPONDIÓ" }).getByRole("button", { name: "Agregar un paso en este camino" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Nota interna" }).click();
    const hoja = app.getByRole("dialog");
    await hoja.getByRole("textbox").fill("No contestó");
    await hoja.getByRole("button", { name: "Listo" }).click();
    const grafo = await guardar(app, guardados);
    const nuevo = grafo.nodes.find((n) => !["t", "q", "n"].includes(n.id))!;
    expect(grafo.edges).toContainEqual(expect.objectContaining({ source: "q", target: nuevo.id, sourceHandle: "timeout" }));
    expect(grafo.edges).toContainEqual(expect.objectContaining({ source: "q", target: "n", sourceHandle: "btn:b1" }));
  });

  test("quitar la pregunta avisa y deja sus caminos en «Sin unir», sin perder pasos", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    const guardados = await abrirFlujo(app);
    await app.getByRole("list", { name: "Pasos del flujo" }).getByRole("button", { name: /¿Qué te interesa\?/ }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Quitar paso" }).click();
    await expect(app.getByText(/quedaron sin unir/)).toBeVisible();
    await expect(app.getByRole("list", { name: "Pasos sin unir" }).getByRole("button", { name: /Quiere casas/ })).toBeVisible();
    const grafo = await guardar(app, guardados);
    expect(grafo.nodes.map((n) => n.id).sort()).toEqual(["n", "t"]);
  });
});
