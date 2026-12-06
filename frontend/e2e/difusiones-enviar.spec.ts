import { mkdirSync } from "node:fs";
import type { APIRequestContext, Browser, Locator, Page, Route } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * Difusiones, asistente de cuatro pasos (T14): plantilla, datos, audiencia, revisar y enviar o programar; y la marca
 * «Difusión: nombre» en el chat.
 *
 * Qué va contra el servidor de verdad y qué va fingido (NINGUNA prueba envía algo de verdad):
 *  - REAL: las listas de números, plantillas, etiquetas, etapas y responsables; el conteo de la audiencia y su cambio
 *    con los filtros (`POST /api/broadcasts/preview`); programar a más de 150 días, verla en la lista como «Programada»
 *    y cancelarla (siempre en `finally`).
 *  - FINGIDO: `POST /api/broadcasts` de «Enviar ahora» y de los errores (el cuerpo que se manda se comprueba exacto);
 *    el resumen con excluidos, el tope y la audiencia vacía (la vista previa responde con la forma exacta del servidor);
 *    una plantilla con imagen y la biblioteca (la base de demostración no tiene ninguna); los mensajes del chat.
 *  - Red de seguridad: todo `POST /api/broadcasts` que no sea una programada a más de 150 días Y con un nombre que
 *    empiece por «E2E real » se corta en el navegador y la prueba falla si llegó a salir uno.
 */

const CAPTURAS = "e2e/capturas/difusiones-enviar";
mkdirSync(CAPTURAS, { recursive: true });

const CASILLA = "Confirmo que tengo permiso de estas personas para escribirles y que soy responsable de este envío";
const DIA = 86_400_000;

/** Un día de Colombia a `dias` días de hoy (`AAAA-MM-DD`): las fechas de las pruebas se calculan, no se escriben fijas. */
const enDias = (dias: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(Date.now() + dias * DIA));
const FECHA_FUTURA = enDias(30);
const FECHA_LEJANA = enDias(500);
const FECHA_PASADA = enDias(-30);

/** Todo lo que programan las pruebas contra el servidor real lleva este comienzo, y es lo único que la red de seguridad deja pasar. */
const PREFIJO_REAL = "E2E real ";
const PREFIJOS_DE_PRUEBA = [PREFIJO_REAL, "E2E ", "Prueba T14 "];

// ───────────── Ayudantes del servidor real ─────────────

function cabeceras(rol: Rol) {
  const sesion = JSON.parse(sesionDe(rol)) as { accessToken: string; user: { accounts: { id: string }[] } };
  return { authorization: `Bearer ${sesion.accessToken}`, "x-account-id": sesion.user.accounts[0].id, "content-type": "application/json" };
}

const leer = async <T>(request: APIRequestContext, ruta: string, rol: Rol = "propietario") => (await (await request.get(`/api${ruta}`, { headers: cabeceras(rol) })).json()) as T;

async function canalVentas(request: APIRequestContext) {
  const canal = (await leer<{ id: string; name: string }[]>(request, "/channels")).find((c) => c.name === "WhatsApp Ventas");
  if (!canal) throw new Error("Falta el canal «WhatsApp Ventas» de la base de demostración");
  return canal;
}

async function etiqueta(request: APIRequestContext, nombre: string) {
  const t = (await leer<{ id: string; name: string }[]>(request, "/tags")).find((x) => x.name === nombre);
  if (!t) throw new Error(`Falta la etiqueta «${nombre}»`);
  return t;
}

async function etapa(request: APIRequestContext, nombre: string) {
  const pipelines = await leer<{ stages: { id: string; name: string }[] }[]>(request, "/pipeline");
  const e = pipelines.flatMap((p) => p.stages).find((s) => s.name === nombre);
  if (!e) throw new Error(`Falta la etapa «${nombre}»`);
  return e;
}

/** Lo que el servidor cuenta para esta audiencia: la verdad contra la que se compara lo que muestra la pantalla. */
async function conteoReal(request: APIRequestContext, channelId: string, audience: object) {
  const res = await request.post("/api/broadcasts/preview", { headers: cabeceras("propietario"), data: { name: "x", channelId, template: { name: "aviso_horario", language: "es" }, variables: {}, audience } });
  expect(res.status()).toBe(200);
  return (await res.json()) as { recipients: number; excluded: Record<string, number>; cap: number; over: number; missing: string[] };
}

async function cancelarPorNombre(request: APIRequestContext, nombre: string) {
  const { broadcasts } = await leer<{ broadcasts: { id: string; name: string; status: string }[] }>(request, "/broadcasts");
  for (const b of broadcasts.filter((x) => x.name === nombre && (x.status === "SCHEDULED" || x.status === "SENDING"))) {
    await request.post(`/api/broadcasts/${b.id}/cancel`, { headers: cabeceras("propietario") }).catch(() => undefined);
  }
}

/** Cancela todo lo programado que dejaron pruebas anteriores (con cualquiera de los nombres de prueba, también los viejos). */
async function barrerPruebas(request: APIRequestContext) {
  const { broadcasts } = await leer<{ broadcasts: { id: string; name: string; status: string }[] }>(request, "/broadcasts");
  for (const b of broadcasts.filter((x) => x.status === "SCHEDULED" && PREFIJOS_DE_PRUEBA.some((p) => x.name.startsWith(p)))) {
    await request.post(`/api/broadcasts/${b.id}/cancel`, { headers: cabeceras("propietario") }).catch(() => undefined);
  }
}

// ───────────── Red de seguridad y ayudantes del navegador ─────────────

interface Salida {
  /** Todo `POST /api/broadcasts` que la pantalla mandó (lo haya contestado un doble o el servidor). */
  envios: { cuerpo: Record<string, unknown>; url: string }[];
  /** Los que habrían llegado al servidor real sin ser una programada de prueba a futuro lejano: la prueba debe fallar. */
  peligrosos: Record<string, unknown>[];
}

const esCrear = (url: string) => /\/api\/broadcasts(\?.*)?$/.test(url);
const esVistaPrevia = (url: string) => /\/api\/broadcasts\/preview$/.test(url);

/** Instala la red de seguridad. Se registra primero: lo que cada prueba registre después tiene prioridad. */
async function protegerEnvios(page: Page): Promise<Salida> {
  const salida: Salida = { envios: [], peligrosos: [] };
  page.on("request", (r) => {
    if (r.method() === "POST" && esCrear(r.url())) salida.envios.push({ cuerpo: r.postDataJSON() as Record<string, unknown>, url: r.url() });
  });
  await page.route(/\/api\/broadcasts(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const cuerpo = route.request().postDataJSON() as { at?: string; name?: string };
    // Solo pasa lo que es de prueba (nombre propio) Y está a más de 150 días: ni un nombre cualquiera ni una fecha cercana.
    const lejos = typeof cuerpo.at === "string" && new Date(cuerpo.at).getTime() - Date.now() > 150 * DIA;
    if (lejos && typeof cuerpo.name === "string" && cuerpo.name.startsWith(PREFIJO_REAL)) return route.continue();
    salida.peligrosos.push(cuerpo);
    return route.fulfill({ status: 500, json: { message: "BLOQUEADO por la prueba: no se envía nada de verdad" } });
  });
  return salida;
}

/** Responde `POST /api/broadcasts` con lo que diga `responder` y apunta el cuerpo (el doble de «crear»). */
async function crearFingido(page: Page, responder: (cuerpo: Record<string, unknown>, intento: number) => { status: number; json?: unknown } | "red") {
  let intento = 0;
  await page.route(/\/api\/broadcasts(\?.*)?$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const r = responder(route.request().postDataJSON() as Record<string, unknown>, ++intento);
    if (r === "red") return route.abort("connectionreset");
    return route.fulfill({ status: r.status, json: r.json ?? {} });
  });
}

interface Resumen {
  missing?: string[];
  recipients: number;
  excluded?: { NO_IDENTIFIER?: number; OPTED_OUT?: number; BLOCKED?: number };
  cap?: number;
  over?: number;
}

/** Responde la vista previa con la forma exacta del servidor y apunta cada cuerpo que llegó. */
async function vistaPreviaFingida(page: Page, respuesta: Resumen | ((cuerpo: Record<string, unknown>) => Resumen)) {
  const cuerpos: Record<string, unknown>[] = [];
  await page.route(/\/api\/broadcasts\/preview$/, (route) => {
    const cuerpo = route.request().postDataJSON() as Record<string, unknown>;
    cuerpos.push(cuerpo);
    const r = typeof respuesta === "function" ? respuesta(cuerpo) : respuesta;
    const cap = r.cap ?? 5000;
    const over = r.over ?? Math.max(0, r.recipients - cap);
    return route.fulfill({
      json: { missing: [...(r.missing ?? []), ...(over > 0 ? ["AUDIENCE_TOO_LARGE"] : [])], recipients: r.recipients, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0, ...r.excluded }, cap, over },
    });
  });
  return cuerpos;
}

/** La plantilla tal como la entrega `GET /api/templates` (la lista de la empresa, con su estructura). */
const plantilla = (id: string, name: string, estado: string, over: { body?: string; slots?: number; headerSlot?: boolean; media?: "IMAGE" | "VIDEO" | "DOCUMENT"; mediaFija?: "IMAGE"; unsupported?: string; wabaId?: string; category?: string } = {}) => {
  const slots = [
    ...(over.headerSlot ? [{ key: "header.1", component: "header", name: "1" }] : []),
    ...Array.from({ length: over.slots ?? 0 }, (_, i) => ({ key: `body.${i + 1}`, component: "body", name: String(i + 1) })),
  ];
  return {
    id,
    name,
    language: "es",
    category: over.category ?? "MARKETING",
    body: over.body ?? "Hola",
    status: estado,
    wabaId: over.wabaId ?? "",
    metaId: null,
    components: null,
    media: null,
    channels: [],
    structure: { body: over.body ?? "Hola", buttons: [], slots, ...(over.media ? { headerMedia: over.media, needsMedia: true } : {}), ...(over.mediaFija ? { headerMedia: over.mediaFija } : {}), ...(over.unsupported ? { unsupported: over.unsupported } : {}) },
  };
};

