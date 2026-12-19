import type { APIRequestContext, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * B3 · Comprobar recepción: «Probar mi número», enlace de chat y código QR.
 * Contra la API de verdad: el «hola» entra por el simulador (la misma cola que un aviso de Meta). Se prueba en celular
 * (375 px) y en computador (1366 px); `playwright.config.ts` los corre en todos los anchos.
 */
const NOMBRE = "WhatsApp Ventas"; // sembrado: +57 300 000 0001
const NUMERO_LIMPIO = "573000000001";

type Quien = "propietario" | "otraEmpresa" | "asesor";
/** Las cabeceras que manda la app: el token y la cuenta activa (la primera de la persona). */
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
  await page.getByRole("button", { name: `Probar ${NOMBRE}` }).click();
  const hoja = page.getByRole("dialog", { name: "Probar mi número" });
  await expect(hoja).toBeVisible();
  return hoja;
}

async function tocablesMidenAlMenos44(hoja: ReturnType<Page["locator"]>) {
  for (const control of await hoja.locator("button, a").all()) {
    if (!(await control.isVisible())) continue;
    const caja = await control.boundingBox();
    expect(caja?.height ?? 0, `«${(await control.innerText()).slice(0, 30)}» debe medir 44 px o más`).toBeGreaterThanOrEqual(43.5);
  }
}

