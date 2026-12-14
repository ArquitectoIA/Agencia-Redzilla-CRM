import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/** Hoja de vida: el paso a paso sigue el embudo del contacto, y las etiquetas van separadas por quién las puso. */
test.describe("Hoja de vida", () => {
  test("muestra el embudo del contacto, sus etiquetas arriba y sus datos de contacto", async ({ app }) => {
    await abrir(app, "/contactos");
    await expect(app.locator("tbody tr").first()).toBeVisible();
    await app.getByPlaceholder(/Buscar por nombre/).fill("Laura Gómez");
    await app.locator("tbody tr", { hasText: "Laura Gómez" }).first().locator("td").nth(1).click();
    const hoja = app.getByRole("dialog", { name: "Hoja de vida del contacto" });

    const etapas = hoja.getByRole("list", { name: /^Etapas de / });
    await expect(etapas).toBeVisible();
    await expect(etapas.locator('[aria-current="step"]')).toHaveCount(1); // la etapa actual del embudo
    await expect(hoja.getByText("Contacto e identificadores")).toBeVisible();
    await expect(hoja.getByRole("button", { name: "Agregar etiqueta" })).toBeVisible(); // las etiquetas, arriba, junto al nombre

    // Tres pestañas: lo importante a la vista y lo demás a un clic.
    await expect(hoja.getByText("Resumen del cliente")).toBeVisible();
    const pestanas = hoja.getByRole("tablist", { name: "Secciones de la hoja de vida" });
    await expect(pestanas.getByRole("tab", { name: /Resumen/ })).toHaveAttribute("aria-selected", "true");
    await expect(hoja.getByRole("heading", { name: "Seguimientos" })).toHaveCount(0);
    await pestanas.getByRole("tab", { name: /Actividad/ }).click();
    await expect(hoja.getByRole("heading", { name: "Seguimientos" })).toBeVisible();
    await expect(hoja.getByText("Línea de tiempo")).toBeVisible();
    await expect(hoja.getByRole("heading", { name: "Mensajes destacados" })).toBeVisible();
    await expect(hoja.getByRole("heading", { name: "Llamadas" })).toBeVisible();
    await pestanas.getByRole("tab", { name: /Archivos/ }).click();
    // Lo compartido en los chats, separado por tipo (sin nada compartido, un aviso).
    await expect(hoja.getByText("Todavía no se han compartido archivos ni enlaces").or(hoja.getByRole("heading", { name: /Fotos|Videos|Audios|Documentos y archivos|Enlaces/ }).first())).toBeVisible();
  });
});

/** Ids de la demo que la prueba necesita para abrir la ficha como página (en celular es así como se ve). */
async function idDe(app: Page, nombre: string): Promise<string> {
  const { accessToken, user } = JSON.parse(sesionDe("gerente")) as { accessToken: string; user: { accounts: { id: string }[] } };
  const res = await app.request.get(`/api/contacts?search=${encodeURIComponent(nombre)}`, { headers: { authorization: `Bearer ${accessToken}`, "x-account-id": user.accounts[0].id } });
  const { items } = (await res.json()) as { items: { id: string }[] };
  return items[0].id;
}

const ETAPAS = ["Nuevo", "Calificado", "Propuesta", "Proceso de cierre", "Ganado"];

