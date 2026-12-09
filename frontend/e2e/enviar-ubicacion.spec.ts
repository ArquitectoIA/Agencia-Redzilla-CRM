import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Enviar una ubicación desde la bandeja: dos caminos claros («Lugares guardados» y «Lugar nuevo»). En «Lugar nuevo» se
 * escribe dirección y ciudad y el servidor calcula el punto del mapa; nunca se ven coordenadas. Los servidores (el de
 * búsqueda y el de envío) se simulan: no se llama a Google ni se manda nada a WhatsApp.
 */
test.use({ geolocation: { latitude: 4.6533, longitude: -74.0836 }, permissions: ["geolocation"] });

type Candidato = { address: string; latitude: number; longitude: number; exact: boolean };
const EXACTA: Candidato = { address: "Cl. 9 #22-57, Bogotá, Colombia", latitude: 4.6533, longitude: -74.0836, exact: true };
const OTRA: Candidato = { address: "Cl. 9 #22-57, Chía, Cundinamarca, Colombia", latitude: 4.86, longitude: -74.03, exact: true };
const ZONA: Candidato = { address: "Chapinero, Bogotá, Colombia", latitude: 4.65, longitude: -74.06, exact: false };

const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const clip = (page: Page) => page.getByRole("button", { name: "Adjuntar un archivo" });
const dialogo = (page: Page) => page.getByRole("dialog", { name: "Enviar ubicación" });
const enviar = (page: Page) => dialogo(page).getByRole("button", { name: "Enviar ubicación" });
const direccion = (page: Page) => dialogo(page).getByLabel("Dirección", { exact: true });
const ciudad = (page: Page) => dialogo(page).getByLabel("Ciudad", { exact: true });
const buscar = (page: Page) => dialogo(page).getByRole("button", { name: "Buscar en el mapa" });
const rutaDeEnvio = /\/api\/conversations\/[a-z0-9]+\/messages$/;
const rutaDeBusqueda = /\/api\/places\/search$/;

async function permitirEscribir(page: Page) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: null, isOpen: true };
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró con una petición en vuelo (fin de la prueba).
    }
  });
}

/** Simula la búsqueda: responde con `candidatos` (o con el error dado) y anota lo que se pidió. */
async function simularBusqueda(page: Page, respuesta: Candidato[] | { status: number; message: string }, demoraMs = 0) {
  const pedidos: unknown[] = [];
  await page.route(rutaDeBusqueda, async (route) => {
    pedidos.push(route.request().postDataJSON());
    if (demoraMs) await new Promise((r) => setTimeout(r, demoraMs));
    if (Array.isArray(respuesta)) return route.fulfill({ status: 200, json: respuesta });
    return route.fulfill({ status: respuesta.status, json: { message: respuesta.message } });
  });
  return pedidos;
}

async function abrirDialogo(page: Page) {
  await permitirEscribir(page);
  await page.route(/\/api\/saved-places$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: [] }) : route.fallback()));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
  await clip(page).click();
  await page.getByRole("menuitem", { name: /Ubicación/ }).click();
  await expect(dialogo(page)).toBeVisible();
}

async function buscarDireccion(page: Page, texto = "Calle 9 # 22-57", ciudadTexto = "Bogotá") {
  await dialogo(page).getByRole("tab", { name: "Lugar nuevo" }).click();
  await direccion(page).fill(texto);
  await ciudad(page).fill(ciudadTexto);
  await buscar(page).click();
}

function ubicacionEnviada(payload: Record<string, unknown>, body: string | null) {
  return { id: "loc-1", conversationId: "x", direction: "OUTBOUND", senderType: "USER", senderUserId: "u", type: "LOCATION", body, mediaUrl: null, payload, templateName: null, status: "SENT", error: null, aiModel: null, createdAt: new Date().toISOString() };
}