test.describe("Comprobar recepción (propietario)", () => {
  test.use({ rol: "propietario" });

  test("trae el enlace de chat y el QR del número, sin tocar de lado", async ({ app }) => {
    const hoja = await abrirHoja(app);
    await expect(hoja.getByTestId("enlace-de-chat")).toHaveText(`https://wa.me/${NUMERO_LIMPIO}`);
    await expect(hoja.getByRole("link", { name: "Abrir el chat" })).toHaveAttribute("href", `https://wa.me/${NUMERO_LIMPIO}`);
    // El QR se dibuja en el navegador: es una imagen con datos, no un servicio de fuera.
    const qr = hoja.getByRole("img", { name: "Código QR de tu chat de WhatsApp" });
    await expect(qr).toBeVisible();
    await expect.poll(() => qr.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
    await expect(qr).toHaveAttribute("src", /^data:image\/png;base64,/);
    await expect(hoja.getByRole("link", { name: "Descargar QR" })).toHaveAttribute("download", "qr-whatsapp.png");
    await tocablesMidenAlMenos44(hoja);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("ninguna petición lleva el número a un servicio de fuera", async ({ app }) => {
    const afuera: string[] = [];
    app.on("request", (r) => {
      const url = new URL(r.url());
      if (!["localhost", "127.0.0.1"].includes(url.hostname) && !r.url().startsWith("data:")) afuera.push(r.url());
    });
    const hoja = await abrirHoja(app);
    await expect(hoja.getByRole("img", { name: "Código QR de tu chat de WhatsApp" })).toBeVisible();
    expect(afuera.filter((u) => u.includes(NUMERO_LIMPIO))).toEqual([]);
  });

  test("«Probar mi número»: da el «hola» con código y confirma que llegó, sin dejar chat ni contacto", async ({ app }) => {
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Probar mi número" }).click();
    const texto = (await hoja.getByText(/^hola \d{4}$/).first().innerText()).trim();
    const enlace = hoja.getByRole("link", { name: /Abrir WhatsApp con el mensaje listo/ });
    await expect(enlace).toHaveAttribute("href", `https://wa.me/${NUMERO_LIMPIO}?text=${encodeURIComponent(texto)}`);
    await expect(hoja.getByText("Esperando tu mensaje…").first()).toBeVisible();
    await tocablesMidenAlMenos44(hoja);

    // Un mensaje común por ese canal no confirma nada (y sí crea su contacto).
    const id = await canalId(app.request);
    const unico = Date.now().toString().slice(-7);
    const telefonoDelCliente = `57301${unico}`;
    const telefonoDeLaPrueba = `57302${unico}`;
    const contactos = async (telefono: string) => ((await (await app.request.get(`/api/contacts?search=${telefono}`, { headers: cabeceras("propietario") })).json()) as { items: unknown[] }).items.length;
    await app.request.post("/api/dev/simulate/inbound", { headers: cabeceras("propietario"), data: { channelId: id, phone: telefonoDelCliente, text: "hola, quiero precios" } });
    await expect(hoja.getByText("¡Llegó!")).toHaveCount(0);

    // El «hola» con el código sí confirma, desde otro teléfono.
    const r = await app.request.post("/api/dev/simulate/inbound", { headers: cabeceras("propietario"), data: { channelId: id, phone: telefonoDeLaPrueba, text: texto } });
    expect(r.status()).toBe(202);
    await expect(hoja.getByText("¡Llegó!")).toBeVisible({ timeout: 15_000 });
    expect(await desplazamientoHorizontal(app)).toBe(0);

    // En silencio: el mensaje común dejó su contacto (la cola ya trabajó) y el «hola» de prueba no dejó ninguno.
    await expect.poll(() => contactos(telefonoDelCliente), { timeout: 15_000 }).toBe(1);
    expect(await contactos(telefonoDeLaPrueba)).toBe(0);
    await hoja.getByRole("button", { name: "Listo" }).click();
    await expect(hoja).toBeHidden();
  });

  test("si no llega nada, lo dice claro y deja pedir ayuda y reintentar", async ({ app }) => {
    await app.route("**/api/channels/*/prueba-recepcion", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { estado: "vencida" } });
      return route.fallback();
    });
    const hoja = await abrirHoja(app);
    await hoja.getByRole("button", { name: "Probar mi número" }).click();
    await expect(hoja.getByText(/No llegó ningún mensaje en 3 minutos/)).toBeVisible();
    await expect(hoja.getByRole("link", { name: /Escribir al WhatsApp de asistencia/ })).toHaveAttribute("href", /^https:\/\/wa\.me\/573000000000\?text=/);
    await expect(hoja.getByRole("button", { name: "Intentar de nuevo" })).toBeEnabled();
    await tocablesMidenAlMenos44(hoja);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("sin número guardado no hay enlace ni QR y lo explica", async ({ app }) => {
    await app.route("**/api/channels/*/compartir", (route) => route.fulfill({ json: { numero: null, enlace: null } }));
    const hoja = await abrirHoja(app);
    await expect(hoja.getByText(/no tiene guardado su número/)).toBeVisible();
    await expect(hoja.getByRole("img", { name: /Código QR/ })).toHaveCount(0);
    await expect(hoja.getByTestId("enlace-de-chat")).toHaveCount(0);
  });

  test("la hoja se cierra con su botón y el botón principal queda a la vista", async ({ app }) => {
    const hoja = await abrirHoja(app);
    const principal = hoja.getByRole("button", { name: "Probar mi número" });
    await expect(principal).toBeInViewport();
    await hoja.getByRole("button", { name: /Cerrar/ }).first().click();
    await expect(hoja).toBeHidden();
  });
});

test.describe("Comprobar recepción: quién puede y quién no", () => {
  test.describe("asesor", () => {
    test.use({ rol: "asesor" });
    test("no ve el botón para probar el número", async ({ app }) => {
      await abrir(app, "/ajustes?tab=canales");
      await expect(app.getByRole("button", { name: /^Probar / })).toHaveCount(0);
    });
  });

  test("otra cuenta no entra al canal: ni compartir, ni iniciar, ni consultar", async ({ request }) => {
    const id = await canalId(request);
    const otra = cabeceras("otraEmpresa");
    expect((await request.get(`/api/channels/${id}/compartir`, { headers: otra })).status()).toBe(404);
    expect((await request.post(`/api/channels/${id}/prueba-recepcion`, { headers: otra })).status()).toBe(404);
    expect((await request.get(`/api/channels/${id}/prueba-recepcion`, { headers: otra })).status()).toBe(404);
  });

  test("un asesor tampoco usa las rutas", async ({ request }) => {
    const id = await canalId(request);
    const asesor = cabeceras("asesor");
    expect((await request.post(`/api/channels/${id}/prueba-recepcion`, { headers: asesor })).status()).toBe(403);
  });
});