/** U11: en celular la ficha escribe solo la etapa actual; las demás son círculos numerados. */
test.describe("Hoja de vida · etapas en celular", () => {
  test.beforeEach(async ({ app }) => {
    await app.setViewportSize({ width: 375, height: 812 });
  });

  async function abrirFicha(app: Page) {
    await abrir(app, `/contactos/${await idDe(app, "Laura Gómez")}`);
    const etapas = app.getByRole("list", { name: /^Etapas de / }).first();
    await expect(etapas).toBeVisible();
    return etapas;
  }

  test("escribe solo la etapa actual, con círculos de 44 px y sin desplazar de lado", async ({ app }) => {
    const etapas = await abrirFicha(app);
    for (const nombre of ETAPAS) await expect(etapas.getByText(nombre, { exact: true })).toBeHidden();
    await expect(app.getByTestId("etapa-actual")).toContainText("Propuesta");
    await expect(app.getByTestId("etapa-actual")).toContainText("Lleva");

    const circulos = etapas.getByRole("button");
    await expect(circulos).toHaveCount(ETAPAS.length);
    await expect(circulos.nth(1)).toHaveAttribute("title", "Calificado");
    for (const circulo of await circulos.all()) {
      const caja = (await circulo.boundingBox())!;
      expect(caja.width).toBeGreaterThanOrEqual(44);
      expect(caja.height).toBeGreaterThanOrEqual(44);
    }
    expect(await etapas.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("en computador sigue escribiendo todas las etapas", async ({ app }) => {
    await app.setViewportSize({ width: 1366, height: 768 });
    const etapas = await abrirFicha(app);
    for (const nombre of ETAPAS) await expect(etapas.getByText(nombre, { exact: true })).toBeVisible();
    await expect(app.getByTestId("etapa-actual")).toBeHidden();
  });

  test("en el panel del embudo en computador, con el chat abierto, se siguen leyendo los nombres", async ({ app }) => {
    await app.setViewportSize({ width: 1366, height: 768 });
    await abrir(app, "/pipeline?q=Laura");
    await app.locator("[data-card]", { hasText: "Laura Gómez" }).locator("[data-card-cuerpo], .font-display, .tabular").first().click();
    const panel = app.locator("[data-panel-ficha]");
    await panel.getByRole("button", { name: "Chat", exact: true }).click();
    await expect(app.locator("[data-panel-chat]")).toBeVisible();
    for (const nombre of ETAPAS) await expect(panel.getByRole("list", { name: /^Etapas de / }).getByText(nombre, { exact: true })).toBeVisible();
    await expect(panel.getByTestId("etapa-actual")).toBeHidden();
  });

  test("al tocar un círculo mueve al cliente y dice a qué etapa", async ({ app }) => {
    const etapas = await abrirFicha(app);
    await etapas.getByRole("button", { name: "Calificado" }).click();
    await expect(app.getByText("Movido a Calificado")).toBeVisible();
    await expect(app.getByTestId("etapa-actual")).toContainText("Calificado");
    // Se deja como estaba: otras pruebas cuentan con Laura en «Propuesta».
    await etapas.getByRole("button", { name: "Propuesta" }).click();
    await expect(app.getByTestId("etapa-actual")).toContainText("Propuesta");
  });

  test("la ventana de venta ganada sube desde abajo y sus botones miden 44 px", async ({ app }) => {
    const etapas = await abrirFicha(app);
    await etapas.getByRole("button", { name: "Ganado" }).click();
    const ventana = app.getByRole("dialog", { name: /Venta ganada/ });
    await expect(ventana).toBeVisible();
    await expect.poll(async () => Math.round(((await ventana.boundingBox())?.y ?? 0) + ((await ventana.boundingBox())?.height ?? 0))).toBe(812);
    for (const boton of await ventana.getByRole("button").all()) expect((await boton.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await ventana.getByRole("button", { name: "Cancelar" }).click();
  });

  test("cliente perdido en un embudo y en otro a la vez: cada uno con su nombre", async ({ app }) => {
    // Se arma sobre la respuesta real para no cambiar la base de demostración.
    const id = await idDe(app, "Laura Gómez");
    await app.route(`**/api/contacts/${id}`, async (route) => {
      const res = await route.fetch();
      const ficha = await res.json();
      const [primera] = ficha.opportunities;
      const perdida = { id: "etapa-perdida", pipelineId: "otro", name: "Perdido", position: 9, probability: 0, staleDays: 3, kind: "LOST", isQualified: false, color: null };
      ficha.opportunities = [primera, { ...primera, id: "otra-oportunidad", pipelineId: "otro", stageId: perdida.id, stage: perdida, lostReason: "Precio" }];
      await route.fulfill({ response: res, json: ficha });
    });
    await app.route(/\/api\/pipeline$/, async (route) => {
      const res = await route.fetch();
      const embudos = await res.json();
      const otro = { ...embudos[0], id: "otro", name: "Posventa", stages: [...embudos[0].stages.filter((s: { kind: string }) => s.kind !== "LOST"), { ...embudos[0].stages[0], id: "etapa-perdida", name: "Perdido", position: 9, kind: "LOST" }] };
      await route.fulfill({ response: res, json: [...embudos, otro] });
    });
    await abrirFicha(app);
    const posventa = app.getByRole("list", { name: "Etapas de Posventa" });
    await expect(posventa).toBeVisible();
    await expect(posventa.locator('[aria-current="step"]')).toHaveCount(0);
    await expect(app.getByText("Posventa", { exact: true })).toBeVisible();
    await expect(app.getByText(/Cliente perdido/)).toContainText("Precio");
    await expect(app.getByTestId("etapa-actual")).toHaveCount(1); // solo el embudo vivo tiene etapa actual
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("sin embudo también escribe solo la etapa actual", async ({ app }) => {
    const id = await idDe(app, "Laura Gómez");
    await app.route(`**/api/contacts/${id}`, async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: { ...(await res.json()), opportunities: [] } });
    });
    await abrir(app, `/contactos/${id}`);
    const etapas = app.getByRole("list", { name: "Etapa del cliente" });
    await expect(etapas).toBeVisible();
    for (const nombre of ["Nuevo", "Interesado", "Cliente"]) await expect(etapas.getByText(nombre, { exact: true })).toBeHidden();
    await expect(app.getByTestId("etapa-actual")).toContainText("Interesado");
  });
});