test.describe("Los tres caminos", () => {
  test("el clip ofrece «Ubicación»; el diálogo muestra «Mi ubicación» primero, luego «Lugares guardados» y «Lugar nuevo», sin campo de coordenadas", async ({ app }) => {
    await abrirDialogo(app);
    await expect(dialogo(app).getByRole("tab")).toHaveText([/Mi ubicación/, /Lugares guardados/, /Lugar nuevo/]);
    await expect(dialogo(app).getByRole("tab", { name: "Mi ubicación" })).toHaveAttribute("aria-selected", "true");
    await expect(dialogo(app).getByRole("tab", { name: "Lugar nuevo" })).toHaveAttribute("aria-selected", "false");
    // La pestaña elegida se distingue a simple vista: lleva el color de marca; las otras no.
    await expect(dialogo(app).getByRole("tab", { name: "Mi ubicación" })).toHaveClass(/bg-brand/);
    await expect(dialogo(app).getByRole("tab", { name: "Lugar nuevo" })).not.toHaveClass(/bg-brand/);
    await expect(dialogo(app).getByLabel(/Coordenadas/)).toHaveCount(0);
    await expect(enviar(app)).toBeDisabled();
  });

  test("«Lugar nuevo» pide dirección y ciudad, y «Buscar en el mapa» espera a que estén escritas", async ({ app }) => {
    await abrirDialogo(app);
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await expect(buscar(app)).toBeDisabled();
    await direccion(app).fill("Calle 9 # 22-57");
    await expect(buscar(app)).toBeDisabled();
    await ciudad(app).fill("Bogotá");
    await expect(buscar(app)).toBeEnabled();
  });

  test("al cerrar y volver a abrir, el diálogo empieza vacío", async ({ app }) => {
    await simularBusqueda(app, [EXACTA]);
    await abrirDialogo(app);
    await buscarDireccion(app);
    await expect(dialogo(app).getByText(EXACTA.address)).toBeVisible();
    await dialogo(app).getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo(app)).toHaveCount(0);
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await expect(dialogo(app).getByRole("tab", { name: "Mi ubicación" })).toHaveAttribute("aria-selected", "true");
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await expect(direccion(app)).toHaveValue("");
    await expect(ciudad(app)).toHaveValue("");
    await expect(dialogo(app).getByText(EXACTA.address)).toHaveCount(0);
  });
});

const miUbicacion = (page: Page) => dialogo(page).getByRole("button", { name: "Usar mi ubicación actual" });

test.describe("Mi ubicación: compartir dónde estoy", () => {
  test("«Guardar esta ubicación» pide un nombre y manda las coordenadas a «Lugares guardados»", async ({ app }) => {
    let guardado: Record<string, unknown> | undefined;
    await app.route(/\/api\/saved-places$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      guardado = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { id: "n1", name: "Mi casa", latitude: 4.6533, longitude: -74.0836, address: null } });
    });
    await abrirDialogo(app);
    await miUbicacion(app).click();
    const guardar = dialogo(app).getByRole("button", { name: "Guardar esta ubicación" });
    await expect(guardar).toBeDisabled();
    await dialogo(app).getByLabel("Nombre del lugar (opcional)").fill("  Mi casa ");
    await expect(guardar).toBeEnabled();
    await guardar.click();
    await expect.poll(() => guardado).toEqual({ name: "Mi casa", latitude: 4.6533, longitude: -74.0836 });
  });

  test("«Usar mi ubicación actual» muestra el lugar con su enlace y se envía con sus coordenadas", async ({ app }) => {
    let envio: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      envio = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.6533, lng: -74.0836 }, null) });
    });
    await abrirDialogo(app);
    await expect(enviar(app)).toBeDisabled();
    await miUbicacion(app).click();
    await expect(dialogo(app).getByTitle("Tu ubicación en el mapa")).toBeVisible();
    await expect(dialogo(app).getByRole("link", { name: "Ver en el mapa" })).toHaveAttribute("href", "https://www.google.com/maps?q=4.6533,-74.0836");
    await expect(dialogo(app).getByLabel(/Coordenadas/)).toHaveCount(0);
    await enviar(app).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(envio!.postDataJSON()).toMatchObject({ type: "LOCATION", latitude: 4.6533, longitude: -74.0836 });
    expect(envio!.postDataJSON().clientId).toBeTruthy();
    await expect(app.getByRole("link", { name: /Abrir en el mapa/ })).toHaveAttribute("href", "https://www.google.com/maps?q=4.6533,-74.0836");
  });

  test("el nombre es opcional y viaja si se escribe", async ({ app }) => {
    let envio: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      envio = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.6533, lng: -74.0836, name: "Estoy aquí" }, "Estoy aquí") });
    });
    await abrirDialogo(app);
    await miUbicacion(app).click();
    await dialogo(app).getByLabel("Nombre del lugar (opcional)").fill("  Estoy aquí ");
    await enviar(app).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(envio!.postDataJSON()).toMatchObject({ latitude: 4.6533, longitude: -74.0836, name: "Estoy aquí" });
  });

  test("al cancelar y reabrir no queda la ubicación anterior", async ({ app }) => {
    await abrirDialogo(app);
    await miUbicacion(app).click();
    await expect(enviar(app)).toBeEnabled();
    await dialogo(app).getByRole("button", { name: "Cancelar" }).click();
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await expect(enviar(app)).toBeDisabled();
    await expect(dialogo(app).getByTitle("Tu ubicación en el mapa")).toHaveCount(0);
  });

  test("si el servidor rechaza el envío, se avisa y el diálogo queda abierto", async ({ app }) => {
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({ status: 422, json: { message: "No se envió porque la ventana de 24 h cerró. Envía una plantilla.", code: "WINDOW_CLOSED" } });
    });
    await abrirDialogo(app);
    await miUbicacion(app).click();
    await enviar(app).click();
    await expect(app.getByText(/La ventana de 24 h cerró/)).toBeVisible();
    await expect(dialogo(app)).toBeVisible();
  });
});

