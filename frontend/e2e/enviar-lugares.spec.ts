import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Lugares guardados dentro de «Enviar ubicación»: el equipo ve la lista y manda uno; dueño, administrador y gerente
 * además guardan (desde «Lugar nuevo», tras buscar) y borran. Los servidores se simulan: no se llama a Google ni se manda nada.
 */
type Lugar = { id: string; name: string; latitude: number; longitude: number; address: string | null };
const OFICINA: Lugar = { id: "p1", name: "Oficina", latitude: 4.6533, longitude: -74.0836, address: "Calle 1 # 2-3, Bogotá" };
const BODEGA: Lugar = { id: "p2", name: "Bodega", latitude: 4.7, longitude: -74.1, address: null };
const ENCONTRADA = { address: "Cl. 80 #7-1, Bogotá, Colombia", latitude: 4.65, longitude: -74.08, exact: true };

const clip = (page: Page) => page.getByRole("button", { name: "Adjuntar un archivo" });
const dialogo = (page: Page) => page.getByRole("dialog", { name: "Enviar ubicación" });
const guardar = (page: Page) => dialogo(page).getByRole("button", { name: "Guardar este lugar" });
const nombreAGuardar = (page: Page) => dialogo(page).getByLabel("Nombre del lugar (opcional)");
const rutaDeLugares = /\/api\/saved-places(\/[a-z0-9]+)?$/;
const rutaDeEnvio = /\/api\/conversations\/[a-z0-9]+\/messages$/;

/** Un servidor de lugares de mentira: lista, alta y baja sobre un arreglo en memoria. */
async function simularLugares(page: Page, iniciales: Lugar[]) {
  const lugares = [...iniciales];
  const pedidos: { metodo: string; cuerpo: unknown }[] = [];
  await page.route(rutaDeLugares, async (route) => {
    const req = route.request();
    pedidos.push({ metodo: req.method(), cuerpo: req.method() === "POST" ? req.postDataJSON() : undefined });
    if (req.method() === "GET") return route.fulfill({ json: lugares });
    if (req.method() === "POST") {
      const nuevo = { id: `p${lugares.length + 10}`, address: null, ...req.postDataJSON() };
      lugares.push(nuevo);
      return route.fulfill({ status: 201, json: nuevo });
    }
    if (req.method() === "DELETE") {
      const id = req.url().split("/").pop();
      const i = lugares.findIndex((l) => l.id === id);
      if (i >= 0) lugares.splice(i, 1);
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fallback();
  });
  return pedidos;
}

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

async function abrirDialogo(page: Page) {
  await permitirEscribir(page);
  await page.route(/\/api\/places\/search$/, (route) => route.fulfill({ json: [ENCONTRADA] }));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByPlaceholder(/Escribe un mensaje|Nota visible/)).toBeVisible();
  await clip(page).click();
  await page.getByRole("menuitem", { name: /Ubicación/ }).click();
  await expect(dialogo(page)).toBeVisible();
  await dialogo(page).getByRole("tab", { name: "Lugares guardados" }).click();
}

/** Pasa a «Lugar nuevo» y busca la dirección simulada, para tener un resultado que guardar. */
async function buscarLugarNuevo(page: Page) {
  await dialogo(page).getByRole("tab", { name: "Lugar nuevo" }).click();
  await dialogo(page).getByLabel("Dirección", { exact: true }).fill("Calle 80 # 7-1");
  await dialogo(page).getByLabel("Ciudad", { exact: true }).fill("Bogotá");
  await dialogo(page).getByRole("button", { name: "Buscar en el mapa" }).click();
  await expect(dialogo(page).getByText(ENCONTRADA.address)).toBeVisible();
}

function ubicacionEnviada(payload: Record<string, unknown>, body: string | null) {
  return { id: "loc-1", conversationId: "x", direction: "OUTBOUND", senderType: "USER", senderUserId: "u", type: "LOCATION", body, mediaUrl: null, payload, templateName: null, status: "SENT", error: null, aiModel: null, createdAt: new Date().toISOString() };
}