/** Suma plantillas inventadas a las reales de la cuenta (las reales siguen viniendo del servidor). */
async function conPlantillas(page: Page, extras: ReturnType<typeof plantilla>[]) {
  await page.route(/\/api\/templates$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const reales = (await (await route.fetch()).json()) as unknown[];
    return route.fulfill({ json: [...reales, ...extras] });
  });
}

/** Pone un valor como lo haría un pegado que se saltara el límite de la caja (Playwright `fill` sí respeta `maxLength`). */
const ponerSinLimite = (campo: Locator, valor: string) =>
  campo.evaluate((el, v) => {
    const c = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(c, v);
    c.dispatchEvent(new Event("input", { bubbles: true }));
  }, valor);

/** Una página con el navegador en otra zona horaria (Tokio), con la misma sesión y la misma red de seguridad. */
async function enTokio(browser: Browser, app: Page, usar: (tokio: Page, salidaPropia: Salida) => Promise<void>) {
  const contexto = await browser.newContext({ timezoneId: "Asia/Tokyo", locale: "es-CO", viewport: app.viewportSize() ?? undefined });
  const tokio = await contexto.newPage();
  await tokio.addInitScript(() => {
    window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
    window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
  });
  await tokio.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("propietario") }));
  const propia = await protegerEnvios(tokio);
  try {
    await usar(tokio, propia);
  } finally {
    await contexto.close();
  }
  expect(propia.peligrosos).toEqual([]);
}

const siguiente = (page: Page) => page.getByRole("button", { name: "Siguiente", exact: true });
const atras = (page: Page) => page.getByRole("button", { name: "Atrás", exact: true });

async function irANueva(page: Page) {
  await abrir(page, "/difusiones/nueva");
  await expect(page.getByRole("heading", { name: "Nueva difusión", level: 1 })).toBeVisible();
}

interface Paso1 {
  nombre?: string;
  canal?: string;
  plantilla: string;
}

async function hacerPaso1(page: Page, o: Paso1) {
  await expect(page.getByRole("heading", { name: "Plantilla", level: 2 })).toBeVisible();
  await page.getByLabel("Nombre de la difusión").fill(o.nombre ?? "Promo de prueba");
  await page.getByLabel("Número de WhatsApp").selectOption({ label: o.canal ?? "WhatsApp Ventas" });
  await page.getByRole("button", { name: new RegExp(o.plantilla, "i") }).first().click();
  await siguiente(page).click();
  await expect(page.getByRole("heading", { name: "Datos de la plantilla", level: 2 })).toBeVisible();
}

/** Dato 1 = nombre de pila del contacto, con «cliente» de reserva. */
async function datoNombre(page: Page, reserva = "cliente") {
  await page.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Dato del contacto: nombre de pila" });
  await page.getByLabel("Dato 1: texto de reserva").fill(reserva);
}

async function hacerPaso3Etiqueta(page: Page, nombre: string) {
  await expect(page.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();
  await page.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: nombre }).click();
}

/** Recorre los tres primeros pasos con datos reales y se queda en «Revisar y enviar». */
async function hastaRevisar(page: Page, o: { nombre?: string; plantilla?: string; etiqueta?: string; todos?: boolean } = {}) {
  await irANueva(page);
  const conDato = (o.plantilla ?? "reactivacion") !== "aviso_horario";
  await hacerPaso1(page, { nombre: o.nombre, plantilla: o.plantilla ?? "reactivacion" });
  if (conDato) await datoNombre(page);
  await siguiente(page).click();
  if (o.todos) {
    await page.getByRole("button", { name: "Todos los contactos", exact: true }).click();
  } else {
    await hacerPaso3Etiqueta(page, o.etiqueta ?? "Interesado");
  }
  await expect(page.getByTestId("conteo")).toContainText(/\d+ contacto/);
  await siguiente(page).click();
  await expect(page.getByRole("heading", { name: "Revisar y enviar", level: 2 })).toBeVisible();
}

const casilla = (page: Page) => page.getByRole("checkbox", { name: CASILLA });
const enviarAhora = (page: Page) => page.getByRole("button", { name: "Enviar ahora", exact: true });
const programar = (page: Page) => page.getByRole("button", { name: "Programar", exact: true });