/** El navegador tarda en contestar (el aviso de permiso) o falla con un código: se simula el GPS a mano. */
async function gpsLento(page: Page, ms: number, error?: number) {
  await page.addInitScript(
    ({ ms, error }) => {
      navigator.geolocation.getCurrentPosition = (ok, ko) => {
        setTimeout(() => (error ? ko?.({ code: error } as GeolocationPositionError) : ok({ coords: { latitude: 4.6533, longitude: -74.0836 } } as GeolocationPosition)), ms);
      };
    },
    { ms, error },
  );
}

test.describe("Mi ubicación: respuestas lentas y fallos", () => {
  test("si se cambia de pestaña mientras el navegador contesta, la ubicación aparece al volver", async ({ app }) => {
    await gpsLento(app, 900);
    await abrirDialogo(app);
    await miUbicacion(app).click();
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await app.evaluate(() => new Promise((r) => setTimeout(r, 1300)));
    await dialogo(app).getByRole("tab", { name: "Mi ubicación" }).click();
    await expect(dialogo(app).getByTitle("Tu ubicación en el mapa")).toBeVisible();
    await expect(enviar(app)).toBeEnabled();
  });

  test("al salir de «Mi ubicación» y volver, la posición anterior no se conserva", async ({ app }) => {
    await abrirDialogo(app);
    await miUbicacion(app).click();
    await expect(enviar(app)).toBeEnabled();
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await dialogo(app).getByRole("tab", { name: "Mi ubicación" }).click();
    await expect(dialogo(app).getByTitle("Tu ubicación en el mapa")).toHaveCount(0);
    await expect(enviar(app)).toBeDisabled();
  });

  test("cuando el navegador no logra ubicarte, lo explica y remite a los otros caminos", async ({ app }) => {
    await gpsLento(app, 50, 2);
    await abrirDialogo(app);
    await miUbicacion(app).click();
    await expect(dialogo(app).getByRole("alert").filter({ hasText: /No se pudo saber dónde estás/ })).toBeVisible();
    await expect(enviar(app)).toBeDisabled();
  });
});

test.describe("Mi ubicación: sin permiso del navegador", () => {
  test.use({ permissions: [] });

  test("se explica en palabras simples, no deja enviar y los otros caminos siguen", async ({ app }) => {
    await abrirDialogo(app);
    await miUbicacion(app).click();
    await expect(dialogo(app).getByRole("alert").filter({ hasText: /permiso/ })).toBeVisible();
    await expect(enviar(app)).toBeDisabled();
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await expect(direccion(app)).toBeVisible();
  });
});

