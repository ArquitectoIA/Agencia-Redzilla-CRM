import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, elegirVista, opcionDeFiltro, seccionDeFiltros } from "./ayudas-filtros";

/**
 * Filtro por etapas de los embudos en la columna de filtros (o en el desplegable «Filtrando por»): una sección «Etapas» justo
 * después de «Etiquetas», con varias marcadas a la vez y agrupadas bajo el nombre de su embudo. Pasa el chat de quien esté en
 * cualquiera de las marcadas; se cruza con las demás secciones y «Todas» la suelta. Los embudos se simulan para tener varios.
 */
const etapa = (pipelineId: string, id: string, name: string, position: number, color: string | null) => ({
  id,
  pipelineId,
  name,
  position,
  probability: 10,
  staleDays: 7,
  kind: "OPEN",
  isQualified: false,
  color,
});
const embudo = (id: string, name: string, position: number, stages: ReturnType<typeof etapa>[]) => ({ id, name, isDefault: position === 0, position, channelId: null, channel: null, stages });
const EMBUDOS = [
  embudo("p-ventas", "Embudo Ventas", 0, [etapa("p-ventas", "s-nuevo", "Nuevo", 0, "#3b82f6"), etapa("p-ventas", "s-propuesta", "Propuesta", 1, "#f59e0b"), etapa("p-ventas", "s-ganado", "Ganado", 2, "#22c55e")]),
  embudo("p-soporte", "Embudo Soporte", 1, [etapa("p-soporte", "s-abierto", "Abierto", 0, null), etapa("p-soporte", "s-resuelto", "Resuelto", 1, "#22c55e")]),
];

async function conEmbudos(page: Page, lista = EMBUDOS) {
  await page.route(/\/api\/pipeline$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: lista }) : route.fallback()));
}
const etapas = (page: Page) => seccionDeFiltros(page, "Etapas");
const pedidasALaLista = (page: Page) => {
  const urls: URL[] = [];
  page.on("request", (r: Request) => {
    const u = new URL(r.url());
    if (r.method() === "GET" && /\/api\/conversations$/.test(u.pathname)) urls.push(u);
  });
  return urls;
};

test.describe("Filtro por etapas de los embudos", () => {
  test("hay una sección «Etapas» después de «Etiquetas» (y ya no hay «Embudos»), con las etapas bajo el nombre de su embudo y en su orden", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    const titulos = await app.getByRole("heading", { level: 2 }).allTextContents();
    if (titulos.includes("Etiquetas")) expect(titulos.indexOf("Etapas")).toBe(titulos.indexOf("Etiquetas") + 1);
    expect(titulos).not.toContain("Embudos");
    await expect(etapas(app).getByRole("group", { name: "Embudo Ventas" })).toBeVisible();
    await expect(etapas(app).getByRole("group", { name: "Embudo Soporte" })).toBeVisible();
    await expect(etapas(app).getByRole("group", { name: "Embudo Ventas" }).getByRole("button")).toHaveText(["Nuevo", "Propuesta", "Ganado"]);
    await expect(etapas(app).getByRole("group", { name: "Embudo Soporte" }).getByRole("button")).toHaveText(["Abierto", "Resuelto"]);
  });

  test("con un solo embudo las etapas salen sin nombre de grupo", async ({ app }) => {
    await conEmbudos(app, [EMBUDOS[0]!]);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await expect(etapas(app).getByRole("button", { name: "Propuesta" })).toBeVisible();
    await expect(etapas(app).getByText("Embudo Ventas", { exact: true })).toHaveCount(0);
  });

  test("marcar dos etapas, de embudos distintos, las suma: la dirección y el servidor reciben las dos", async ({ app }) => {
    await conEmbudos(app);
    const pedidas = pedidasALaLista(app);
    await abrir(app, "/bandeja?vista=todas");
    await (await opcionDeFiltro(app, "Etapas", "Propuesta")).click();
    await (await opcionDeFiltro(app, "Etapas", "Abierto")).click();
    await expect(app).toHaveURL(/etapa=s-propuesta%2Cs-abierto/);
    await expect.poll(() => pedidas.some((u) => u.searchParams.get("stageId") === "s-propuesta,s-abierto")).toBe(true);
    await expect(etapas(app).getByRole("button", { name: "Propuesta" })).toHaveAttribute("aria-pressed", "true");
    await expect(etapas(app).getByRole("button", { name: "Nuevo" })).toHaveAttribute("aria-pressed", "false");
  });

  test("desmarcar una deja la otra; desmarcar la última quita el filtro", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas&etapa=s-nuevo%2Cs-resuelto");
    await (await opcionDeFiltro(app, "Etapas", "Resuelto")).click();
    await expect(app).toHaveURL(/etapa=s-nuevo(&|$)/);
    await (await opcionDeFiltro(app, "Etapas", "Nuevo")).click();
    await expect(app).not.toHaveURL(/etapa=/);
  });

  test("se combina con asesores; «Quitar» solo limpia esta sección y «Todas» suelta todo", async ({ app }) => {
    await conEmbudos(app);
    const pedidas = pedidasALaLista(app);
    await abrir(app, "/bandeja?vista=todas");
    await (await opcionDeFiltro(app, "Asesores", /./)).first().click();
    await (await opcionDeFiltro(app, "Etapas", "Propuesta")).click();
    await expect(app).toHaveURL(/responsable=/);
    await expect(app).toHaveURL(/etapa=s-propuesta/);
    await expect.poll(() => pedidas.some((u) => !!u.searchParams.get("assigneeId") && u.searchParams.get("stageId") === "s-propuesta")).toBe(true);
    await etapas(app).getByRole("button", { name: "Quitar" }).click();
    await expect(app).not.toHaveURL(/etapa=/);
    await expect(app).toHaveURL(/responsable=/);
    await (await opcionDeFiltro(app, "Etapas", "Nuevo")).click();
    await elegirVista(app, /^Todas/);
    await expect(app).not.toHaveURL(/responsable=|etapa=/);
  });

  test("marcar varias etapas seguidas, sin pausa, no pierde ninguna", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await etapas(app).getByRole("button", { name: "Nuevo" }).click();
    await etapas(app).getByRole("button", { name: "Propuesta" }).click();
    await etapas(app).getByRole("button", { name: "Abierto" }).click();
    await expect(app).toHaveURL(/etapa=s-nuevo%2Cs-propuesta%2Cs-abierto/);
  });

  test("un enlace con etapas ya las deja marcadas al abrir", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas&etapa=s-ganado%2Cs-abierto");
    await abrirFiltros(app);
    await expect(etapas(app).getByRole("button", { name: "Ganado" })).toHaveAttribute("aria-pressed", "true");
    await expect(etapas(app).getByRole("button", { name: "Abierto" })).toHaveAttribute("aria-pressed", "true");
    await expect(etapas(app).getByRole("button", { name: "Nuevo" })).toHaveAttribute("aria-pressed", "false");
  });

  test("sin embudos con etapas, la sección no sale", async ({ app }) => {
    await conEmbudos(app, []);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await expect(etapas(app)).toHaveCount(0);
  });
});
