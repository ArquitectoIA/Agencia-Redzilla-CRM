import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, elegirVista, opcionDeFiltro, seccionDeFiltros } from "./ayudas-filtros";

/**
 * Filtro por embudos en la columna de filtros (o en el desplegable «Filtrando por»): una sección «Embudos» justo después de
 * «Etiquetas», con varios marcados a la vez. Pasa el chat de quien esté en cualquiera de los marcados; se cruza con las
 * demás secciones y «Todas» lo suelta. Los embudos se simulan para tener varios; se comprueba la dirección y lo que se pide al servidor.
 */
const embudo = (id: string, name: string, position: number, channel: { id: string; type: string; name: string; displayIdentifier: string } | null) => ({
  id,
  name,
  isDefault: position === 0,
  position,
  channelId: channel?.id ?? null,
  channel,
  stages: [],
});
const EMBUDOS = [
  embudo("p-ventas", "Embudo Ventas", 0, { id: "c-ventas", type: "WHATSAPP", name: "WhatsApp Ventas", displayIdentifier: "+57 300 111 2233" }),
  embudo("p-soporte", "Embudo Soporte", 1, { id: "c-soporte", type: "WHATSAPP", name: "WhatsApp Soporte", displayIdentifier: "+57 300 444 5566" }),
  embudo("p-antiguo", "Embudo antiguo", 2, null),
];

async function conEmbudos(page: Page) {
  await page.route(/\/api\/pipeline$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: EMBUDOS }) : route.fallback()));
}
const embudos = (page: Page) => seccionDeFiltros(page, "Embudos");
const pedidasALaLista = (page: Page) => {
  const urls: URL[] = [];
  page.on("request", (r: Request) => {
    const u = new URL(r.url());
    if (r.method() === "GET" && /\/api\/conversations$/.test(u.pathname)) urls.push(u);
  });
  return urls;
};

test.describe("Filtro por embudos", () => {
  test("hay una sección «Embudos» con una fila por embudo, justo después de «Etiquetas»", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await expect(embudos(app).getByRole("button", { name: /Embudo Ventas/ })).toBeVisible();
    await expect(embudos(app).getByRole("button", { name: /Embudo Soporte/ })).toBeVisible();
    await expect(embudos(app).getByRole("button", { name: /Embudo antiguo/ })).toBeVisible();
    const titulos = await app.getByRole("heading", { level: 2 }).allTextContents();
    const i = titulos.indexOf("Etiquetas");
    if (i >= 0) expect(titulos[i + 1]).toBe("Embudos");
    else expect(titulos).toContain("Embudos");
  });

  test("marcar dos embudos los suma: la dirección y el servidor reciben los dos", async ({ app }) => {
    await conEmbudos(app);
    const pedidas = pedidasALaLista(app);
    await abrir(app, "/bandeja?vista=todas");
    await (await opcionDeFiltro(app, "Embudos", /Embudo Ventas/)).click();
    await (await opcionDeFiltro(app, "Embudos", /Embudo antiguo/)).click();
    await expect(app).toHaveURL(/embudo=p-ventas%2Cp-antiguo/);
    await expect.poll(() => pedidas.some((u) => u.searchParams.get("pipelineId") === "p-ventas,p-antiguo")).toBe(true);
    await expect(embudos(app).getByRole("button", { name: /Embudo Ventas/ })).toHaveAttribute("aria-pressed", "true");
    await expect(embudos(app).getByRole("button", { name: /Embudo Soporte/ })).toHaveAttribute("aria-pressed", "false");
  });

  test("desmarcar uno deja el otro; desmarcar el último quita el filtro", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas&embudo=p-ventas%2Cp-soporte");
    await (await opcionDeFiltro(app, "Embudos", /Embudo Soporte/)).click();
    await expect(app).toHaveURL(/embudo=p-ventas(&|$)/);
    await (await opcionDeFiltro(app, "Embudos", /Embudo Ventas/)).click();
    await expect(app).not.toHaveURL(/embudo=/);
  });

  test("se combina con canales y etiquetas, «Quitar» solo limpia esta sección y «Todas» suelta todo", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas");
    await (await opcionDeFiltro(app, "Embudos", /Embudo Soporte/)).click();
    await (await opcionDeFiltro(app, "Asesores", /./)).first().click();
    await expect(app).toHaveURL(/embudo=p-soporte/);
    await expect(app).toHaveURL(/responsable=/);
    await embudos(app).getByRole("button", { name: "Quitar" }).click();
    await expect(app).not.toHaveURL(/embudo=/);
    await expect(app).toHaveURL(/responsable=/);
    await (await opcionDeFiltro(app, "Embudos", /Embudo Ventas/)).click();
    await elegirVista(app, /^Todas/);
    await expect(app).not.toHaveURL(/embudo=|responsable=/);
  });

  test("un enlace con embudos ya los deja marcados al abrir", async ({ app }) => {
    await conEmbudos(app);
    await abrir(app, "/bandeja?vista=todas&embudo=p-soporte%2Cp-antiguo");
    await abrirFiltros(app);
    await expect(embudos(app).getByRole("button", { name: /Embudo Soporte/ })).toHaveAttribute("aria-pressed", "true");
    await expect(embudos(app).getByRole("button", { name: /Embudo antiguo/ })).toHaveAttribute("aria-pressed", "true");
    await expect(embudos(app).getByRole("button", { name: /Embudo Ventas/ })).toHaveAttribute("aria-pressed", "false");
  });

  test("sin embudos creados, la sección no sale", async ({ app }) => {
    await app.route(/\/api\/pipeline$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: [] }) : route.fallback()));
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await expect(embudos(app)).toHaveCount(0);
  });
});
