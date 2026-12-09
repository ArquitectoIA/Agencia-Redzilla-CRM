import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Menú «Filtros» de la bandeja: canales y números, y asesores, con varios marcados a la vez. Dentro de cada grupo pasa el
 * chat que cumpla cualquiera de los marcados; los dos grupos se cruzan. Ya no tiene filtro de etiquetas (viven en el panel
 * «Filtrando por»). Los canales se simulan para tener varios; lo que se comprueba es la dirección y lo que se pide al servidor.
 */
const canal = (id: string, type: string, name: string, displayIdentifier: string) => ({
  id,
  type,
  name,
  externalId: id,
  displayIdentifier,
  status: "CONNECTED",
  settings: {},
  lastMessageAt: null,
  hasCredentials: true,
  hasServiceWindow: true,
});
const CANALES = [canal("c-ventas", "WHATSAPP", "WhatsApp Ventas", "+57 300 111 2233"), canal("c-soporte", "WHATSAPP", "WhatsApp Soporte", "+57 300 444 5566"), canal("c-insta", "INSTAGRAM", "Instagram", "@redzilla")];

async function conCanales(page: Page) {
  await page.route(/\/api\/channels$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: CANALES }) : route.fallback()));
}
const menu = (page: Page) => page.getByRole("dialog", { name: "Filtros de la bandeja" });
const abrirMenu = async (page: Page) => {
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await expect(menu(page)).toBeVisible();
};
const pedidasALaLista = (page: Page) => {
  const urls: URL[] = [];
  page.on("request", (r: Request) => {
    const u = new URL(r.url());
    if (r.method() === "GET" && /\/api\/conversations$/.test(u.pathname)) urls.push(u);
  });
  return urls;
};

test.describe("Menú de filtros: canales y asesores", () => {
  test("lista canales con su número y asesores, con casillas, y ya no ofrece etiquetas", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app);
    const m = menu(app);
    await expect(m.getByRole("checkbox", { name: "WhatsApp Ventas +57 300 111 2233" })).toBeVisible();
    await expect(m.getByRole("checkbox", { name: "WhatsApp Soporte +57 300 444 5566" })).toBeVisible();
    await expect(m.getByRole("checkbox", { name: "Instagram @redzilla" })).toBeVisible();
    await expect(m.getByRole("region", { name: "Asesores" }).getByRole("checkbox").first()).toBeVisible();
    await expect(m.getByText(/Cualquier etiqueta/i)).toHaveCount(0);
    await expect(m.getByRole("combobox")).toHaveCount(0);
  });

  test("marcar dos canales los suma: la dirección y el servidor reciben los dos", async ({ app }) => {
    await conCanales(app);
    const pedidas = pedidasALaLista(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app);
    await menu(app).getByRole("checkbox", { name: /WhatsApp Ventas/ }).click();
    await menu(app).getByRole("checkbox", { name: /Instagram/ }).click();
    await expect(app).toHaveURL(/canal=c-ventas%2Cc-insta/);
    await expect.poll(() => pedidas.some((u) => u.searchParams.get("channelId") === "c-ventas,c-insta")).toBe(true);
    await expect(menu(app).getByRole("checkbox", { name: /WhatsApp Ventas/ })).toHaveAttribute("aria-checked", "true");
    await expect(menu(app).getByRole("checkbox", { name: /Soporte/ })).toHaveAttribute("aria-checked", "false");
    // El botón avisa cuántos hay marcados.
    await expect(app.getByRole("button", { name: "Filtros", exact: true })).toContainText("2");
  });

  test("desmarcar uno deja el otro; desmarcar el último quita el filtro", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas&canal=c-ventas%2Cc-insta");
    await abrirMenu(app);
    await menu(app).getByRole("checkbox", { name: /Instagram/ }).click();
    await expect(app).toHaveURL(/canal=c-ventas(&|$)/);
    await menu(app).getByRole("checkbox", { name: /WhatsApp Ventas/ }).click();
    await expect(app).not.toHaveURL(/canal=/);
  });

  test("canales y asesores se combinan, y «Limpiar filtros» quita los dos", async ({ app }) => {
    await conCanales(app);
    const pedidas = pedidasALaLista(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app);
    await menu(app).getByRole("checkbox", { name: /WhatsApp Soporte/ }).click();
    const asesor = menu(app).getByRole("region", { name: "Asesores" }).getByRole("checkbox").first();
    await asesor.click();
    await expect(app).toHaveURL(/canal=c-soporte/);
    await expect(app).toHaveURL(/responsable=/);
    await expect.poll(() => pedidas.some((u) => u.searchParams.get("channelId") === "c-soporte" && !!u.searchParams.get("assigneeId"))).toBe(true);
    await menu(app).getByRole("button", { name: "Limpiar filtros" }).click();
    await expect(app).not.toHaveURL(/canal=|responsable=/);
    await expect(menu(app).getByRole("button", { name: "Limpiar filtros" })).toHaveCount(0);
  });

  test("marcar varias casillas seguidas, sin pausa, no pierde ninguna", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirMenu(app);
    // Tres canales y un asesor, uno tras otro sin esperar a que la pantalla se repinte.
    await menu(app).getByRole("checkbox", { name: /WhatsApp Ventas/ }).click();
    await menu(app).getByRole("checkbox", { name: /WhatsApp Soporte/ }).click();
    await menu(app).getByRole("checkbox", { name: /Instagram/ }).click();
    await menu(app).getByRole("region", { name: "Asesores" }).getByRole("checkbox").first().click();
    await expect(app).toHaveURL(/canal=c-ventas%2Cc-soporte%2Cc-insta/);
    await expect(app).toHaveURL(/responsable=/);
    await expect(app.getByRole("button", { name: "Filtros", exact: true })).toContainText("4");
  });

  test("«Quitar» de un grupo solo limpia ese grupo", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas&canal=c-ventas%2Cc-soporte");
    await abrirMenu(app);
    const asesor = menu(app).getByRole("region", { name: "Asesores" }).getByRole("checkbox").first();
    await asesor.click();
    await expect(app).toHaveURL(/responsable=/);
    await menu(app).getByRole("region", { name: "Canales y números" }).getByRole("button", { name: "Quitar" }).click();
    await expect(app).not.toHaveURL(/canal=/);
    await expect(app).toHaveURL(/responsable=/);
  });

  test("un enlace con varios canales ya marca las casillas al abrir", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas&canal=c-soporte%2Cc-insta");
    await abrirMenu(app);
    await expect(menu(app).getByRole("checkbox", { name: /Soporte/ })).toHaveAttribute("aria-checked", "true");
    await expect(menu(app).getByRole("checkbox", { name: /Instagram/ })).toHaveAttribute("aria-checked", "true");
    await expect(menu(app).getByRole("checkbox", { name: /WhatsApp Ventas/ })).toHaveAttribute("aria-checked", "false");
  });
});