test.describe("Lugar nuevo: buscar y enviar", () => {
  test("busca «dirección, ciudad», muestra lo que entendió el mapa con su enlace y lo envía", async ({ app }) => {
    const pedidos = await simularBusqueda(app, [EXACTA]);
    let envio: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      envio = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.6533, lng: -74.0836, address: EXACTA.address }, EXACTA.address) });
    });
    await abrirDialogo(app);
    await buscarDireccion(app);
    expect(pedidos).toEqual([{ address: "Calle 9 # 22-57", city: "Bogotá" }]);
    await expect(dialogo(app).getByText(EXACTA.address)).toBeVisible();
    await expect(dialogo(app).getByRole("link", { name: "Ver en el mapa" })).toHaveAttribute("href", "https://www.google.com/maps?q=4.6533,-74.0836");
    await expect(dialogo(app).getByText(/Solo encontré la zona/)).toHaveCount(0);
    await enviar(app).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(envio!.postDataJSON()).toMatchObject({ type: "LOCATION", latitude: 4.6533, longitude: -74.0836, address: EXACTA.address });
    expect(envio!.postDataJSON().clientId).toBeTruthy();
    // En el chat se ve como una ubicación, con su enlace al mapa.
    await expect(app.getByRole("link", { name: /Abrir en el mapa/ })).toHaveAttribute("href", "https://www.google.com/maps?q=4.6533,-74.0836");
  });

  test("con una sola coincidencia queda elegida; con varias hay que elegir una", async ({ app }) => {
    await simularBusqueda(app, [EXACTA, OTRA]);
    await abrirDialogo(app);
    await buscarDireccion(app);
    await expect(enviar(app)).toBeDisabled();
    await dialogo(app).getByRole("button", { name: `Elegir ${OTRA.address}` }).click();
    await expect(enviar(app)).toBeEnabled();
  });

  test("elegir otra coincidencia envía el punto de esa", async ({ app }) => {
    await simularBusqueda(app, [EXACTA, OTRA]);
    let envio: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      envio = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: OTRA.latitude, lng: OTRA.longitude }, OTRA.address) });
    });
    await abrirDialogo(app);
    await buscarDireccion(app);
    await dialogo(app).getByRole("button", { name: `Elegir ${OTRA.address}` }).click();
    await enviar(app).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(envio!.postDataJSON()).toMatchObject({ latitude: OTRA.latitude, longitude: OTRA.longitude, address: OTRA.address });
  });

  test("el nombre es opcional y viaja si se escribe", async ({ app }) => {
    await simularBusqueda(app, [EXACTA]);
    let envio: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      envio = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.6533, lng: -74.0836, name: "Oficina Redzilla", address: EXACTA.address }, "Oficina Redzilla") });
    });
    await abrirDialogo(app);
    await buscarDireccion(app);
    await dialogo(app).getByLabel("Nombre del lugar (opcional)").fill("  Oficina Redzilla ");
    await enviar(app).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(envio!.postDataJSON()).toMatchObject({ name: "Oficina Redzilla", address: EXACTA.address });
  });

  test("si el mapa solo ubicó la zona avisa, y el envío pide confirmar", async ({ app }) => {
    await simularBusqueda(app, [ZONA]);
    await abrirDialogo(app);
    await buscarDireccion(app, "Chapinero", "Bogotá");
    await expect(dialogo(app).getByText(/Solo encontré la zona, no la dirección exacta/)).toBeVisible();
    await expect(enviar(app)).toBeDisabled();
    await dialogo(app).getByRole("checkbox", { name: /Entiendo.*enviar/ }).check();
    await expect(enviar(app)).toBeEnabled();
  });

  test("Enter en el nombre no vuelve a buscar ni borra lo elegido", async ({ app }) => {
    const pedidos = await simularBusqueda(app, [EXACTA, OTRA]);
    await abrirDialogo(app);
    await buscarDireccion(app);
    await dialogo(app).getByRole("button", { name: `Elegir ${OTRA.address}` }).click();
    await dialogo(app).getByLabel("Nombre del lugar (opcional)").fill("Oficina");
    await dialogo(app).getByLabel("Nombre del lugar (opcional)").press("Enter");
    await expect(enviar(app)).toBeEnabled();
    await expect(dialogo(app).getByRole("button", { name: `Elegir ${OTRA.address}` })).toHaveAttribute("aria-pressed", "true");
    expect(pedidos).toHaveLength(1);
  });

  for (const campo of ["Ciudad", "Dirección"] as const) {
    test(`si se cambia ${campo === "Ciudad" ? "la ciudad" : "la dirección"} mientras busca, la respuesta vieja no se muestra`, async ({ app }) => {
      const pedidos = await simularBusqueda(app, [EXACTA], 800);
      await abrirDialogo(app);
      const respuesta = app.waitForResponse(rutaDeBusqueda);
      await buscarDireccion(app);
      await expect.poll(() => pedidos.length).toBe(1);
      await (campo === "Ciudad" ? ciudad(app) : direccion(app)).fill("Otro texto");
      await respuesta;
      // La respuesta ya llegó al navegador: se deja un instante para que la pantalla la procese antes de afirmar que no aparece.
      await app.evaluate(() => new Promise((r) => setTimeout(r, 100)));
      await expect(dialogo(app).getByText(EXACTA.address)).toHaveCount(0);
      await expect(enviar(app)).toBeDisabled();
    });
  }

  test("si se mira otra pestaña mientras busca, el resultado aparece al volver", async ({ app }) => {
    await simularBusqueda(app, [EXACTA], 900);
    await abrirDialogo(app);
    await buscarDireccion(app);
    await dialogo(app).getByRole("tab", { name: "Lugares guardados" }).click();
    await app.evaluate(() => new Promise((r) => setTimeout(r, 1300)));
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await expect(dialogo(app).getByText(EXACTA.address)).toBeVisible();
    await expect(enviar(app)).toBeEnabled();
  });

  test("el nombre escrito en «Lugar nuevo» sigue ahí al mirar otra pestaña y volver", async ({ app }) => {
    await simularBusqueda(app, [EXACTA]);
    await abrirDialogo(app);
    await buscarDireccion(app);
    await dialogo(app).getByLabel("Nombre del lugar (opcional)").fill("Oficina");
    await dialogo(app).getByRole("tab", { name: "Lugares guardados" }).click();
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await expect(dialogo(app).getByLabel("Nombre del lugar (opcional)")).toHaveValue("Oficina");
  });

  test("una nueva búsqueda borra el resultado anterior", async ({ app }) => {
    await simularBusqueda(app, [EXACTA]);
    await abrirDialogo(app);
    await buscarDireccion(app);
    await expect(enviar(app)).toBeEnabled();
    await direccion(app).fill("Otra calle 1-2");
    await expect(dialogo(app).getByText(EXACTA.address)).toHaveCount(0);
    await expect(enviar(app)).toBeDisabled();
  });
});