async function foto(page: Page, nombre: string) {
  await page.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-${nombre}.png`, fullPage: true });
}

/** Una fila de `GET /api/broadcasts` (lo que devuelve `create` es la misma vista). */
const filaDeLista = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  status: "SENDING",
  cancelReason: null,
  scheduledAt: null,
  startedAt: "2026-12-05T15:00:00.000Z",
  finishedAt: null,
  createdAt: "2026-12-05T15:00:00.000Z",
  excluded: { BLOCKED: 0, OPTED_OUT: 0, NO_IDENTIFIER: 0 },
  counters: { recipients: 5, sent: 0, delivered: 0, read: 0, failed: 0, replied: 0, pending: 5 },
  percentages: { sent: 0, delivered: 0, read: 0, failed: 0, replied: 0 },
  ...over,
});

let salida: Salida;

test.beforeEach(async ({ app }) => {
  salida = await protegerEnvios(app);
});

test.afterEach(() => {
  expect(salida.peligrosos, "Salió un POST /api/broadcasts que no era una programada a futuro lejano").toEqual([]);
});

// ───────────── Quién entra ─────────────

test.describe("Sin permiso", () => {
  test.use({ rol: "observador" });

  test("el observador ve el aviso de permiso y no se le ofrece nada del asistente", async ({ app }) => {
    const peticiones: string[] = [];
    app.on("request", (r) => /\/api\/(broadcasts|templates|library)/.test(r.url()) && peticiones.push(r.url()));
    await abrir(app, "/difusiones/nueva");
    await expect(app.getByRole("heading", { name: "Nueva difusión", level: 1 })).toBeVisible();
    await expect(app.getByText("No tienes permiso para usar difusiones")).toBeVisible();
    await expect(app.getByLabel("Nombre de la difusión")).toHaveCount(0);
    expect(peticiones).toEqual([]);
  });
});

// Una persona con rol de asesor: el rol alcanzaría, lo que decide es el permiso de difusiones.
test.describe("Paleta de comandos según el permiso", () => {
  test.use({ rol: "asesor" });

  const abrirPaleta = async (app: Page) => {
    await abrir(app, "/inicio");
    await app.keyboard.press("Control+k");
    await expect(app.getByRole("dialog").getByPlaceholder(/Busca un contacto/)).toBeVisible();
    // La paleta ya listó el resto de las secciones.
    await expect(app.getByRole("dialog").getByText("Bandeja", { exact: true })).toBeVisible();
  };

  test("Ctrl K: sin el permiso de difusiones, la paleta no ofrece «Difusiones»", async ({ app }) => {
    await app.route("**/api/broadcasts/access", (route) => route.fulfill({ json: { canSend: false, canConfigure: false } }));
    await abrirPaleta(app);
    await expect(app.getByRole("dialog").getByText("Difusiones", { exact: true })).toHaveCount(0);
  });

  test("Ctrl K: con el permiso, la misma persona sí ve «Difusiones»", async ({ app }) => {
    await app.route("**/api/broadcasts/access", (route) => route.fulfill({ json: { canSend: true, canConfigure: false } }));
    await abrirPaleta(app);
    await expect(app.getByRole("dialog").getByText("Difusiones", { exact: true })).toBeVisible();
  });
});

test.describe("El asistente", () => {
  test.use({ rol: "propietario" });

  // ───────────── Paso 1: plantilla ─────────────

  test("M5: solo se ofrecen las plantillas aprobadas que Redzy sabe enviar, del número elegido", async ({ app, request }) => {
    await conPlantillas(app, [
      plantilla("x-pend", "en_revision_meta", "PENDING"),
      plantilla("x-rech", "rechazada_meta", "REJECTED"),
      plantilla("x-aut", "codigo_de_acceso", "APPROVED", { unsupported: "Las plantillas de autenticación aún no están disponibles", category: "AUTHENTICATION" }),
      plantilla("x-otra", "de_otra_cuenta", "APPROVED", { wabaId: "WABA-OTRA" }),
      plantilla("x-ok", "aprobada_extra", "APPROVED"),
    ]);
    await irANueva(app);
    // Sin número elegido no se ofrece ninguna plantilla.
    await expect(app.getByRole("button", { name: /Reactivacion/ })).toHaveCount(0);
    await app.getByLabel("Número de WhatsApp").selectOption({ label: "WhatsApp Ventas" });
    for (const ofrecida of [/Aviso horario/, /Reactivacion/, /Seguimiento general/, /Aprobada extra/]) await expect(app.getByRole("button", { name: ofrecida })).toBeVisible();
    for (const no of [/En revision meta/, /Rechazada meta/, /Codigo de acceso/, /De otra cuenta/]) await expect(app.getByRole("button", { name: no })).toHaveCount(0);
    // Solo números de WhatsApp conectados: el chat web no sale en la lista.
    const opciones = await app.getByLabel("Número de WhatsApp").locator("option").allTextContents();
    expect(opciones.join("|")).toContain("WhatsApp Ventas");
    expect(opciones.join("|")).not.toContain("Chat web");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    void request;
  });

  test("hay que poner nombre, número y plantilla para seguir; la vista previa muestra el mensaje y los datos que faltan", async ({ app, request }) => {
    const reales = await leer<{ name: string; structure: { body: string } }[]>(request, "/templates");
    const cuerpo = reales.find((t) => t.name === "reactivacion")!.structure.body;
    await irANueva(app);
    await expect(app.getByRole("button", { name: /Atrás/ })).toBeDisabled();
    await expect(siguiente(app)).toBeDisabled();
    await app.getByLabel("Nombre de la difusión").fill("Promo de prueba");
    await expect(siguiente(app)).toBeDisabled();
    await app.getByLabel("Número de WhatsApp").selectOption({ label: "WhatsApp Ventas" });
    await expect(siguiente(app)).toBeDisabled();
    await app.getByRole("button", { name: /Reactivacion/ }).click();
    await expect(siguiente(app)).toBeEnabled();
    const vista = app.getByRole("group", { name: "Vista previa" });
    // El texto de la plantilla con su hueco a la vista, sin llaves.
    await expect(vista).toContainText(cuerpo.split("{{1}}")[0].trim());
    await expect(vista).toContainText("Dato 1");
    await expect(vista).not.toContainText("{{");
    await expect(app.getByRole("listitem").filter({ hasText: "Plantilla" }).first()).toHaveAttribute("aria-current", "step");
    await foto(app, "paso1");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("cambiar de número que no tiene la plantilla elegida la quita; no se queda una elección que ya no sirve", async ({ app }) => {
    await conPlantillas(app, [plantilla("x-waba", "solo_de_otro_numero", "APPROVED", { wabaId: "WABA-OTRA" })]);
    await irANueva(app);
    await app.getByLabel("Número de WhatsApp").selectOption({ label: "WhatsApp Ventas" });
    await app.getByRole("button", { name: /Seguimiento general/ }).click();
    await app.getByLabel("Nombre de la difusión").fill("Algo");
    await expect(siguiente(app)).toBeEnabled();
    // Quitar el número deja otra vez sin plantilla.
    await app.getByLabel("Número de WhatsApp").selectOption({ index: 0 });
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByRole("button", { name: /Seguimiento general/ })).toHaveCount(0);
  });

  // ───────────── Paso 2: datos ─────────────

  test("M6 y M11: un hueco sin origen o con reserva vacía no deja avanzar; «columna del archivo» no se ofrece; la vista previa cambia con los datos", async ({ app }) => {
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "reactivacion" });
    const origen = app.getByLabel("Dato 1: de dónde sale");
    await expect(origen).toHaveValue("");
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText(/Falta:.*Dato 1/)).toBeVisible();
    // No se ofrece «columna del archivo»: la carga de archivo es otra entrega.
    const opciones = (await origen.locator("option").allTextContents()).join("|");
    expect(opciones).not.toMatch(/columna|archivo/i);
    expect(opciones).toMatch(/nombre de pila/);
    expect(opciones).toMatch(/nombre completo/);
    expect(opciones).toMatch(/Texto fijo/);

    // Dato del contacto: sin reserva no avanza.
    await origen.selectOption({ label: "Dato del contacto: nombre de pila" });
    await expect(app.getByLabel("Dato 1: texto de reserva")).toBeVisible();
    await expect(siguiente(app)).toBeDisabled();
    await app.getByLabel("Dato 1: texto de reserva").fill("   ");
    await expect(siguiente(app)).toBeDisabled();
    await app.getByLabel("Dato 1: texto de reserva").fill("cliente");
    await expect(siguiente(app)).toBeEnabled();
    const vista = app.getByRole("group", { name: "Vista previa" });
    await expect(vista).toContainText(/nombre/i);
    await expect(vista).toContainText("«cliente»");

    // Texto fijo: la vista previa lo muestra tal cual y cambia al editarlo.
    await origen.selectOption({ label: "Texto fijo" });
    await expect(siguiente(app)).toBeDisabled();
    await app.getByLabel("Dato 1: texto fijo").fill("Ana");
    await expect(vista).toContainText("Ana");
    await app.getByLabel("Dato 1: texto fijo").fill("Camila");
    await expect(vista).toContainText("Camila");
    await expect(vista).not.toContainText("Ana");
    await expect(siguiente(app)).toBeEnabled();
    await foto(app, "paso2");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("una plantilla sin datos deja avanzar y lo dice", async ({ app }) => {
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "aviso_horario" });
    await expect(app.getByText("Esta plantilla no pide datos")).toBeVisible();
    await expect(siguiente(app)).toBeEnabled();
  });

  test("M10: si la plantilla pide imagen y no tiene fija, hay que elegirla o subirla de la biblioteca; sin ella no se avanza", async ({ app }) => {
    await conPlantillas(app, [plantilla("x-img", "promo_con_imagen", "APPROVED", { body: "Mira nuestra promo", media: "IMAGE" })]);
    const biblioteca = [
      { id: "f-doc", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "catalogo.pdf", sizeBytes: 1000, createdAt: "2026-12-01T10:00:00.000Z" },
      { id: "f-img", kind: "IMAGE", mimeType: "image/png", fileName: "promo.png", sizeBytes: 2000, createdAt: "2026-12-02T10:00:00.000Z" },
    ];
    await app.route(/\/api\/library$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: biblioteca }) : route.fallback()));
    await app.route(/\/api\/library\/[^/]+\/file$/, (route) => route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
    const previas = await vistaPreviaFingida(app, { recipients: 5 });

    await irANueva(app);
    await hacerPaso1(app, { plantilla: "promo_con_imagen" });
    await expect(app.getByText("Esta plantilla lleva una imagen")).toBeVisible();
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText(/Falta:.*la imagen/)).toBeVisible();
    const archivos = app.getByRole("group", { name: "Archivos de la biblioteca" });
    // Solo se ofrecen del tipo que pide la plantilla.
    await expect(archivos.getByRole("button", { name: /promo\.png/ })).toBeVisible();
    await expect(archivos.getByRole("button", { name: /catalogo\.pdf/ })).toHaveCount(0);
    await archivos.getByRole("button", { name: /promo\.png/ }).click();
    await expect(siguiente(app)).toBeEnabled();
    await expect(app.getByRole("group", { name: "Vista previa" })).toContainText("promo.png");
    await foto(app, "paso2-con-imagen");
    await siguiente(app).click();

    await app.getByRole("button", { name: "Todos los contactos", exact: true }).click();
    await expect(app.getByTestId("conteo")).toContainText("5 contactos");
    // La misma imagen para todos: va en la definición como `mediaFileId`.
    expect(previas.at(-1)).toMatchObject({ mediaFileId: "f-img", audience: { all: true } });
    // Quitarla vuelve a bloquear el paso 2.
    await atras(app).click();
    await app.getByRole("button", { name: "Quitar la imagen" }).click();
    await expect(siguiente(app)).toBeDisabled();
  });

  test("subir un archivo nuevo lo guarda en la biblioteca y lo deja elegido", async ({ app }) => {
    await conPlantillas(app, [plantilla("x-img", "promo_con_imagen", "APPROVED", { media: "IMAGE" })]);
    const subidas: string[] = [];
    await app.route(/\/api\/library$/, (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: subidas.length ? [{ id: "f-nueva", kind: "IMAGE", mimeType: "image/png", fileName: "nueva.png", sizeBytes: 68, createdAt: "2026-12-05T10:00:00.000Z" }] : [] });
      subidas.push(route.request().headers()["x-file-name"] ?? "");
      return route.fulfill({ status: 201, json: { id: "f-nueva", kind: "IMAGE", mimeType: "image/png", fileName: "nueva.png", sizeBytes: 68, createdAt: "2026-12-05T10:00:00.000Z" } });
    });
    await app.route(/\/api\/library\/[^/]+\/file$/, (route) => route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "promo_con_imagen" });
    await expect(app.getByText("No hay imágenes en tu biblioteca")).toBeVisible();
    await app.getByLabel("Subir un archivo nuevo").setInputFiles({ name: "nueva.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
    await expect(siguiente(app)).toBeEnabled();
    expect(subidas).toEqual(["nueva.png"]);
    // Uno que no es del tipo pedido se rechaza en pantalla, sin subirlo.
    await app.getByLabel("Subir un archivo nuevo").setInputFiles({ name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("hola") });
    await expect(app.getByRole("alert").filter({ hasText: /debe ser/ })).toBeVisible();
    expect(subidas).toEqual(["nueva.png"]);
  });

  // ───────────── Paso 3: audiencia ─────────────

  test("M12: el conteo sale del servidor y cambia con los filtros, que se cruzan", async ({ app, request }) => {
    const canal = await canalVentas(request);
    const tag = await etiqueta(request, "Interesado");
    const fase = await etapa(request, "Calificado");
    const todos = await conteoReal(request, canal.id, { all: true });
    const porEtiqueta = await conteoReal(request, canal.id, { filters: { tagIds: [tag.id] } });
    const cruzado = await conteoReal(request, canal.id, { filters: { tagIds: [tag.id], stageIds: [fase.id] } });
    expect(porEtiqueta.recipients).toBeLessThanOrEqual(todos.recipients);
    expect(cruzado.recipients).toBeLessThanOrEqual(porEtiqueta.recipients);

    const previas: Record<string, unknown>[] = [];
    app.on("request", (r) => esVistaPrevia(r.url()) && previas.push(r.postDataJSON() as Record<string, unknown>));
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "aviso_horario" });
    await siguiente(app).click();
    await expect(app.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();

    // Sin ningún filtro y sin «todos»: no hay conteo, no se avanza y no se le pregunta nada al servidor.
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText("Elige al menos un filtro")).toBeVisible();
    expect(previas).toEqual([]);

    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await expect(app.getByTestId("conteo")).toContainText(`${porEtiqueta.recipients} contacto`);
    await expect(siguiente(app)).toBeEnabled();
    expect(previas.at(-1)).toMatchObject({ audience: { filters: { tagIds: [tag.id] } } });

    await app.getByRole("group", { name: "Etapa del embudo" }).getByRole("button", { name: "Calificado" }).click();
    await expect(app.getByTestId("conteo")).toContainText(`${cruzado.recipients} contacto`);
    expect(previas.at(-1)).toMatchObject({ audience: { filters: { tagIds: [tag.id], stageIds: [fase.id] } } });
    await foto(app, "paso3-filtros");
    expect(await desplazamientoHorizontal(app)).toBe(0);

    // «Todos los contactos» es una opción aparte: va sola, sin filtros.
    await app.getByRole("button", { name: "Todos los contactos", exact: true }).click();
    await expect(app.getByTestId("conteo")).toContainText(`${todos.recipients} contacto`);
    expect(previas.at(-1)!.audience).toEqual({ all: true });
    await foto(app, "paso3-todos");
    // Volver a filtrar no pierde lo que ya estaba puesto.
    await app.getByRole("button", { name: "Con filtros", exact: true }).click();
    await expect(app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" })).toHaveAttribute("aria-pressed", "true");
    // Quitar los filtros deja otra vez sin audiencia.
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await app.getByRole("group", { name: "Etapa del embudo" }).getByRole("button", { name: "Calificado" }).click();
    await expect(siguiente(app)).toBeDisabled();
  });

  test("responsable, número por el que habló y fecha del último mensaje también filtran, con la fecha en hora de Colombia", async ({ app, request }) => {
    const canal = await canalVentas(request);
    const previas = await vistaPreviaFingida(app, { recipients: 3 });
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "aviso_horario" });
    await siguiente(app).click();
    await app.getByRole("group", { name: "Responsable" }).getByRole("button", { name: /Valentina Ruiz/ }).click();
    await app.getByRole("group", { name: "Número de WhatsApp por el que habló" }).getByRole("button", { name: "WhatsApp Ventas" }).click();
    await app.getByLabel("Último mensaje antes de").fill("2026-12-01");
    await app.getByLabel("Último mensaje después de").fill("2026-06-30");
    await expect(app.getByTestId("conteo")).toContainText("3 contactos");
    const f = (previas.at(-1)!.audience as { filters: Record<string, unknown> }).filters;
    expect(f.channelIds).toEqual([canal.id]);
    expect((f.ownerIds as string[]).length).toBe(1);
    // «Antes del 1 de diciembre» = antes de que empiece ese día en Colombia; «después del 30 de junio» = desde que termina ese día.
    expect(f.lastMessage).toEqual({ before: "2026-12-01T00:00:00-05:00", after: "2026-07-01T00:00:00-05:00" });
  });

  test("al marcar varios filtros seguidos solo se pregunta cuando la persona se detiene", async ({ app }) => {
    const previas: unknown[] = [];
    app.on("request", (r) => esVistaPrevia(r.url()) && previas.push(r.postDataJSON()));
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "aviso_horario" });
    await siguiente(app).click();
    const etiquetas = app.getByRole("group", { name: "Etiquetas" });
    for (const t of ["Interesado", "Listo para comprar", "Pregunta precio"]) await etiquetas.getByRole("button", { name: t }).click();
    await expect(app.getByTestId("conteo")).toContainText(/\d+ contacto/);
    expect(previas.length).toBe(1);
  });

  // ───────────── Paso 4: revisar y enviar ─────────────

  test("M19: el resumen dice cuántos reciben, cuántos quedan fuera y por qué; no hay desplazamiento horizontal", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 90, excluded: { NO_IDENTIFIER: 5, OPTED_OUT: 3, BLOCKED: 2 } });
    await hastaRevisar(app, { nombre: "Promo de diciembre" });
    const resumen = app.getByRole("region", { name: "Resumen" });
    await expect(resumen).toContainText("Promo de diciembre");
    await expect(resumen).toContainText("WhatsApp Ventas");
    await expect(resumen).toContainText("Reactivacion");
    await expect(resumen.getByRole("group", { name: "Vista previa" })).toBeVisible();
    await expect(resumen.getByTestId("destinatarios")).toContainText("90 personas");
    await expect(resumen.getByTestId("fuera")).toContainText("10 personas");
    await expect(resumen.getByTestId("fuera")).toContainText("5 sin número de WhatsApp");
    await expect(resumen.getByTestId("fuera")).toContainText("3 dados de baja");
    await expect(resumen.getByTestId("fuera")).toContainText("2 bloqueados");
    await expect(resumen).not.toContainText(/NO_IDENTIFIER|OPTED_OUT|BLOCKED/);
    await expect(enviarAhora(app)).toBeEnabled();
    await foto(app, "paso4");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("sin nadie fuera, el resumen lo dice así", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 12 });
    await hastaRevisar(app);
    await expect(app.getByTestId("fuera")).toContainText("Nadie queda fuera");
  });

  test("tope superado: se explica en claro con el tope y lo que sobra, y no deja enviar ni programar", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 300, cap: 250, over: 50 });
    await hastaRevisar(app);
    await expect(app.getByRole("alert").filter({ hasText: "Esta difusión admite hasta 250 destinatarios; sobran 50. Ajusta los filtros." })).toBeVisible();
    await expect(enviarAhora(app)).toBeDisabled();
    await expect(programar(app)).toBeDisabled();
    await foto(app, "paso4-tope");
    expect(salida.envios).toEqual([]);
  });

  test("M21: audiencia vacía: lo dice y no deja enviar ni programar", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 0, excluded: { OPTED_OUT: 2 } });
    await hastaRevisar(app);
    await expect(app.getByRole("alert").filter({ hasText: "La audiencia no tiene a nadie a quien enviar" })).toBeVisible();
    await expect(enviarAhora(app)).toBeDisabled();
    await expect(programar(app)).toBeDisabled();
    expect(salida.envios).toEqual([]);
  });

  test("la plantilla que ya no está aprobada se avisa en el resumen y no deja enviar", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 4, missing: ["TEMPLATE"] });
    await hastaRevisar(app);
    await expect(app.getByRole("alert").filter({ hasText: "La plantilla ya no está aprobada por Meta" })).toBeVisible();
    await expect(enviarAhora(app)).toBeDisabled();
    await expect(programar(app)).toBeDisabled();
  });

  test("M20: sin la casilla, Enviar ahora y Programar no hacen nada y piden marcarla; el texto es exacto", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    await hastaRevisar(app);
    await expect(app.getByText(CASILLA, { exact: true })).toBeVisible();
    await expect(casilla(app)).not.toBeChecked();
    await app.getByLabel("Fecha").fill(FECHA_FUTURA);
    await app.getByLabel("Hora (hora de Colombia)").fill("15:30");
    await enviarAhora(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "Marca la casilla" })).toBeVisible();
    await expect(app.getByRole("dialog")).toHaveCount(0);
    await programar(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "Marca la casilla" })).toBeVisible();
    expect(salida.envios).toEqual([]);
    await foto(app, "paso4-sin-casilla");
    // Marcarla quita el aviso.
    await casilla(app).check();
    await expect(app.getByRole("alert").filter({ hasText: "Marca la casilla" })).toHaveCount(0);
  });

  test("M24: programar con fecha pasada se rechaza en pantalla, sin mandar nada", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    await hastaRevisar(app);
    await casilla(app).check();
    await programar(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "Elige la fecha y la hora" })).toBeVisible();
    await app.getByLabel("Fecha").fill(FECHA_PASADA);
    await app.getByLabel("Hora (hora de Colombia)").fill("09:00");
    await programar(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "ya pasó" })).toBeVisible();
    expect(salida.envios).toEqual([]);
  });

  test("lo que rechaza el servidor al programar también se muestra: hora pasada, a más de un año", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    const respuestas = [
      { status: 422, json: { message: "La hora elegida ya pasó", code: "SCHEDULE_IN_PAST" } },
      { status: 422, json: { message: "La hora elegida está a más de un año", code: "SCHEDULE_TOO_FAR" } },
    ];
    await crearFingido(app, (_c, n) => respuestas[n - 1]);
    await hastaRevisar(app);
    await casilla(app).check();
    await app.getByLabel("Fecha").fill(FECHA_FUTURA);
    await app.getByLabel("Hora (hora de Colombia)").fill("15:30");
    await programar(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "Esa fecha y hora ya pasó" })).toBeVisible();
    await app.getByLabel("Fecha").fill(FECHA_LEJANA);
    await programar(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "hasta un año" })).toBeVisible();
    await expect(app.getByRole("alert").filter({ hasText: /SCHEDULE|422/ })).toHaveCount(0);
    expect(salida.envios.length).toBe(2);
  });

  test("la hora de programar es la de Colombia, sea cual sea la zona del navegador", async ({ app, browser }) => {
    // Un navegador en Tokio: la hora que se escribe sigue siendo la de Colombia.
    await enTokio(browser, app, async (tokio, propia) => {
      await vistaPreviaFingida(tokio, { recipients: 5 });
      await crearFingido(tokio, () => ({ status: 201, json: filaDeLista("n1", "x", { status: "SCHEDULED", scheduledAt: `${FECHA_FUTURA}T20:30:00.000Z` }) }));
      await hastaRevisar(tokio);
      await casilla(tokio).check();
      await tokio.getByLabel("Fecha").fill(FECHA_FUTURA);
      await tokio.getByLabel("Hora (hora de Colombia)").fill("15:30");
      await programar(tokio).click();
      await expect.poll(() => propia.envios.length).toBe(1);
      const { at } = propia.envios[0].cuerpo as { at: string };
      // 15:30 en Colombia (UTC-5) = 20:30 UTC.
      expect(new Date(at).toISOString()).toBe(`${FECHA_FUTURA}T20:30:00.000Z`);
    });
  });

  test("la fecha del filtro «antes de / después de» también es la de Colombia con el navegador en Tokio", async ({ app, browser }) => {
    await enTokio(browser, app, async (tokio) => {
      const previas = await vistaPreviaFingida(tokio, { recipients: 3 });
      await irANueva(tokio);
      await hacerPaso1(tokio, { plantilla: "aviso_horario" });
      await siguiente(tokio).click();
      await tokio.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
      await tokio.getByLabel("Último mensaje antes de").fill("2026-12-01");
      await tokio.getByLabel("Último mensaje después de").fill("2026-06-30");
      await expect(tokio.getByTestId("conteo")).toContainText("3 contactos");
      const f = (previas.at(-1)!.audience as { filters: Record<string, unknown> }).filters;
      expect(f.lastMessage).toEqual({ before: "2026-12-01T00:00:00-05:00", after: "2026-07-01T00:00:00-05:00" });
    });
  });

  test("Enviar ahora pide confirmar con el número de destinatarios y manda el cuerpo exacto: definición, consent y requestKey, sin hora", async ({ app, request }) => {
    const canal = await canalVentas(request);
    const tag = await etiqueta(request, "Interesado");
    await vistaPreviaFingida(app, { recipients: 7 });
    let lista = [filaDeLista("viejo", "Una difusión anterior", { status: "FINISHED" })];
    await app.route(/\/api\/broadcasts$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { broadcasts: lista } }) : route.fallback()));
    await crearFingido(app, (cuerpo) => {
      lista = [filaDeLista("nuevo", String(cuerpo.name)), ...lista];
      return { status: 201, json: lista[0] };
    });
    await hastaRevisar(app, { nombre: "Promo de diciembre" });
    await casilla(app).check();
    await enviarAhora(app).click();
    const dialogo = app.getByRole("dialog");
    await expect(dialogo).toContainText("7 personas");
    // Volver no manda nada.
    await dialogo.getByRole("button", { name: "Volver" }).click();
    expect(salida.envios).toEqual([]);

    await enviarAhora(app).click();
    // Doble pulsación sobre el botón de confirmar: sale una sola petición.
    await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).dblclick();
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(salida.envios.length).toBe(1);
    const cuerpo = salida.envios[0].cuerpo;
    expect(cuerpo).toEqual({
      name: "Promo de diciembre",
      channelId: canal.id,
      template: { name: "reactivacion", language: "es" },
      variables: { "body.1": { kind: "FIELD", field: "firstName", fallback: "cliente" } },
      audience: { filters: { tagIds: [tag.id] } },
      consent: true,
      requestKey: expect.any(String),
    });
    expect(Object.keys(cuerpo)).not.toContain("at");
    expect(Object.keys(cuerpo)).not.toContain("mediaFileId");
    expect((cuerpo.requestKey as string).length).toBeGreaterThan(8);
    // Vuelve a la lista con la nueva arriba y un aviso corto.
    await expect(app.getByRole("heading", { name: "Difusiones", level: 1 })).toBeVisible();
    await expect(app.getByRole("listitem").first()).toContainText("Promo de diciembre");
    await expect(app.getByText("Difusión enviada")).toBeVisible();
  });

  test("texto fijo y todos los contactos van como lo pide el servidor", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    await crearFingido(app, (cuerpo) => ({ status: 201, json: filaDeLista("n1", String(cuerpo.name), { status: "SCHEDULED", scheduledAt: cuerpo.at }) }));
    await irANueva(app);
    await hacerPaso1(app, { nombre: "Con texto fijo", plantilla: "seguimiento_general" });
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("  Hola   a todos \n ");
    await siguiente(app).click();
    await app.getByRole("button", { name: "Todos los contactos", exact: true }).click();
    await expect(app.getByTestId("conteo")).toContainText("5 contactos");
    await siguiente(app).click();
    await casilla(app).check();
    await app.getByLabel("Fecha").fill(FECHA_FUTURA);
    await app.getByLabel("Hora (hora de Colombia)").fill("08:05");
    await programar(app).click();
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(salida.envios.length).toBe(1);
    expect(salida.envios[0].cuerpo).toMatchObject({ variables: { "body.1": { kind: "TEXT", text: "Hola a todos" } }, audience: { all: true }, consent: true, at: `${FECHA_FUTURA}T08:05:00-05:00` });
    await expect(app.getByText("Difusión programada")).toBeVisible();
  });

  test("requestKey: la misma llave si se reintenta lo mismo tras un fallo de red; llave nueva si se cambia algo", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    await crearFingido(app, (_c, n) => (n === 1 ? "red" : n === 2 ? { status: 500, json: { message: "Internal server error at /srv/redzy/engine.ts:88" } } : { status: 201, json: filaDeLista("n1", "ok") }));
    await hastaRevisar(app, { nombre: "Primera versión" });
    await casilla(app).check();

    await enviarAhora(app).click();
    await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
    // Sin conexión: este es el primer aviso (y no el del problema del servidor).
    await expect(app.getByRole("alert").filter({ hasText: "parece que no hay conexión" })).toBeVisible();
    await expect(app.getByRole("alert").filter({ hasText: "problema nuestro" })).toHaveCount(0);
    // El botón vuelve a estar disponible y el fallo no muestra nada interno.
    await expect(enviarAhora(app)).toBeEnabled();

    await enviarAhora(app).click();
    await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
    // La segunda petición salió de verdad, y su aviso es el del servidor, no el anterior.
    await expect.poll(() => salida.envios.length).toBe(2);
    await expect(app.getByRole("alert").filter({ hasText: "problema nuestro o de tu conexión" })).toBeVisible();
    await expect(app.getByRole("alert").filter({ hasText: "parece que no hay conexión" })).toHaveCount(0);
    await expect(app.getByText(/engine\.ts|\/srv\//)).toHaveCount(0);
    expect(salida.envios[1].cuerpo.requestKey).toBe(salida.envios[0].cuerpo.requestKey);

    // Cambiar algo de la definición (aquí, el nombre) cambia la llave.
    await atras(app).click();
    await atras(app).click();
    await atras(app).click();
    await app.getByLabel("Nombre de la difusión").fill("Segunda versión");
    await siguiente(app).click();
    await siguiente(app).click();
    await expect(app.getByTestId("conteo")).toContainText(/contacto/);
    await siguiente(app).click();
    // Cambió la difusión: la casilla de responsabilidad hay que volver a marcarla.
    await expect(casilla(app)).not.toBeChecked();
    await casilla(app).check();
    await enviarAhora(app).click();
    await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(salida.envios.length).toBe(3);
    expect(salida.envios[2].cuerpo.name).toBe("Segunda versión");
    expect(salida.envios[2].cuerpo.requestKey).not.toBe(salida.envios[0].cuerpo.requestKey);
  });

  test("requestKey: enviar ahora y luego programar lo mismo usan llaves distintas (cambia la petición)", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    await crearFingido(app, (_c, n) => (n === 1 ? { status: 500, json: { message: "x" } } : { status: 201, json: filaDeLista("n1", "ok", { status: "SCHEDULED" }) }));
    await hastaRevisar(app);
    await casilla(app).check();
    await enviarAhora(app).click();
    await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
    await expect(app.getByRole("alert").filter({ hasText: "No se pudo enviar" })).toBeVisible();
    await app.getByLabel("Fecha").fill(FECHA_FUTURA);
    await app.getByLabel("Hora (hora de Colombia)").fill("15:30");
    await programar(app).click();
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(salida.envios.length).toBe(2);
    expect(salida.envios[1].cuerpo.requestKey).not.toBe(salida.envios[0].cuerpo.requestKey);
  });

  const ERRORES: { nombre: string; status: number; json: Record<string, unknown>; texto: RegExp }[] = [
    { nombre: "REQUEST_KEY_REUSED", status: 409, json: { message: "Esa llave de envío ya se usó con otros datos", code: "REQUEST_KEY_REUSED" }, texto: /Cambió algo de la difusión/ },
    { nombre: "REQUEST_KEY_TAKEN", status: 409, json: { message: "Esa llave de envío ya la usó otra persona", code: "REQUEST_KEY_TAKEN" }, texto: /No se pudo registrar este envío/ },
    { nombre: "AUDIENCE_TOO_LARGE", status: 422, json: { message: "La audiencia tiene 300 personas y el máximo para una difusión es 250.", code: "AUDIENCE_TOO_LARGE", cap: 250, recipients: 300, over: 50 }, texto: /Esta difusión admite hasta 250 destinatarios; sobran 50\. Ajusta los filtros\./ },
    { nombre: "AUDIENCE_EMPTY", status: 422, json: { message: "La audiencia no tiene a nadie a quien enviar", code: "AUDIENCE_EMPTY", excluded: { NO_IDENTIFIER: 1, OPTED_OUT: 0, BLOCKED: 0 } }, texto: /La audiencia no tiene a nadie a quien enviar/ },
    { nombre: "CONSENT_REQUIRED", status: 400, json: { message: "Marca la casilla de responsabilidad para continuar", code: "CONSENT_REQUIRED" }, texto: /Marca la casilla de responsabilidad/ },
    { nombre: "NOT_READY (plantilla)", status: 422, json: { message: "A la difusión le falta algo para poder enviarse", code: "NOT_READY", missing: ["TEMPLATE"] }, texto: /La plantilla ya no está aprobada por Meta/ },
    { nombre: "NOT_READY (varios)", status: 422, json: { message: "A la difusión le falta algo para poder enviarse", code: "NOT_READY", missing: ["VARIABLES", "MEDIA", "AUDIENCE"] }, texto: /Falta de dónde sale algún dato[\s\S]*archivo[\s\S]*audiencia/ },
    { nombre: "canal que ya no existe", status: 404, json: { message: "Canal no encontrado" }, texto: /Canal no encontrado/ },
    { nombre: "403", status: 403, json: { message: "No tienes permiso para usar difusiones. Un propietario o administrador te lo puede dar en Ajustes → Equipo.", statusCode: 403 }, texto: /Ya no tienes permiso para usar difusiones/ },
    { nombre: "400 de validación con claves internas", status: 400, json: { message: ["variables.body.2.text must be shorter than or equal to 1000 characters", "header.1: Required"], error: "Bad Request", statusCode: 400 }, texto: /No pudimos enviar esta difusión tal como está\. Revisa los pasos\./ },
    { nombre: "422 de negocio con clave interna", status: 422, json: { message: "El valor de body.2 no es válido", code: "VALIDATION" }, texto: /No pudimos enviar esta difusión tal como está\. Revisa los pasos\./ },
    { nombre: "500 con datos internos", status: 500, json: { message: "PrismaClientKnownRequestError: P2002 at /srv/app/lifecycle.service.ts:77", statusCode: 500 }, texto: /No se pudo enviar/ },
  ];

  for (const e of ERRORES) {
    test(`error del servidor «${e.nombre}»: mensaje que se entiende y nunca datos internos`, async ({ app }) => {
      await vistaPreviaFingida(app, { recipients: 5 });
      await crearFingido(app, () => ({ status: e.status, json: e.json }));
      await hastaRevisar(app);
      await casilla(app).check();
      await enviarAhora(app).click();
      await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
      const aviso = app.getByRole("alert").filter({ hasText: e.texto });
      await expect(aviso).toBeVisible();
      await expect(app.getByText(/Prisma|P2002|\.ts:\d+|statusCode|Forbidden resource|REQUEST_KEY|AUDIENCE_|NOT_READY|CONSENT_|body\.\d|header\.\d|must be shorter|Bad Request/)).toHaveCount(0);
      // El texto que escribe el servidor para el 403 es de su idioma interno: aquí se dice con nuestras palabras.
      if (e.status === 403) await expect(app.getByText("te lo puede dar en Ajustes → Equipo")).toHaveCount(0);
      await expect(enviarAhora(app)).toBeEnabled();
      expect(await desplazamientoHorizontal(app)).toBe(0);
      if (e.nombre === "AUDIENCE_TOO_LARGE") await foto(app, "paso4-error-tope");
    });
  }

  for (const c of [
    { code: "REQUEST_KEY_REUSED", texto: "Cambió algo" },
    { code: "REQUEST_KEY_TAKEN", texto: "No se pudo registrar este envío" },
  ]) {
    test(`${c.code}: tras el error, el siguiente intento usa una llave nueva`, async ({ app }) => {
      await vistaPreviaFingida(app, { recipients: 5 });
      await crearFingido(app, (_c, n) => (n === 1 ? { status: 409, json: { message: "x", code: c.code } } : { status: 201, json: filaDeLista("n1", "ok") }));
      await hastaRevisar(app);
      await casilla(app).check();
      await enviarAhora(app).click();
      await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
      await expect(app.getByRole("alert").filter({ hasText: c.texto })).toBeVisible();
      await enviarAhora(app).click();
      await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
      await expect(app).toHaveURL(/\/difusiones$/);
      expect(salida.envios.length).toBe(2);
      expect(salida.envios[1].cuerpo.requestKey).not.toBe(salida.envios[0].cuerpo.requestKey);
    });
  }

  for (const via of ["Programar", "Sí, enviar ahora"] as const) {
    test(`doble pulsación seguida en «${via}» con la respuesta detenida: sale una sola petición`, async ({ app }) => {
      await vistaPreviaFingida(app, { recipients: 5 });
      let liberar: () => void = () => undefined;
      const espera = new Promise<void>((r) => (liberar = r));
      await app.route(/\/api\/broadcasts$/, async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await espera;
        return route.fulfill({ status: 201, json: filaDeLista("n1", "ok") });
      });
      await hastaRevisar(app);
      await casilla(app).check();
      let boton;
      if (via === "Programar") {
        await app.getByLabel("Fecha").fill(FECHA_FUTURA);
        await app.getByLabel("Hora (hora de Colombia)").fill("15:30");
        boton = programar(app);
      } else {
        await enviarAhora(app).click();
        boton = app.getByRole("dialog").getByRole("button", { name: via });
      }
      // Dos pulsaciones en el mismo instante, antes de que la pantalla alcance a inhabilitar el botón.
      await boton.evaluate((b) => {
        (b as HTMLButtonElement).click();
        (b as HTMLButtonElement).click();
      });
      await expect.poll(() => salida.envios.length).toBeGreaterThanOrEqual(1);
      await app.waitForTimeout(300);
      expect(salida.envios.length).toBe(1);
      liberar();
      await expect(app).toHaveURL(/\/difusiones$/);
      expect(salida.envios.length).toBe(1);
    });
  }

  test("los botones quedan inhabilitados mientras se envía", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    let liberar: () => void = () => undefined;
    const espera = new Promise<void>((r) => (liberar = r));
    await app.route(/\/api\/broadcasts$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await espera;
      return route.fulfill({ status: 201, json: filaDeLista("n1", "ok") });
    });
    await hastaRevisar(app);
    await casilla(app).check();
    await app.getByLabel("Fecha").fill(FECHA_FUTURA);
    await app.getByLabel("Hora (hora de Colombia)").fill("15:30");
    await programar(app).click();
    await expect(programar(app)).toBeDisabled();
    await expect(enviarAhora(app)).toBeDisabled();
    await expect(atras(app)).toBeDisabled();
    liberar();
    await expect(app).toHaveURL(/\/difusiones$/);
  });

  // ───────────── Ronda de arreglos: llaves, datos, límites y filtros ─────────────

  const confirmarEnvio = async (app: Page) => {
    await enviarAhora(app).click();
    await app.getByRole("dialog").getByRole("button", { name: "Sí, enviar ahora" }).click();
  };

  const CAMBIOS: { nombre: string; cambiar: (app: Page) => Promise<void>; vuelta: number }[] = [
    {
      nombre: "la plantilla",
      vuelta: 3,
      cambiar: async (app) => {
        await app.getByRole("button", { name: /Aviso horario/ }).click();
        await siguiente(app).click();
        await siguiente(app).click();
      },
    },
    {
      nombre: "un dato",
      vuelta: 2,
      cambiar: async (app) => {
        await app.getByLabel("Dato 1: texto de reserva").fill("amigo");
        await siguiente(app).click();
      },
    },
    {
      nombre: "la audiencia",
      vuelta: 1,
      cambiar: async (app) => {
        await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Objeción: precio" }).click();
      },
    },
  ];

  for (const c of CAMBIOS) {
    test("tras un fallo de red, cambiar " + c.nombre + " manda una llave nueva y vuelve a pedir la casilla", async ({ app }) => {
      await vistaPreviaFingida(app, { recipients: 5 });
      await crearFingido(app, (_c, n) => (n === 1 ? "red" : { status: 201, json: filaDeLista("n1", "ok") }));
      await hastaRevisar(app);
      await casilla(app).check();
      await confirmarEnvio(app);
      await expect(app.getByRole("alert").filter({ hasText: "parece que no hay conexión" })).toBeVisible();
      for (let i = 0; i < c.vuelta; i++) await atras(app).click();
      await c.cambiar(app);
      if (c.nombre === "la audiencia") await expect(app.getByTestId("conteo")).toContainText(/contacto/);
      for (let i = 0; i < c.vuelta - 1 && c.nombre === "la audiencia"; i++) await siguiente(app).click();
      if (c.nombre === "la audiencia") await siguiente(app).click();
      if (c.nombre === "un dato") {
        await expect(app.getByTestId("conteo")).toContainText(/contacto/);
        await siguiente(app).click();
      }
      if (c.nombre === "la plantilla") {
        await expect(app.getByTestId("conteo")).toContainText(/contacto/);
        await siguiente(app).click();
      }
      await expect(app.getByRole("heading", { name: "Revisar y enviar", level: 2 })).toBeVisible();
      // Cambió lo que se manda: la casilla ya no vale.
      await expect(casilla(app)).not.toBeChecked();
      await casilla(app).check();
      await confirmarEnvio(app);
      await expect(app).toHaveURL(/\/difusiones$/);
      expect(salida.envios.length).toBe(2);
      expect(salida.envios[1].cuerpo.requestKey).not.toBe(salida.envios[0].cuerpo.requestKey);
    });
  }

  test("sin cambiar nada, el reintento tras un fallo de red conserva la casilla y la llave", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    await crearFingido(app, (_c, n) => (n === 1 ? "red" : { status: 201, json: filaDeLista("n1", "ok") }));
    await hastaRevisar(app);
    await casilla(app).check();
    await confirmarEnvio(app);
    await expect(app.getByRole("alert").filter({ hasText: "parece que no hay conexión" })).toBeVisible();
    await expect(app.getByText(/si no cambias nada, no se enviará dos veces/)).toBeVisible();
    await expect(casilla(app)).toBeChecked();
    await confirmarEnvio(app);
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(salida.envios[1].cuerpo.requestKey).toBe(salida.envios[0].cuerpo.requestKey);
  });

  for (const c of [
    { opcion: "Dato del contacto: nombre completo", campo: "name" },
    { opcion: "Dato del contacto: nombre de pila", campo: "firstName" },
  ]) {
    test("el dato «" + c.opcion + "» se manda como field «" + c.campo + "»", async ({ app }) => {
      await vistaPreviaFingida(app, { recipients: 5 });
      await crearFingido(app, () => ({ status: 201, json: filaDeLista("n1", "ok") }));
      await irANueva(app);
      await hacerPaso1(app, { plantilla: "reactivacion" });
      await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: c.opcion });
      await app.getByLabel("Dato 1: texto de reserva").fill("cliente");
      await siguiente(app).click();
      await app.getByRole("button", { name: "Todos los contactos", exact: true }).click();
      await expect(app.getByTestId("conteo")).toContainText(/contacto/);
      await siguiente(app).click();
      await casilla(app).check();
      await confirmarEnvio(app);
      await expect(app).toHaveURL(/\/difusiones$/);
      expect(salida.envios[0].cuerpo.variables).toEqual({ "body.1": { kind: "FIELD", field: c.campo, fallback: "cliente" } });
    });
  }

  // Los límites del servidor: pasarlos solo se puede pegando o con código, y entonces el paso no avanza.
  test("límites de los datos: la reserva pasa con 200 y no con 201; el texto fijo con 1000 y no con 1001; el hueco de la cabecera con 60 y no con 61", async ({ app }) => {
    await conPlantillas(app, [plantilla("x-cab", "con_cabecera_variable", "APPROVED", { headerSlot: true, slots: 1 })]);
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "reactivacion" });
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Dato del contacto: nombre de pila" });
    const reserva = app.getByLabel("Dato 1: texto de reserva");
    await ponerSinLimite(reserva, "r".repeat(200));
    await expect(siguiente(app)).toBeEnabled();
    await ponerSinLimite(reserva, "r".repeat(201));
    await expect(siguiente(app)).toBeDisabled();
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    const texto = app.getByLabel("Dato 1: texto fijo");
    await ponerSinLimite(texto, "t".repeat(1000));
    await expect(siguiente(app)).toBeEnabled();
    await ponerSinLimite(texto, "t".repeat(1001));
    await expect(siguiente(app)).toBeDisabled();

    // El hueco de la cabecera admite menos (60).
    await atras(app).click();
    await app.getByRole("button", { name: /Con cabecera variable/ }).click();
    await siguiente(app).click();
    await app.getByLabel("Encabezado · dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: de dónde sale", { exact: true }).selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo", { exact: true }).fill("ok");
    const cabecera = app.getByLabel("Encabezado · dato 1: texto fijo");
    await ponerSinLimite(cabecera, "h".repeat(60));
    await expect(siguiente(app)).toBeEnabled();
    await ponerSinLimite(cabecera, "h".repeat(61));
    await expect(siguiente(app)).toBeDisabled();
  });

  test("una plantilla con imagen FIJA no pide archivo y no manda mediaFileId", async ({ app }) => {
    await conPlantillas(app, [plantilla("x-fija", "con_imagen_fija", "APPROVED", { mediaFija: "IMAGE" })]);
    await vistaPreviaFingida(app, { recipients: 5 });
    await crearFingido(app, () => ({ status: 201, json: filaDeLista("n1", "ok") }));
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "con_imagen_fija" });
    await expect(app.getByText(/Falta:.*imagen/)).toHaveCount(0);
    await expect(app.getByRole("group", { name: "Archivos de la biblioteca" })).toHaveCount(0);
    await expect(siguiente(app)).toBeEnabled();
    await siguiente(app).click();
    await app.getByRole("button", { name: "Todos los contactos", exact: true }).click();
    await expect(app.getByTestId("conteo")).toContainText(/contacto/);
    await siguiente(app).click();
    await casilla(app).check();
    await confirmarEnvio(app);
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(Object.keys(salida.envios[0].cuerpo)).not.toContain("mediaFileId");
  });

  test("cambiar de número empieza la plantilla y los datos de cero, aunque el otro número tenga la misma plantilla", async ({ app }) => {
    await irANueva(app);
    await app.getByLabel("Nombre de la difusión").fill("Algo");
    await app.getByLabel("Número de WhatsApp").selectOption({ label: "WhatsApp Ventas" });
    await app.getByRole("button", { name: /Reactivacion/ }).click();
    await siguiente(app).click();
    await datoNombre(app, "amigo");
    await atras(app).click();
    await app.getByLabel("Número de WhatsApp").selectOption({ label: "WhatsApp Soporte" });
    // La misma plantilla se ofrece, pero ya no está elegida.
    await expect(app.getByRole("button", { name: /Reactivacion/ })).toHaveAttribute("aria-pressed", "false");
    await expect(siguiente(app)).toBeDisabled();
    await app.getByRole("button", { name: /Reactivacion/ }).click();
    await siguiente(app).click();
    await expect(app.getByLabel("Dato 1: de dónde sale")).toHaveValue("");
    await expect(app.getByLabel("Dato 1: texto de reserva")).toHaveCount(0);
  });

  // ───────────── Fechas de los filtros, resumen de la audiencia y filtros que ya no existen ─────────────

  for (const mala of ["20266-03-01", "1999-05-10", "2101-01-01"]) {
    test("la fecha del filtro «" + mala + "» no sirve: se avisa junto al campo, no se descarta en silencio y no deja avanzar", async ({ app }) => {
      const previas = await vistaPreviaFingida(app, { recipients: 3 });
      await irANueva(app);
      await hacerPaso1(app, { plantilla: "aviso_horario" });
      await siguiente(app).click();
      await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
      await expect(app.getByTestId("conteo")).toContainText("3 contactos");
      await expect(siguiente(app)).toBeEnabled();
      const antes = app.getByLabel("Último mensaje antes de");
      // El campo está acotado (años 2000 a 2100).
      await expect(antes).toHaveAttribute("min", "2000-01-01");
      await expect(antes).toHaveAttribute("max", "2100-12-31");
      const llamadas = previas.length;
      await antes.evaluate((el, v) => {
        const campo = el as HTMLInputElement;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, v);
        campo.dispatchEvent(new Event("input", { bubbles: true }));
      }, mala);
      await expect(app.getByRole("alert").filter({ hasText: "Revisa esta fecha" })).toBeVisible();
      await expect(siguiente(app)).toBeDisabled();
      await expect(app.getByText(/Falta:.*fecha/)).toBeVisible();
      // Nunca se manda una audiencia sin su fecha (ni una sola petición con filtros distintos a los de antes).
      await app.waitForTimeout(700);
      expect(previas.length).toBe(llamadas);
      // Borrarla (o ponerla bien) deja seguir.
      await antes.fill("");
      await expect(app.getByRole("alert").filter({ hasText: "Revisa esta fecha" })).toHaveCount(0);
      await expect(siguiente(app)).toBeEnabled();
    });
  }

  test("el resumen dice a quién va: «todos los contactos» destacado, o los filtros en palabras", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 5 });
    await hastaRevisar(app, { todos: true });
    const audiencia = app.getByTestId("audiencia");
    await expect(audiencia).toHaveText("Todos los contactos");
    await expect(app.getByRole("region", { name: "Resumen" })).toContainText("Todos los contactos");
    await atras(app).click();
    await app.getByRole("button", { name: "Con filtros", exact: true }).click();
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await app.getByRole("group", { name: "Etapa del embudo" }).getByRole("button", { name: "Calificado" }).click();
    await app.getByRole("group", { name: "Responsable" }).getByRole("button", { name: /Valentina Ruiz/ }).click();
    await app.getByRole("group", { name: "Número de WhatsApp por el que habló" }).getByRole("button", { name: "WhatsApp Ventas" }).click();
    await app.getByLabel("Último mensaje antes de").fill("2026-12-01");
    await app.getByLabel("Último mensaje después de").fill("2026-06-30");
    await expect(app.getByTestId("conteo")).toContainText(/contacto/);
    await siguiente(app).click();
    const texto = (await audiencia.textContent()) ?? "";
    for (const parte of ["etiquetas Interesado", "etapa Calificado", "responsable Valentina Ruiz", "número WhatsApp Ventas", "último mensaje antes del 1 de diciembre de 2026", "último mensaje después del 30 de junio de 2026"]) expect(texto).toContain(parte);
    expect(texto.toLowerCase()).not.toContain("todos los contactos");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await foto(app, "paso4-audiencia");
  });

  test("un filtro guardado que ya no existe se quita con un aviso, y no se manda al servidor", async ({ app }) => {
    await app.clock.install();
    const previas = await vistaPreviaFingida(app, { recipients: 4 });
    let sinInteresado = false;
    await app.route(/\/api\/tags$/, async (route) => {
      if (route.request().method() !== "GET" || !sinInteresado) return route.fallback();
      const reales = (await (await route.fetch()).json()) as { name: string }[];
      return route.fulfill({ json: reales.filter((t) => t.name !== "Interesado") });
    });
    await irANueva(app);
    await hacerPaso1(app, { plantilla: "aviso_horario" });
    await siguiente(app).click();
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Objeción: precio" }).click();
    await expect(app.getByTestId("conteo")).toContainText("4 contactos");
    // Alguien borra la etiqueta «Interesado» mientras tanto; al pasar el tiempo y volver a este paso, la lista se vuelve a pedir.
    sinInteresado = true;
    await atras(app).click();
    await app.clock.fastForward(10 * 60_000);
    await siguiente(app).click();
    await expect(app.getByText("Quitamos un filtro que ya no existe")).toBeVisible();
    await expect(app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" })).toHaveCount(0);
    await expect(app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Objeción: precio" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => (previas.at(-1)!.audience as { filters: { tagIds: string[] } }).filters.tagIds.length).toBe(1);
  });

  test("Ctrl K: quien tiene permiso de difusiones ve «Difusiones» en la paleta", async ({ app }) => {
    await abrir(app, "/inicio");
    await app.keyboard.press("Control+k");
    await expect(app.getByRole("dialog").getByPlaceholder(/Busca un contacto/)).toBeVisible();
    await expect(app.getByRole("dialog").getByText("Difusiones", { exact: true })).toBeVisible();
  });

  test("al reintentar el mismo envío programado cuando la hora ya pasó, decide el servidor y no la pantalla", async ({ app }) => {
    await app.clock.install();
    await vistaPreviaFingida(app, { recipients: 5 });
    await crearFingido(app, (_c, n) => (n === 1 ? "red" : { status: 422, json: { message: "La hora elegida ya pasó", code: "SCHEDULE_IN_PAST" } }));
    await hastaRevisar(app);
    await casilla(app).check();
    // Mañana a las 00:00 de Colombia: futuro hoy, pasado tras adelantar el reloj tres días.
    await app.getByLabel("Fecha").fill(enDias(1));
    await app.getByLabel("Hora (hora de Colombia)").fill("00:00");
    await programar(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "parece que no hay conexión" })).toBeVisible();
    await app.clock.fastForward(3 * DIA);
    await programar(app).click();
    // La segunda petición sí salió (la pantalla no la frenó por su cuenta) y se muestra lo que dijo el servidor.
    await expect.poll(() => salida.envios.length).toBe(2);
    await expect(app.getByRole("alert").filter({ hasText: "Esa fecha y hora ya pasó" })).toBeVisible();
    expect(salida.envios[1].cuerpo.requestKey).toBe(salida.envios[0].cuerpo.requestKey);
  });

  // ───────────── Salir a medias ─────────────

  test("salir a medias no crea nada: ni una petición POST /api/broadcasts ni nada guardado en el navegador", async ({ app }) => {
    await irANueva(app);
    await hacerPaso1(app, { nombre: "Se queda a medias", plantilla: "reactivacion" });
    await datoNombre(app);
    await siguiente(app).click();
    await hacerPaso3Etiqueta(app, "Interesado");
    await expect(app.getByTestId("conteo")).toContainText(/contacto/);

    // «Cancelar» con datos puestos pregunta antes de salir.
    await app.getByRole("button", { name: "Cancelar", exact: true }).click();
    const dialogo = app.getByRole("dialog");
    await expect(dialogo).toContainText("no se guarda");
    await dialogo.getByRole("button", { name: "Seguir editando" }).click();
    await expect(app.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();
    await app.getByRole("button", { name: "Cancelar", exact: true }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Salir sin guardar" }).click();
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(salida.envios).toEqual([]);

    // Nada de la difusión quedó en el almacenamiento del navegador.
    const guardado = await app.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }));
    expect(guardado).not.toMatch(/Se queda a medias|reactivacion|difusi/i);
    // Y al volver a empezar, todo está vacío.
    await app.getByRole("link", { name: /Nueva difusión/ }).first().click();
    await expect(app.getByLabel("Nombre de la difusión")).toHaveValue("");
  });

  test("sin nada puesto, «Cancelar» sale sin preguntar", async ({ app }) => {
    await irANueva(app);
    await app.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(app).toHaveURL(/\/difusiones$/);
  });

  test("al cerrar o recargar con datos puestos el navegador avisa", async ({ app }) => {
    await irANueva(app);
    const sinDatos = await app.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(sinDatos).toBe(false);
    await app.getByLabel("Nombre de la difusión").fill("Algo");
    const conDatos = await app.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(conDatos).toBe(true);
  });

  test("conservar lo puesto al ir Atrás y volver a Siguiente", async ({ app }) => {
    await irANueva(app);
    await hacerPaso1(app, { nombre: "Conservada", plantilla: "reactivacion" });
    await datoNombre(app, "amigo");
    await atras(app).click();
    await expect(app.getByLabel("Nombre de la difusión")).toHaveValue("Conservada");
    await expect(app.getByRole("button", { name: /Reactivacion/ })).toHaveAttribute("aria-pressed", "true");
    await siguiente(app).click();
    await expect(app.getByLabel("Dato 1: texto de reserva")).toHaveValue("amigo");
  });

  // ───────────── Programar de verdad (a futuro lejano) y cancelar ─────────────

  test("REAL: programar a futuro lejano aparece en la lista como Programada y se cancela", async ({ app, request }) => {
    await barrerPruebas(request);
    const nombre = `${PREFIJO_REAL}${Date.now()}`;
    const fecha = enDias(200);
    try {
      await hastaRevisar(app, { nombre, plantilla: "aviso_horario", etiqueta: "Interesado" });
      await casilla(app).check();
      await app.getByLabel("Fecha").fill(fecha);
      await app.getByLabel("Hora (hora de Colombia)").fill("10:00");
      await programar(app).click();
      await expect(app).toHaveURL(/\/difusiones$/);
      const f = app.getByRole("listitem").filter({ hasText: nombre });
      await expect(f).toContainText("Programada");
      await expect(f).toContainText("hora de Colombia");
      await expect(app.getByRole("listitem").first()).toContainText(nombre);
      expect(salida.envios.length).toBe(1);
      expect(salida.envios[0].cuerpo).not.toHaveProperty("mediaFileId");
      await f.getByRole("button", { name: /Cancelar/ }).click();
      await app.getByRole("dialog").getByRole("button", { name: "Sí, cancelar" }).click();
      await expect(f).toContainText("Cancelada");
    } finally {
      await cancelarPorNombre(request, nombre);
    }
  });
});

// ───────────── La marca «Difusión: nombre» en el chat (B) ─────────────

test.describe("Marca en el chat", () => {
  test.use({ rol: "propietario" });

  const base = { conversationId: "x", senderUserId: null, mediaUrl: null, templateName: null, error: null, aiModel: null, reactions: [], attachment: null };
  const AHORA = Date.now();

  test("M32: un mensaje que viene de una difusión lleva «Difusión: nombre» en su burbuja; los demás, no", async ({ app }) => {
    const mensajes = [
      { ...base, id: "m1", direction: "INBOUND", senderType: "CONTACT", type: "TEXT", body: "Hola, quiero precios", status: "RECEIVED", payload: null, createdAt: new Date(AHORA - 60_000 * 9).toISOString() },
      { ...base, id: "m2", direction: "OUTBOUND", senderType: "SYSTEM", type: "TEMPLATE", templateName: "reactivacion", body: "Hola Ana, te escribimos de Redzilla", status: "SENT", payload: { broadcast: { id: "b1", name: "Promo de diciembre", recipientId: "r1" } }, createdAt: new Date(AHORA - 60_000 * 8).toISOString() },
      { ...base, id: "m3", direction: "OUTBOUND", senderType: "USER", senderUserId: "u1", senderName: "Laura Martínez", type: "TEXT", body: "Te cuento los detalles", status: "SENT", payload: null, createdAt: new Date(AHORA - 60_000 * 7).toISOString() },
      { ...base, id: "m4", direction: "OUTBOUND", senderType: "USER", senderUserId: "u1", senderName: "Laura Martínez", type: "TEMPLATE", templateName: "aviso_horario", body: "Nuestro horario es de 8 a 5", status: "SENT", payload: { buttons: [] }, createdAt: new Date(AHORA - 60_000 * 6).toISOString() },
    ];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: mensajes }) : route.fallback()));
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
    await expect(app.getByText("Hola, quiero precios")).toBeVisible();
    const burbuja = (texto: string) => app.locator("div.group\\/burbuja").filter({ hasText: texto });
    await expect(burbuja("te escribimos de Redzilla")).toContainText("Difusión: Promo de diciembre");
    await expect(burbuja("Hola, quiero precios")).not.toContainText("Difusión:");
    await expect(burbuja("Te cuento los detalles")).not.toContainText("Difusión:");
    // Una plantilla enviada a mano desde el chat no es de una difusión.
    await expect(burbuja("Nuestro horario es de 8 a 5")).not.toContainText("Difusión:");
    await expect(app.getByText("Difusión: Promo de diciembre")).toHaveCount(1);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await foto(app, "chat-marca");
  });

  test("un nombre de difusión muy largo no rompe la burbuja", async ({ app }) => {
    const largo = "Promoción de fin de año para todos nuestros clientes antiguos y nuevos de la ciudad de Medellín y alrededores";
    const mensajes = [{ ...base, id: "m2", direction: "OUTBOUND", senderType: "SYSTEM", type: "TEMPLATE", templateName: "reactivacion", body: "Hola", status: "SENT", payload: { broadcast: { id: "b1", name: largo, recipientId: "r1" } }, createdAt: new Date(AHORA).toISOString() }];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: mensajes }) : route.fallback()));
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Visitante web/ }).click();
    await expect(app.getByText(`Difusión: ${largo}`)).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});