test.describe("Lugares guardados: ver y mandar", () => {
  test("la lista muestra los lugares; elegir uno habilita enviar, sin ver coordenadas", async ({ app }) => {
    await simularLugares(app, [OFICINA, BODEGA]);
    await abrirDialogo(app);
    await expect(dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" })).toBeVisible();
    await expect(dialogo(app).getByRole("button", { name: "Usar el lugar Bodega" })).toBeVisible();
    await expect(dialogo(app).getByRole("button", { name: "Enviar ubicación" })).toBeDisabled();
    await dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" }).click();
    await expect(dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" })).toHaveAttribute("aria-pressed", "true");
    await expect(dialogo(app).getByRole("button", { name: "Enviar ubicación" })).toBeEnabled();
    await expect(dialogo(app).getByText(/4\.6533/)).toHaveCount(0);
  });

  test("elegir un lugar y enviar manda una ubicación con su nombre y dirección", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      pedido = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.6533, lng: -74.0836, name: "Oficina", address: "Calle 1 # 2-3, Bogotá" }, "Oficina · Calle 1 # 2-3, Bogotá") });
    });
    await simularLugares(app, [OFICINA]);
    await abrirDialogo(app);
    await dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" }).click();
    await dialogo(app).getByRole("button", { name: "Enviar ubicación" }).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(pedido!.postDataJSON()).toMatchObject({ type: "LOCATION", latitude: 4.6533, longitude: -74.0836, name: "Oficina", address: "Calle 1 # 2-3, Bogotá" });
  });

  test("un lugar sin dirección se envía solo con su nombre", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(rutaDeEnvio, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      pedido = route.request();
      return route.fulfill({ status: 201, json: ubicacionEnviada({ lat: 4.7, lng: -74.1, name: "Bodega" }, "Bodega") });
    });
    await simularLugares(app, [OFICINA, BODEGA]);
    await abrirDialogo(app);
    await dialogo(app).getByRole("button", { name: "Usar el lugar Bodega" }).click();
    await dialogo(app).getByRole("button", { name: "Enviar ubicación" }).click();
    await expect(dialogo(app)).toHaveCount(0);
    expect(pedido!.postDataJSON()).toMatchObject({ latitude: 4.7, longitude: -74.1, name: "Bodega" });
    expect(pedido!.postDataJSON().address).toBeUndefined();
  });

  test("sin lugares guardados lo explica en una frase", async ({ app }) => {
    await simularLugares(app, []);
    await abrirDialogo(app);
    await expect(dialogo(app).getByText(/Aún no hay lugares guardados/)).toBeVisible();
  });
});

test.describe("Lugares guardados: guardar y borrar (gerente)", () => {
  test("tras buscar, «Guardar este lugar» manda nombre y coordenadas y el lugar aparece en la lista", async ({ app }) => {
    const pedidos = await simularLugares(app, []);
    await abrirDialogo(app);
    await buscarLugarNuevo(app);
    await nombreAGuardar(app).fill("  Sucursal Norte ");
    await guardar(app).click();
    await expect.poll(() => pedidos.some((p) => p.metodo === "POST")).toBe(true);
    const alta = pedidos.find((p) => p.metodo === "POST");
    expect(alta?.cuerpo).toEqual({ name: "Sucursal Norte", latitude: 4.65, longitude: -74.08, address: ENCONTRADA.address });
    await dialogo(app).getByRole("tab", { name: "Lugares guardados" }).click();
    await expect(dialogo(app).getByRole("button", { name: "Usar el lugar Sucursal Norte" })).toBeVisible();
  });

  test("sin resultado o sin nombre no deja guardar", async ({ app }) => {
    await simularLugares(app, []);
    await abrirDialogo(app);
    await dialogo(app).getByRole("tab", { name: "Lugar nuevo" }).click();
    await expect(guardar(app)).toHaveCount(0);
    await buscarLugarNuevo(app);
    await expect(guardar(app)).toBeDisabled();
    await nombreAGuardar(app).fill("Oficina");
    await expect(guardar(app)).toBeEnabled();
  });

  test("si el servidor rechaza el nombre repetido, se avisa y el diálogo sigue abierto", async ({ app }) => {
    await simularLugares(app, [OFICINA]);
    await app.route(rutaDeLugares, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({ status: 409, json: { message: "Ya hay un lugar guardado con ese nombre" } });
    });
    await abrirDialogo(app);
    await buscarLugarNuevo(app);
    await nombreAGuardar(app).fill("Oficina");
    await guardar(app).click();
    await expect(app.getByText("Ya hay un lugar guardado con ese nombre")).toBeVisible();
    await expect(dialogo(app)).toBeVisible();
  });

  test("borrar un lugar lo quita de la lista", async ({ app }) => {
    const pedidos = await simularLugares(app, [OFICINA, BODEGA]);
    await abrirDialogo(app);
    await dialogo(app).getByRole("button", { name: "Borrar el lugar Bodega" }).click();
    await expect(dialogo(app).getByRole("button", { name: "Usar el lugar Bodega" })).toHaveCount(0);
    await expect(dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" })).toBeVisible();
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(true);
  });
});