test.describe("Lugar nuevo: cuando no sale", () => {
  test("sin resultados lo explica y no envía nada", async ({ app }) => {
    await simularBusqueda(app, []);
    let enviado = false;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() === "POST") enviado = true;
      return route.fallback();
    });
    await abrirDialogo(app);
    await buscarDireccion(app, "Calle inventada 999", "Bogotá");
    await expect(dialogo(app).getByText("No encontré esa dirección. Revisa que tenga calle, número y ciudad.")).toBeVisible();
    await expect(enviar(app)).toBeDisabled();
    expect(enviado).toBe(false);
  });

  test("sin llave o con el mapa caído, el servidor lo explica y los lugares guardados siguen ahí", async ({ app }) => {
    await simularBusqueda(app, { status: 503, message: "La búsqueda de direcciones no está configurada. Avisa a quien administra el CRM." });
    await abrirDialogo(app);
    await buscarDireccion(app);
    await expect(dialogo(app).getByRole("alert").filter({ hasText: /no está configurada/ })).toBeVisible();
    await dialogo(app).getByRole("tab", { name: "Lugares guardados" }).click();
    await expect(dialogo(app).getByText(/Aún no hay lugares guardados/)).toBeVisible();
  });

  test("con el límite de búsquedas alcanzado, avisa que espere", async ({ app }) => {
    await simularBusqueda(app, { status: 429, message: "Hiciste muchas búsquedas seguidas. Espera un momento y vuelve a intentar." });
    await abrirDialogo(app);
    await buscarDireccion(app);
    await expect(dialogo(app).getByRole("alert").filter({ hasText: /Espera un momento/ })).toBeVisible();
    await expect(dialogo(app)).toBeVisible();
  });

  test("si el servidor rechaza el envío, se avisa y el diálogo queda abierto para reintentar", async ({ app }) => {
    await simularBusqueda(app, [EXACTA]);
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({ status: 422, json: { message: "No se envió porque la ventana de 24 h cerró. Envía una plantilla.", code: "WINDOW_CLOSED" } });
    });
    await abrirDialogo(app);
    await buscarDireccion(app);
    await enviar(app).click();
    await expect(app.getByText(/La ventana de 24 h cerró/)).toBeVisible();
    await expect(dialogo(app)).toBeVisible();
  });
});