test.describe("Menú de filtros con rol de asesor", () => {
  test.use({ rol: "asesor" });

  test("el asesor filtra por canal pero no ve el grupo de asesores", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja");
    await abrirMenu(app);
    await expect(menu(app).getByRole("region", { name: "Canales y números" })).toBeVisible();
    await expect(menu(app).getByRole("region", { name: "Asesores" })).toHaveCount(0);
  });
});

test.describe("Botón para elegir varios chats", () => {
  test("se entiende solo: dice «Elegir», cambia a «Listo» y las casillas se ven grandes", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const boton = app.getByRole("button", { name: "Elegir varios chats" });
    await expect(boton).toContainText("Elegir");
    await boton.click();
    await expect(boton).toContainText("Listo");
    await expect(boton).toHaveAttribute("aria-pressed", "true");
    const casilla = app.getByRole("checkbox").first();
    await expect(casilla).toBeVisible();
    const caja = (await casilla.boundingBox())!;
    expect(caja.width).toBeGreaterThanOrEqual(24);
    expect(caja.height).toBeGreaterThanOrEqual(24);
    await boton.click();
    await expect(boton).toContainText("Elegir");
    await expect(app.getByRole("checkbox")).toHaveCount(0);
  });

  test("una fila marcada se nota: fondo verde además de la casilla", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.getByRole("button", { name: "Elegir varios chats" }).click();
    const fila = app.locator('a[href^="/bandeja/"]').first();
    const casilla = fila.getByRole("checkbox");
    await expect(fila).not.toHaveClass(/bg-success/);
    await fila.click();
    await expect(casilla).toHaveAttribute("aria-checked", "true");
    await expect(fila).toHaveClass(/bg-success/);
  });
});
