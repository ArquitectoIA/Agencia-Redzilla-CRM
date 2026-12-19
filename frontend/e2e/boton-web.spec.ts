import { readFileSync } from "node:fs";
import type { APIRequestContext, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * E4 · Botón de WhatsApp para la web: generador con número y mensaje, código para pegar y QR para descargar.
 * Contra la API de verdad. Se prueba en celular (375 px) y en computador (1366 px); `playwright.config.ts` los corre en todos los anchos.
 */
const NOMBRE = "WhatsApp Ventas"; // sembrado: +57 300 000 0001
const NUMERO_LIMPIO = "573000000001";

type Quien = "propietario" | "otraEmpresa" | "asesor";
function cabeceras(rol: Quien) {
  const { accessToken, user } = JSON.parse(sesionDe(rol)) as { accessToken: string; user: { accounts: { id: string }[] } };
  return { authorization: `Bearer ${accessToken}`, "x-account-id": user.accounts[0]!.id };
}

async function canalId(request: APIRequestContext): Promise<string> {
  const canales = (await (await request.get("/api/channels", { headers: cabeceras("propietario") })).json()) as { id: string; name: string }[];
  return canales.find((c) => c.name === NOMBRE)!.id;
}

async function abrirHoja(page: Page) {
  await abrir(page, "/ajustes?tab=canales");
  await page.getByRole("button", { name: "Crear mi botón" }).click();
  const hoja = page.getByRole("dialog", { name: "Botón de WhatsApp para tu web" });
  await expect(hoja).toBeVisible();
  return hoja;
}

async function tocablesMidenAlMenos44(hoja: ReturnType<Page["locator"]>) {
  for (const control of await hoja.locator("button, a, select").all()) {
    if (!(await control.isVisible())) continue;
    // La vista previa es el botón del cliente (ya trae su propio mínimo de 44 px) y se mide igual.
    const caja = await control.boundingBox();
    expect(caja?.height ?? 0, `«${(await control.innerText().catch(() => "")).slice(0, 30)}» debe medir 44 px o más`).toBeGreaterThanOrEqual(43.5);
  }
}

/** Lee el código tal como lo pegaría el cliente: lo convierte en una página y mira qué quedó. */
async function leerCodigo(page: Page, codigo: string) {
  return page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
    const enlaces = [...doc.body.querySelectorAll("a")];
    return { total: doc.body.querySelectorAll("*").length, enlaces: enlaces.length, scripts: doc.body.querySelectorAll("script").length, href: enlaces[0]?.getAttribute("href") ?? "", texto: enlaces[0]?.textContent ?? "", rel: enlaces[0]?.getAttribute("rel") ?? "", atributos: enlaces[0] ? [...enlaces[0].attributes].map((a) => a.name).sort() : [] };
  }, codigo);
}