test.describe("Lugares guardados: zona aproximada y reinicio", () => {
  test("una zona aproximada no se guarda hasta confirmar", async ({ app }) => {
    await simularLugares(app, []);
    await abrirDialogo(app);
    await app.route(/\/api\/places\/search$/, (route) => route.fulfill({ json: [{ ...ENCONTRADA, exact: false }] }));
    await buscarLugarNuevo(app);
    await nombreAGuardar(app).fill("Zona");
    await expect(guardar(app)).toBeDisabled();
    await dialogo(app).getByRole("checkbox", { name: /Entiendo.*enviar/ }).check();
    await expect(guardar(app)).toBeEnabled();
  });

  test("al cancelar y reabrir no queda ningún lugar elegido", async ({ app }) => {
    await simularLugares(app, [OFICINA]);
    await abrirDialogo(app);
    await dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" }).click();
    await expect(dialogo(app).getByRole("button", { name: "Enviar ubicación" })).toBeEnabled();
    await dialogo(app).getByRole("button", { name: "Cancelar" }).click();
    await clip(app).click();
    await app.getByRole("menuitem", { name: /Ubicación/ }).click();
    await dialogo(app).getByRole("tab", { name: "Lugares guardados" }).click();
    await expect(dialogo(app).getByRole("button", { name: "Enviar ubicación" })).toBeDisabled();
    await expect(dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" })).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("Lugares guardados: el propietario también guarda y borra", () => {
  test.use({ rol: "propietario" });

  test("ve «Guardar este lugar» y el borrar de cada lugar", async ({ app }) => {
    await simularLugares(app, [OFICINA]);
    await abrirDialogo(app);
    await expect(dialogo(app).getByRole("button", { name: "Borrar el lugar Oficina" })).toBeVisible();
    await buscarLugarNuevo(app);
    await nombreAGuardar(app).fill("Nuevo");
    await expect(guardar(app)).toBeEnabled();
  });
});

test.describe("Lugares guardados: un asesor solo los usa", () => {
  test.use({ rol: "asesor" });

  test("ve y usa la lista, busca y envía, pero no ve «Guardar este lugar» ni borrar", async ({ app }) => {
    await simularLugares(app, [OFICINA]);
    await abrirDialogo(app);
    await dialogo(app).getByRole("button", { name: "Usar el lugar Oficina" }).click();
    await expect(dialogo(app).getByRole("button", { name: "Enviar ubicación" })).toBeEnabled();
    await expect(dialogo(app).getByRole("button", { name: /Borrar el lugar/ })).toHaveCount(0);
    await buscarLugarNuevo(app);
    await expect(dialogo(app).getByRole("button", { name: "Enviar ubicación" })).toBeEnabled();
    await expect(guardar(app)).toHaveCount(0);
  });
});
