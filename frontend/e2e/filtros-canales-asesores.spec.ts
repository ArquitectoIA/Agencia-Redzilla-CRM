import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";
import { abrirFiltros, elegirVista, filasDeSeccion, opcionDeFiltro, seccionDeFiltros } from "./ayudas-filtros";

/**
 * Filtros de canales y números, y de asesores, en la columna de filtros (o en el desplegable «Filtrando por»), con varios
 * marcados a la vez. Dentro de cada sección pasa el chat que cumpla cualquiera de los marcados; las secciones se cruzan.
 * «Todas» suelta todo. Los canales se simulan para tener varios; lo que se comprueba es la dirección y lo que se pide al servidor.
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
const canales = (page: Page) => seccionDeFiltros(page, "Canales y números");
const asesores = (page: Page) => seccionDeFiltros(page, "Asesores");
const pedidasALaLista = (page: Page) => {
  const urls: URL[] = [];
  page.on("request", (r: Request) => {
    const u = new URL(r.url());
    if (r.method() === "GET" && /\/api\/conversations$/.test(u.pathname)) urls.push(u);
  });
  return urls;
};

test.describe("Filtros: canales y asesores", () => {
  test("lista canales y asesores, cada uno una fila que se marca, y ya no hay botón «Filtrar» arriba", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    await expect(canales(app).getByRole("button", { name: "WhatsApp Ventas" })).toBeVisible();
    await expect(canales(app).getByRole("button", { name: "WhatsApp Soporte" })).toBeVisible();
    await expect(canales(app).getByRole("button", { name: "Instagram" })).toBeVisible();
    await expect(filasDeSeccion(app, "Asesores").first()).toBeVisible();
    await expect(app.getByRole("button", { name: "Filtros", exact: true })).toHaveCount(0);
  });

  test("los asesores van antes que Atención y Reparto", async ({ app }) => {
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    const yAsesores = (await app.getByRole("heading", { name: "Asesores" }).boundingBox())!.y;
    const yAtencion = (await app.getByRole("heading", { name: "Atención" }).boundingBox())!.y;
    expect(yAsesores).toBeLessThan(yAtencion);
  });

  test("marcar dos canales los suma: la dirección y el servidor reciben los dos", async ({ app }) => {
    await conCanales(app);
    const pedidas = pedidasALaLista(app);
    await abrir(app, "/bandeja?vista=todas");
    await (await opcionDeFiltro(app, "Canales y números", /WhatsApp Ventas/)).click();
    await (await opcionDeFiltro(app, "Canales y números", /Instagram/)).click();
    await expect(app).toHaveURL(/canal=c-ventas%2Cc-insta/);
    await expect.poll(() => pedidas.some((u) => u.searchParams.get("channelId") === "c-ventas,c-insta")).toBe(true);
    await expect(canales(app).getByRole("button", { name: /WhatsApp Ventas/ })).toHaveAttribute("aria-pressed", "true");
    await expect(canales(app).getByRole("button", { name: /Soporte/ })).toHaveAttribute("aria-pressed", "false");
  });

  test("desmarcar uno deja el otro; desmarcar el último quita el filtro", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas&canal=c-ventas%2Cc-insta");
    await (await opcionDeFiltro(app, "Canales y números", /Instagram/)).click();
    await expect(app).toHaveURL(/canal=c-ventas(&|$)/);
    await (await opcionDeFiltro(app, "Canales y números", /WhatsApp Ventas/)).click();
    await expect(app).not.toHaveURL(/canal=/);
  });

  test("canales y asesores se combinan, y «Todas» quita los dos", async ({ app }) => {
    await conCanales(app);
    const pedidas = pedidasALaLista(app);
    await abrir(app, "/bandeja?vista=todas");
    await (await opcionDeFiltro(app, "Canales y números", /WhatsApp Soporte/)).click();
    await (await opcionDeFiltro(app, "Asesores", /./)).first().click();
    await expect(app).toHaveURL(/canal=c-soporte/);
    await expect(app).toHaveURL(/responsable=/);
    await expect.poll(() => pedidas.some((u) => u.searchParams.get("channelId") === "c-soporte" && !!u.searchParams.get("assigneeId"))).toBe(true);
    await elegirVista(app, /^Todas/);
    await expect(app).not.toHaveURL(/canal=|responsable=/);
  });

  test("marcar varias filas seguidas, sin pausa, no pierde ninguna", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas");
    await abrirFiltros(app);
    // Tres canales y un asesor, uno tras otro sin esperar a que la pantalla se repinte.
    await canales(app).getByRole("button", { name: /WhatsApp Ventas/ }).click();
    await canales(app).getByRole("button", { name: /WhatsApp Soporte/ }).click();
    await canales(app).getByRole("button", { name: /Instagram/ }).click();
    await filasDeSeccion(app, "Asesores").first().click();
    await expect(app).toHaveURL(/canal=c-ventas%2Cc-soporte%2Cc-insta/);
    await expect(app).toHaveURL(/responsable=/);
  });

  test("«Quitar» de una sección solo limpia esa sección", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas&canal=c-ventas%2Cc-soporte");
    await (await opcionDeFiltro(app, "Asesores", /./)).first().click();
    await expect(app).toHaveURL(/responsable=/);
    await canales(app).getByRole("button", { name: "Quitar" }).click();
    await expect(app).not.toHaveURL(/canal=/);
    await expect(app).toHaveURL(/responsable=/);
  });

  test("un enlace con varios canales ya los deja marcados al abrir", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja?vista=todas&canal=c-soporte%2Cc-insta");
    await abrirFiltros(app);
    await expect(canales(app).getByRole("button", { name: /Soporte/ })).toHaveAttribute("aria-pressed", "true");
    await expect(canales(app).getByRole("button", { name: /Instagram/ })).toHaveAttribute("aria-pressed", "true");
    await expect(canales(app).getByRole("button", { name: /WhatsApp Ventas/ })).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("Filtros con rol de asesor", () => {
  test.use({ rol: "asesor" });

  test("el asesor filtra por canal pero no ve la sección de asesores", async ({ app }) => {
    await conCanales(app);
    await abrir(app, "/bandeja");
    await abrirFiltros(app);
    await expect(canales(app)).toBeVisible();
    await expect(asesores(app)).toHaveCount(0);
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