test.describe("Botón de WhatsApp para la web (propietario)", () => {
  test.use({ rol: "propietario" });

  test("elige el número, escribe el mensaje y obtiene código, vista previa y QR sin tocar de lado", async ({ app }) => {
    const hoja = await abrirHoja(app);
    await expect(hoja.getByLabel("Número que va a recibir los mensajes")).toContainText(`${NOMBRE} · +${NUMERO_LIMPIO}`);
    const codigo = hoja.getByTestId("codigo-del-boton");
    await expect(codigo).toHaveValue(new RegExp(`href="https://wa\\.me/${NUMERO_LIMPIO}\\?text=`));
    await expect(hoja.getByTestId("vista-previa").getByRole("link", { name: "Escríbenos por WhatsApp" })).toBeVisible();
    const qr = hoja.getByRole("img", { name: "Código QR de tu botón de WhatsApp" });
    await expect(qr).toBeVisible();
    await expect.poll(() => qr.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
    await expect(hoja.getByRole("link", { name: "Descargar QR" })).toHaveAttribute("download", "qr-boton-whatsapp.png");
    await tocablesMidenAlMenos44(hoja);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("un mensaje con comillas, símbolos y etiquetas no rompe el código que se pega", async ({ app }) => {
    const hoja = await abrirHoja(app);
    const raro = `Hola "Redzy" & <b>más</b> it's "><script>alert(1)</script>`;
    await hoja.getByLabel("Mensaje con el que te escriben").fill(raro);
    const codigo = hoja.getByTestId("codigo-del-boton");
    await expect(codigo).toHaveValue(/%3Cscript%3E/);
    const r = await leerCodigo(app, await codigo.inputValue());
    expect(r.enlaces).toBe(1);
    expect(r.scripts).toBe(0);
    expect(r.total).toBe(1); // solo el enlace: nada se coló
    expect(new URL(r.href).searchParams.get("text")).toBe(raro);
    expect(r.href.startsWith(`https://wa.me/${NUMERO_LIMPIO}?text=`)).toBe(true);
    expect(r.rel).toBe("noopener noreferrer");
    expect(r.atributos).toEqual(["href", "rel", "style", "target"]);
    // El QR y el enlace de prueba llevan el mismo mensaje.
    expect(new URL((await hoja.getByTestId("enlace-de-prueba").getAttribute("href"))!).searchParams.get("text")).toBe(raro);
  });

  test("el código no lleva llaves, tokens ni identificadores internos: solo número y mensaje", async ({ app, request }) => {
    const hoja = await abrirHoja(app);
    const html = await hoja.getByTestId("codigo-del-boton").inputValue();
    const id = await canalId(request);
    expect(html).not.toContain(id);
    expect(html).not.toMatch(/token|secret|clave|accountId|Bearer|[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  test("copia el código con un toque", async ({ app, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
    const hoja = await abrirHoja(app);
    const codigo = hoja.getByTestId("codigo-del-boton");
    await expect(codigo).toHaveValue(/wa\.me/);
    await hoja.getByRole("button", { name: "Copiar código" }).click();
    await expect(app.getByText("Código copiado")).toBeVisible();
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe(await codigo.inputValue());
  });

  test("descarga el QR como una imagen PNG que se puede guardar en las fotos", async ({ app }) => {
    const hoja = await abrirHoja(app);
    await expect(hoja.getByRole("img", { name: "Código QR de tu botón de WhatsApp" })).toBeVisible();
    const [descarga] = await Promise.all([app.waitForEvent("download"), hoja.getByRole("link", { name: "Descargar QR" }).click()]);
    expect(descarga.suggestedFilename()).toBe("qr-boton-whatsapp.png");
    const archivo = readFileSync((await descarga.path())!);
    expect([...archivo.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(archivo.length).toBeGreaterThan(1000);
  });

  test("ninguna petición lleva el número a un servicio de fuera", async ({ app }) => {
    const afuera: string[] = [];
    app.on("request", (r) => {
      const url = new URL(r.url());
      if (!["localhost", "127.0.0.1"].includes(url.hostname) && !r.url().startsWith("data:")) afuera.push(r.url());
    });
    const hoja = await abrirHoja(app);
    await expect(hoja.getByRole("img", { name: "Código QR de tu botón de WhatsApp" })).toBeVisible();
    expect(afuera.filter((u) => u.includes(NUMERO_LIMPIO))).toEqual([]);
  });

  test("con varios números deja elegir y cambia el código", async ({ app }) => {
    await app.route("**/api/channels/boton-web/numeros", (route) =>
      route.fulfill({ json: [{ id: "a", nombre: "Ventas", numero: "573000000001" }, { id: "b", nombre: "Soporte", numero: "573000000002" }] }),
    );
    await app.route("**/api/channels/*/boton-web?*", (route) => {
      const id = route.request().url().split("/channels/")[1]!.split("/")[0]!;
      const numero = id === "a" ? "573000000001" : "573000000002";
      return route.fulfill({ json: { numero, enlace: `https://wa.me/${numero}`, html: `<a href="https://wa.me/${numero}">Escríbenos por WhatsApp</a>` } });
    });
    const hoja = await abrirHoja(app);
    await expect(hoja.getByTestId("codigo-del-boton")).toHaveValue(/573000000001/);
    await hoja.getByLabel("Número que va a recibir los mensajes").selectOption("b");
    await expect(hoja.getByTestId("codigo-del-boton")).toHaveValue(/573000000002/);
  });

  test("sin ningún número conectado lo explica y no ofrece código ni QR", async ({ app }) => {
    await app.route("**/api/channels/boton-web/numeros", (route) => route.fulfill({ json: [] }));
    const hoja = await abrirHoja(app);
    await expect(hoja.getByText(/Todavía no tienes un número de WhatsApp conectado/)).toBeVisible();
    await expect(hoja.getByTestId("codigo-del-boton")).toHaveCount(0);
    await expect(hoja.getByRole("img", { name: /Código QR/ })).toHaveCount(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("el mensaje abre el teclado de texto y la hoja se cierra con su botón", async ({ app }) => {
    const hoja = await abrirHoja(app);
    await expect(hoja.getByLabel("Mensaje con el que te escriben")).toHaveJSProperty("tagName", "TEXTAREA");
    await hoja.getByRole("button", { name: /Cerrar/ }).first().click();
    await expect(hoja).toBeHidden();
  });
});

test.describe("Botón de WhatsApp para la web: quién puede y quién no", () => {
  test.describe("asesor", () => {
    test.use({ rol: "asesor" });
    test("no ve el generador", async ({ app }) => {
      await abrir(app, "/ajustes?tab=canales");
      await expect(app.getByRole("button", { name: "Crear mi botón" })).toHaveCount(0);
    });
  });

  test("otra cuenta no entra al canal ni ve los números de esta", async ({ request }) => {
    const id = await canalId(request);
    const otra = cabeceras("otraEmpresa");
    expect((await request.get(`/api/channels/${id}/boton-web?mensaje=hola`, { headers: otra })).status()).toBe(404);
    const numeros = (await (await request.get("/api/channels/boton-web/numeros", { headers: otra })).json()) as { id: string; numero: string }[];
    expect(numeros.map((n) => n.id)).not.toContain(id);
    expect(numeros.map((n) => n.numero)).not.toContain(NUMERO_LIMPIO);
  });

  test("un asesor tampoco usa las rutas", async ({ request }) => {
    const id = await canalId(request);
    const asesor = cabeceras("asesor");
    expect((await request.get(`/api/channels/${id}/boton-web`, { headers: asesor })).status()).toBe(403);
    expect((await request.get("/api/channels/boton-web/numeros", { headers: asesor })).status()).toBe(403);
  });

  test("sin sesión no responde", async ({ request }) => {
    const id = await canalId(request);
    expect((await request.get(`/api/channels/${id}/boton-web`)).status()).toBe(401);
  });
});
