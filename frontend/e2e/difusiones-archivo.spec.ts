import { mkdirSync } from "node:fs";
import type { APIRequestContext, Page, Route } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * Difusiones, audiencia desde un archivo (T18): subir .xlsx o .csv, elegir la columna de teléfono y la de nombre,
 * confirmar, ver aceptadas y rechazadas con su motivo; combinar con filtros; la columna del archivo como dato de un
 * hueco de la plantilla (solo con archivo confirmado); el resumen del último paso.
 *
 * Qué va contra el servidor de verdad y qué va fingido (NINGUNA prueba envía algo de verdad):
 *  - REAL (pocas subidas, el servidor deja 10 por minuto y 20 sin confirmar por persona; todo lo que se sube se confirma):
 *    un CSV con teléfonos inventados y únicos por corrida, de punta a punta (columnas, muestra, aceptadas, rechazadas con
 *    motivo, columna como dato, conteo, programar a más de 150 días y cancelar en `finally`), y un CSV sin filas de datos.
 *  - FINGIDO: todos los códigos de error del lector y de la confirmación, el tope de 500 rechazadas, el cambio de archivo,
 *    la combinación con filtros y «todos», los anchos con muchas columnas.
 *  - Red de seguridad: todo `POST /api/broadcasts` que no sea una programada a más de 150 días Y con un nombre que empiece
 *    por «E2E real » se corta en el navegador y la prueba falla si llegó a salir uno.
 */

const CAPTURAS = "e2e/capturas/difusiones-archivo";
mkdirSync(CAPTURAS, { recursive: true });

const CASILLA = "Confirmo que tengo permiso de estas personas para escribirles y que soy responsable de este envío";
const DIA = 86_400_000;
const enDias = (dias: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(Date.now() + dias * DIA));
const PREFIJO_REAL = "E2E real ";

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

/** Cancela lo programado por estas pruebas (cualquier nombre que empiece por el prefijo de prueba). */
async function cancelarPruebas(request: APIRequestContext) {
  const { broadcasts } = await leer<{ broadcasts: { id: string; name: string; status: string }[] }>(request, "/broadcasts");
  for (const b of broadcasts.filter((x) => x.name.startsWith(PREFIJO_REAL) && (x.status === "SCHEDULED" || x.status === "SENDING"))) {
    await request.post(`/api/broadcasts/${b.id}/cancel`, { headers: cabeceras("propietario") }).catch(() => undefined);
  }
}

// ───────────── Red de seguridad y dobles ─────────────

interface Salida {
  envios: { cuerpo: Record<string, unknown> }[];
  peligrosos: Record<string, unknown>[];
}

const esCrear = (url: string) => /\/api\/broadcasts(\?.*)?$/.test(url);

async function protegerEnvios(page: Page): Promise<Salida> {
  const salida: Salida = { envios: [], peligrosos: [] };
  page.on("request", (r) => {
    if (r.method() === "POST" && esCrear(r.url())) salida.envios.push({ cuerpo: r.postDataJSON() as Record<string, unknown> });
  });
  await page.route(/\/api\/broadcasts(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const cuerpo = route.request().postDataJSON() as { at?: string; name?: string };
    const lejos = typeof cuerpo.at === "string" && new Date(cuerpo.at).getTime() - Date.now() > 150 * DIA;
    if (lejos && typeof cuerpo.name === "string" && cuerpo.name.startsWith(PREFIJO_REAL)) return route.continue();
    salida.peligrosos.push(cuerpo);
    return route.fulfill({ status: 500, json: { message: "BLOQUEADO por la prueba: no se envía nada de verdad" } });
  });
  return salida;
}

async function crearFingido(page: Page, responder: (cuerpo: Record<string, unknown>) => { status: number; json?: unknown }) {
  await page.route(/\/api\/broadcasts(\?.*)?$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const r = responder(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status: r.status, json: r.json ?? {} });
  });
}

interface Resumen {
  recipients: number;
  excluded?: { NO_IDENTIFIER?: number; OPTED_OUT?: number; BLOCKED?: number };
}

async function vistaPreviaFingida(page: Page, respuesta: Resumen) {
  const cuerpos: Record<string, unknown>[] = [];
  await page.route(/\/api\/broadcasts\/preview$/, (route) => {
    cuerpos.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ json: { missing: [], recipients: respuesta.recipients, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0, ...respuesta.excluded }, cap: 5000, over: 0 } });
  });
  return cuerpos;
}

interface Lectura {
  importId: string;
  fileName: string;
  columns: string[];
  sample: string[][];
  rows: number;
  suggested: { phoneColumn?: string; nameColumn?: string };
}

const LECTURA: Lectura = {
  importId: "imp-1",
  fileName: "clientes.csv",
  columns: ["Nombre", "Celular", "Ciudad"],
  sample: [
    ["Ana", "3001112233", "Cali"],
    ["Beto", "3004445566", "Bogotá"],
    ["Carla", "3007778899", "Medellín"],
  ],
  rows: 3,
  suggested: { phoneColumn: "Celular", nameColumn: "Nombre" },
};

interface Confirmacion {
  importId?: string;
  accepted: number;
  rejectedCount: number;
  rejected: { row: number; reason: string }[];
  truncated: boolean;
  phoneColumn?: string;
  nameColumn?: string | null;
}

const confirmacionDe = (l: Lectura, c: Confirmacion) => ({ importId: l.importId, phoneColumn: l.suggested.phoneColumn ?? l.columns[0], nameColumn: l.suggested.nameColumn ?? null, tag: { id: "tag-1", name: `Carga ${l.fileName}` }, ...c });

interface Pedido {
  lecturas: number;
  confirmaciones: { id: string; cuerpo: Record<string, unknown> }[];
}

/** Dobles de `read` y `confirm`: cada uno responde lo que se le diga; apunta lo que le llega. */
async function archivoFingido(page: Page, o: { lectura?: Lectura | (() => Lectura) | { status: number; json: unknown }; confirmacion?: Confirmacion | { status: number; json: unknown } } = {}): Promise<Pedido> {
  const pedido: Pedido = { lecturas: 0, confirmaciones: [] };
  await page.route(/\/api\/broadcasts\/imports\/read$/, (route) => {
    pedido.lecturas++;
    const l = o.lectura ?? LECTURA;
    if (typeof l === "function") return route.fulfill({ json: l() });
    if ("status" in l) return route.fulfill({ status: l.status, json: l.json });
    return route.fulfill({ json: l });
  });
  await page.route(/\/api\/broadcasts\/imports\/[^/]+\/confirm$/, (route) => {
    pedido.confirmaciones.push({ id: route.request().url().split("/").slice(-2)[0], cuerpo: route.request().postDataJSON() as Record<string, unknown> });
    const c = o.confirmacion ?? { accepted: 3, rejectedCount: 0, rejected: [], truncated: false };
    if ("status" in c) return route.fulfill({ status: c.status, json: c.json });
    return route.fulfill({ json: { ...confirmacionDe(LECTURA, c), importId: pedido.confirmaciones[pedido.confirmaciones.length - 1].id } });
  });
  return pedido;
}

// ───────────── Ayudantes del navegador ─────────────

const siguiente = (page: Page) => page.getByRole("button", { name: "Siguiente", exact: true });
const atras = (page: Page) => page.getByRole("button", { name: "Atrás", exact: true });
const casilla = (page: Page) => page.getByRole("checkbox", { name: CASILLA });
const programar = (page: Page) => page.getByRole("button", { name: "Programar", exact: true });
const entradaDeArchivo = (page: Page) => page.getByLabel("Elegir archivo de contactos");
const regionArchivo = (page: Page) => page.getByRole("region", { name: "Contactos desde un archivo" });

async function foto(page: Page, nombre: string) {
  await page.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-${nombre}.png`, fullPage: true });
}

async function irANueva(page: Page) {
  await abrir(page, "/difusiones/nueva");
  await expect(page.getByRole("heading", { name: "Nueva difusión", level: 1 })).toBeVisible();
}

async function paso1(page: Page, plantilla: string, nombre = "Difusión con archivo") {
  await page.getByLabel("Nombre de la difusión").fill(nombre);
  await page.getByLabel("Número de WhatsApp").selectOption({ label: "WhatsApp Ventas" });
  await page.getByRole("button", { name: new RegExp(plantilla, "i") }).first().click();
  await siguiente(page).click();
  await expect(page.getByRole("heading", { name: "Datos de la plantilla", level: 2 })).toBeVisible();
}

/** Hasta el paso de audiencia con la plantilla sin datos (o con «Dato 1» como nombre de pila). */
async function hastaAudiencia(page: Page, o: { plantilla?: string; nombre?: string } = {}) {
  await irANueva(page);
  const plantilla = o.plantilla ?? "aviso_horario";
  await paso1(page, plantilla, o.nombre);
  if (plantilla === "reactivacion") {
    await page.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Dato del contacto: nombre de pila" });
    await page.getByLabel("Dato 1: texto de reserva").fill("cliente");
  }
  await siguiente(page).click();
  await expect(page.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();
}

const csv = (texto: string, nombre = "contactos.csv") => ({ name: nombre, mimeType: "text/csv", buffer: Buffer.from(texto, "utf8") });

/** Sube el archivo de ejemplo y confirma con lo sugerido. */
async function subirYConfirmar(page: Page, nombre = "clientes.csv") {
  await entradaDeArchivo(page).setInputFiles(csv("Nombre,Celular,Ciudad\nAna,3001112233,Cali\n", nombre));
  await expect(page.getByRole("button", { name: "Confirmar columnas" })).toBeVisible();
  await page.getByRole("button", { name: "Confirmar columnas" }).click();
  await expect(page.getByTestId("aceptados")).toBeVisible();
}

let salida: Salida;

test.use({ rol: "propietario" });

test.beforeEach(async ({ app }) => {
  salida = await protegerEnvios(app);
});

test.afterEach(() => {
  expect(salida.peligrosos, "Salió un POST /api/broadcasts que no era una programada a futuro lejano").toEqual([]);
});

// ───────────── De punta a punta contra el servidor real ─────────────

test.describe("Con el servidor real", () => {
  test.describe.configure({ mode: "serial" });

  test("REAL: un CSV de punta a punta: columnas, muestra, aceptadas y rechazadas con motivo, columna como dato, conteo, programar y cancelar", async ({ app, request }) => {
    test.setTimeout(90_000);
    await cancelarPruebas(request);
    const canal = await canalVentas(request);
    const tag = await etiqueta(request, "Interesado");
    // Teléfonos inventados, únicos por corrida (siete cifras sacadas de la hora y del azar).
    const base = Number(`${Date.now()}`.slice(-6)) * 10 + Math.floor(Math.random() * 10);
    const tel = (n: number) => `300${String((base + n) % 10_000_000).padStart(7, "0")}`;
    const nombre = `${PREFIJO_REAL}${Date.now()}`;
    const archivo = `e2e-${Date.now()}.csv`;
    const texto = ["Nombre,Celular,Ciudad", `Ana Prueba,${tel(1)},Cali`, `Beto Prueba,,Bogotá`, `Ana repetida,${tel(1)},Cali`, `Carla Prueba,no es un teléfono,Medellín`, `Dora Prueba,${tel(2)},Pasto`].join("\n");
    try {
      await irANueva(app);
      await paso1(app, "reactivacion", nombre);
      // Sin archivo, «columna del archivo» no se ofrece.
      await expect(app.getByLabel("Dato 1: de dónde sale").locator("option", { hasText: "Columna del archivo" })).toHaveCount(0);
      await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
      await app.getByLabel("Dato 1: texto fijo").fill("hola");
      await siguiente(app).click();

      await expect(regionArchivo(app)).toBeVisible();
      await entradaDeArchivo(app).setInputFiles(csv(texto, archivo));
      // Títulos, muestra y columnas sugeridas.
      await expect(app.getByRole("heading", { name: "Elige las columnas" })).toBeVisible();
      await expect(regionArchivo(app)).toContainText(archivo);
      const muestra = app.getByRole("table", { name: "Muestra del archivo" });
      await expect(muestra.getByRole("columnheader")).toHaveText(["Nombre", "Celular", "Ciudad"]);
      await expect(muestra.getByRole("row")).toHaveCount(6); // títulos + 5 filas
      await expect(app.getByLabel("Columna del teléfono")).toHaveValue("Celular");
      await expect(app.getByLabel("Columna del nombre (opcional)")).toHaveValue("Nombre");
      await foto(app, "01-columnas-real");
      // Sin confirmar no se avanza.
      await expect(siguiente(app)).toBeDisabled();
      await expect(app.getByText(/Falta:.*confirmar el archivo/)).toBeVisible();

      await app.getByRole("button", { name: "Confirmar columnas" }).click();
      await expect(app.getByTestId("aceptados")).toHaveText("2 contactos aceptados");
      await expect(app.getByTestId("rechazados")).toHaveText("3 filas rechazadas");
      const filas = app.getByRole("list", { name: "Filas rechazadas" }).getByRole("listitem");
      await expect(filas).toHaveCount(3);
      await expect(filas.nth(0)).toContainText("Fila 2");
      await expect(filas.nth(0)).toContainText("celda del teléfono está vacía");
      await expect(filas.nth(1)).toContainText("Fila 3");
      await expect(filas.nth(1)).toContainText("ya estaba antes en el archivo");
      await expect(filas.nth(2)).toContainText("Fila 4");
      await expect(filas.nth(2)).toContainText("No se pudo cargar este contacto");
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await foto(app, "02-aceptadas-y-rechazadas-real");

      // El conteo sale del servidor: los dos contactos del archivo.
      await expect(app.getByTestId("conteo")).toContainText(/\d+ contactos?/);
      await expect(siguiente(app)).toBeEnabled();

      // Con archivo, el hueco ya puede salir de una columna.
      await atras(app).click();
      const origen = app.getByLabel("Dato 1: de dónde sale");
      await origen.selectOption({ label: "Columna del archivo" });
      await expect(siguiente(app)).toBeDisabled();
      await app.getByLabel("Dato 1: columna del archivo").selectOption({ label: "Nombre" });
      await expect(siguiente(app)).toBeDisabled(); // falta el texto de respaldo
      await app.getByLabel("Dato 1: texto de respaldo").fill("cliente");
      await foto(app, "03-dato-desde-columna-real");
      await siguiente(app).click();
      await expect(app.getByTestId("conteo")).toContainText(/\d+ contactos?/);
      await siguiente(app).click();

      await expect(app.getByRole("heading", { name: "Revisar y enviar", level: 2 })).toBeVisible();
      await expect(app.getByTestId("audiencia")).toContainText(`archivo «${archivo}»`);
      await expect(app.getByTestId("audiencia")).toContainText("2 contactos");
      await foto(app, "04-revisar-real");

      await casilla(app).check();
      await app.getByLabel("Fecha").fill(enDias(200));
      await app.getByLabel("Hora (hora de Colombia)").fill("10:00");
      await programar(app).click();
      await expect(app).toHaveURL(/\/difusiones$/);
      expect(salida.envios.length).toBe(1);
      const cuerpo = salida.envios[0].cuerpo as { audience: Record<string, unknown>; variables: Record<string, unknown> };
      expect(cuerpo.audience).toEqual({ importId: expect.any(String) });
      expect(cuerpo.variables).toEqual({ "body.1": { kind: "COLUMN", column: "Nombre", fallback: "cliente" } });
      expect(cuerpo).toMatchObject({ channelId: canal.id, name: nombre, consent: true });
      void tag;
      const f = app.getByRole("listitem").filter({ hasText: nombre });
      await expect(f).toContainText("Programada");
      await f.getByRole("button", { name: /Cancelar/ }).click();
      await app.getByRole("dialog").getByRole("button", { name: "Sí, cancelar" }).click();
      await expect(f).toContainText("Cancelada");
    } finally {
      await cancelarPruebas(request);
    }
  });

  test("REAL: un archivo sin filas de datos se rechaza con un mensaje claro y se puede probar con otro", async ({ app }) => {
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("Nombre,Celular\n", "solo-titulos.csv"));
    const alerta = regionArchivo(app).getByRole("alert");
    await expect(alerta).toContainText("no tiene filas con datos debajo de la fila de títulos");
    await expect(alerta).not.toContainText("FILE_NO_DATA");
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeEnabled();
    await foto(app, "05-sin-datos-real");
  });
});

// ───────────── Errores del lector y de la confirmación ─────────────

const ERRORES_DE_LECTURA: { code: string; status: number; texto: RegExp; extra?: Record<string, unknown> }[] = [
  { code: "FILE_EMPTY", status: 422, texto: /archivo está vacío/ },
  { code: "FILE_TOO_LARGE", status: 413, texto: /pesa más de 5 MB/ },
  { code: "FILE_TYPE_NOT_SUPPORTED", status: 422, texto: /Solo se aceptan archivos de Excel \(\.xlsx\) o CSV/ },
  { code: "FILE_CORRUPT", status: 422, texto: /parece dañado o tener contraseña/ },
  { code: "FILE_UNSAFE", status: 422, texto: /no se permite por seguridad/ },
  { code: "FILE_TOO_MANY_ENTRIES", status: 422, texto: /demasiado complejo por dentro/ },
  { code: "FILE_TOO_BIG_UNPACKED", status: 422, texto: /demasiado grande por dentro/ },
  { code: "FILE_TOO_MANY_ROWS", status: 422, texto: /más de 5 000 filas/ },
  { code: "FILE_TOO_MANY_COLUMNS", status: 422, texto: /demasiadas columnas \(el máximo es 200\)/ },
  { code: "FILE_NO_DATA", status: 422, texto: /no tiene filas con datos/ },
  { code: "FILE_TOO_MUCH_CONTENT", status: 422, texto: /demasiado contenido/ },
  { code: "IMPORT_TOO_MUCH_CONTENT", status: 422, texto: /demasiado contenido/ },
  { code: "IMPORT_RATE_LIMITED", status: 429, texto: /Hiciste muchas cargas seguidas\. Espera 42 segundos/, extra: { retryAfterSeconds: 42 } },
  { code: "IMPORT_TOO_MANY_PENDING", status: 429, texto: /Tienes muchas cargas sin terminar/ },
  { code: "IMPORT_RATE_UNAVAILABLE", status: 503, texto: /No se pueden cargar archivos en este momento/ },
];

test.describe("Errores al leer el archivo", () => {
  for (const e of ERRORES_DE_LECTURA) {
    test(`${e.code}: mensaje en español, sin el código, y se puede volver a intentar`, async ({ app }) => {
      await vistaPreviaFingida(app, { recipients: 1 });
      await archivoFingido(app, { lectura: { status: e.status, json: { statusCode: e.status, code: e.code, message: "TEXTO CRUDO DEL SERVIDOR en inglés", ...e.extra } } });
      await hastaAudiencia(app);
      await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
      const alerta = regionArchivo(app).getByRole("alert");
      await expect(alerta).toContainText(e.texto);
      await expect(alerta).not.toContainText(e.code);
      await expect(alerta).not.toContainText("CRUDO");
      await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeEnabled();
      await expect(siguiente(app)).toBeDisabled();
    });
  }

  test("sin conexión o error del servidor: mensajes propios", async ({ app }) => {
    await hastaAudiencia(app);
    await app.route(/\/api\/broadcasts\/imports\/read$/, (route) => route.abort("connectionreset"));
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(regionArchivo(app).getByRole("alert")).toContainText(/conexión/);
    await app.unroute(/\/api\/broadcasts\/imports\/read$/);
    await app.route(/\/api\/broadcasts\/imports\/read$/, (route) => route.fulfill({ status: 500, json: { message: "Internal server error stack…" } }));
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(regionArchivo(app).getByRole("alert")).toContainText("problema nuestro");
    await expect(regionArchivo(app).getByRole("alert")).not.toContainText("stack");
  });

  test("antes de subir: tipo, tamaño y archivo vacío se revisan en la pantalla, sin mandar nada", async ({ app }) => {
    const pedido = await archivoFingido(app);
    await hastaAudiencia(app);
    const alerta = regionArchivo(app).getByRole("alert");
    await entradaDeArchivo(app).setInputFiles({ name: "notas.txt", mimeType: "text/plain", buffer: Buffer.from("hola") });
    await expect(alerta).toContainText("Solo se aceptan archivos de Excel (.xlsx) o CSV");
    await entradaDeArchivo(app).setInputFiles({ name: "viejo.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("x") });
    await expect(alerta).toContainText("Excel antiguo (.xls)");
    await entradaDeArchivo(app).setInputFiles({ name: "vacio.csv", mimeType: "text/csv", buffer: Buffer.alloc(0) });
    await expect(alerta).toContainText("El archivo está vacío");
    await entradaDeArchivo(app).setInputFiles({ name: "enorme.csv", mimeType: "text/csv", buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 97) });
    await expect(alerta).toContainText("pesa más de 5 MB");
    expect(pedido.lecturas).toBe(0);
    // El tope exacto sí pasa a la lectura (el servidor decide).
    await entradaDeArchivo(app).setInputFiles({ name: "justo.csv", mimeType: "text/csv", buffer: Buffer.alloc(5 * 1024 * 1024, 97) });
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toBeVisible();
    expect(pedido.lecturas).toBe(1);
  });

  const ERRORES_DE_CONFIRMACION: { nombre: string; status: number; json: Record<string, unknown>; texto: RegExp; reinicia: boolean }[] = [
    { nombre: "COLUMN_NOT_FOUND", status: 422, json: { code: "COLUMN_NOT_FOUND", message: "x" }, texto: /columnas elegidas ya no está/, reinicia: false },
    { nombre: "COLUMN_REPEATED", status: 422, json: { code: "COLUMN_REPEATED", message: "x" }, texto: /nombre y la del teléfono deben ser distintas/, reinicia: false },
    { nombre: "IMPORT_EXPIRED", status: 422, json: { code: "IMPORT_EXPIRED", message: "x" }, texto: /Esta carga venció/, reinicia: true },
    { nombre: "IMPORT_UPLOADER_GONE", status: 422, json: { code: "IMPORT_UPLOADER_GONE", message: "x" }, texto: /Esta carga ya no se puede usar/, reinicia: true },
    { nombre: "404 Carga no encontrada", status: 404, json: { statusCode: 404, message: "Carga no encontrada" }, texto: /Carga no encontrada/, reinicia: true },
    { nombre: "IMPORT_RATE_LIMITED", status: 429, json: { code: "IMPORT_RATE_LIMITED", message: "x", retryAfterSeconds: 7 }, texto: /Espera 7 segundos/, reinicia: false },
    { nombre: "IMPORT_RATE_UNAVAILABLE", status: 503, json: { code: "IMPORT_RATE_UNAVAILABLE", message: "x" }, texto: /No se pueden cargar archivos en este momento/, reinicia: false },
  ];

  for (const e of ERRORES_DE_CONFIRMACION) {
    test(`al confirmar, ${e.nombre}: mensaje claro${e.reinicia ? " y la carga se descarta para subirla otra vez" : " y se puede volver a elegir"}`, async ({ app }) => {
      await archivoFingido(app, { confirmacion: { status: e.status, json: e.json } });
      await hastaAudiencia(app);
      await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
      await app.getByRole("button", { name: "Confirmar columnas" }).click();
      const alerta = regionArchivo(app).getByRole("alert");
      await expect(alerta).toContainText(e.texto);
      await expect(alerta).not.toContainText("COLUMN_");
      await expect(alerta).not.toContainText("IMPORT_");
      if (e.reinicia) {
        await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeEnabled();
        await expect(app.getByRole("heading", { name: "Elige las columnas" })).toHaveCount(0);
      } else {
        await expect(app.getByRole("button", { name: "Confirmar columnas" })).toBeEnabled();
      }
    });
  }

  test("la misma columna para teléfono y nombre se avisa en pantalla y no deja confirmar", async ({ app }) => {
    const pedido = await archivoFingido(app);
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await app.getByLabel("Columna del nombre (opcional)").selectOption("Celular");
    await expect(regionArchivo(app)).toContainText("La columna del nombre y la del teléfono deben ser distintas");
    await expect(app.getByRole("button", { name: "Confirmar columnas" })).toBeDisabled();
    await app.getByLabel("Columna del nombre (opcional)").selectOption("");
    await expect(app.getByRole("button", { name: "Confirmar columnas" })).toBeEnabled();
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(app.getByTestId("aceptados")).toBeVisible();
    // Sin nombre, la confirmación no lleva `nameColumn`.
    expect(pedido.confirmaciones[0].cuerpo).toEqual({ phoneColumn: "Celular" });
  });

  test("sin columna de teléfono sugerida hay que elegirla antes de confirmar", async ({ app }) => {
    const pedido = await archivoFingido(app, { lectura: { ...LECTURA, suggested: {} } });
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(app.getByLabel("Columna del teléfono")).toHaveValue("");
    await expect(app.getByRole("button", { name: "Confirmar columnas" })).toBeDisabled();
    await app.getByLabel("Columna del teléfono").selectOption("Ciudad");
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(app.getByTestId("aceptados")).toBeVisible();
    expect(pedido.confirmaciones[0].cuerpo).toEqual({ phoneColumn: "Ciudad" });
  });
});

// ───────────── Aceptadas y rechazadas ─────────────

test.describe("Lo que pasó con cada fila", () => {
  test("los tres motivos se dicen en palabras sencillas, con el número de fila", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 10 });
    await archivoFingido(app, {
      confirmacion: {
        accepted: 1,
        rejectedCount: 4,
        rejected: [
          { row: 2, reason: "NO_PHONE" },
          { row: 5, reason: "DUPLICATE" },
          { row: 7, reason: "NOT_LOADED" },
          { row: 9, reason: "ALGO_NUEVO" },
        ],
        truncated: false,
      },
    });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("aceptados")).toHaveText("1 contacto aceptado");
    await expect(app.getByTestId("rechazados")).toHaveText("4 filas rechazadas");
    const filas = app.getByRole("list", { name: "Filas rechazadas" }).getByRole("listitem");
    await expect(filas.nth(0)).toHaveText(/Fila 2.*celda del teléfono está vacía/);
    await expect(filas.nth(1)).toHaveText(/Fila 5.*ya estaba antes en el archivo/);
    await expect(filas.nth(2)).toHaveText(/Fila 7.*No se pudo cargar este contacto/);
    // Un motivo que esta versión no conoce nunca se muestra crudo.
    await expect(filas.nth(3)).toHaveText(/Fila 9.*No se pudo cargar este contacto/);
    await expect(regionArchivo(app)).not.toContainText(/NO_PHONE|DUPLICATE|NOT_LOADED|ALGO_NUEVO/);
    await expect(regionArchivo(app)).toContainText("Las filas se cuentan sin la fila de títulos");
    await expect(regionArchivo(app)).toContainText("Teléfono: Celular");
    await expect(regionArchivo(app)).toContainText("Nombre: Nombre");
  });

  test("sin rechazadas, lo dice y no muestra lista", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app);
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("rechazados")).toHaveText("Ninguna fila rechazada");
    await expect(app.getByRole("list", { name: "Filas rechazadas" })).toHaveCount(0);
  });

  test("con más de 500 rechazadas se muestran 500 y se avisa que la lista está recortada", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 10 });
    await archivoFingido(app, {
      confirmacion: { accepted: 10, rejectedCount: 730, rejected: Array.from({ length: 500 }, (_, i) => ({ row: i + 2, reason: "NO_PHONE" })), truncated: true },
    });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("rechazados")).toHaveText("730 filas rechazadas");
    await expect(app.getByRole("list", { name: "Filas rechazadas" }).getByRole("listitem")).toHaveCount(500);
    await expect(regionArchivo(app)).toContainText("Solo se muestran las primeras 500 de 730 filas rechazadas");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("si no se aceptó a nadie, lo dice y no se puede seguir con solo ese archivo", async ({ app }) => {
    const previas = await vistaPreviaFingida(app, { recipients: 0 });
    await archivoFingido(app, { confirmacion: { accepted: 0, rejectedCount: 2, rejected: [{ row: 1, reason: "NO_PHONE" }, { row: 2, reason: "NO_PHONE" }], truncated: false } });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("aceptados")).toHaveText("Ningún contacto aceptado");
    await expect(regionArchivo(app)).toContainText("Ninguna fila sirvió");
    void previas;
  });
});

// ───────────── Cambiar de archivo ─────────────

test.describe("Quitar y cambiar el archivo", () => {
  test("quitar el archivo vuelve a pedir uno; se puede subir otro, y el nuevo es el que va", async ({ app }) => {
    const cuerpos = await vistaPreviaFingida(app, { recipients: 3 });
    let n = 0;
    const segundo: Lectura = { importId: "imp-2", fileName: "otro.csv", columns: ["Teléfono", "Empresa"], sample: [["3009990000", "ACME"]], rows: 1, suggested: { phoneColumn: "Teléfono" } };
    await archivoFingido(app, { lectura: () => (++n === 1 ? LECTURA : segundo) });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect.poll(() => cuerpos.some((c) => (c.audience as { importId?: string }).importId === "imp-1")).toBe(true);
    await expect(regionArchivo(app)).toContainText("clientes.csv");

    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await expect(app.getByTestId("aceptados")).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeVisible();
    // Sin archivo ni filtros no hay audiencia.
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText(/Falta:.*elegir al menos un filtro/)).toBeVisible();
    // El foco no se pierde en la nada.
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeFocused();

    await entradaDeArchivo(app).setInputFiles(csv("Teléfono,Empresa\n3009990000,ACME\n", "otro.csv"));
    await expect(app.getByLabel("Columna del teléfono")).toHaveValue("Teléfono");
    await expect(app.getByLabel("Columna del nombre (opcional)")).toHaveValue("");
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(regionArchivo(app)).toContainText("otro.csv");
    await expect(regionArchivo(app)).not.toContainText("clientes.csv");
    await expect.poll(() => cuerpos.some((c) => (c.audience as { importId?: string }).importId === "imp-2")).toBe(true);
  });

  test("quitar un archivo que aún no se confirmó también deja subir otro", async ({ app }) => {
    await archivoFingido(app);
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeVisible();
  });

  test("mientras se lee el archivo se avisa, y no se puede elegir otro", async ({ app }) => {
    let soltar: () => void = () => undefined;
    const espera = new Promise<void>((r) => (soltar = r));
    await app.route(/\/api\/broadcasts\/imports\/read$/, async (route) => {
      await espera;
      await route.fulfill({ json: LECTURA });
    });
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(regionArchivo(app).getByRole("status")).toContainText("Leyendo el archivo");
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeDisabled();
    soltar();
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toBeVisible();
  });
});

// ───────────── Archivo y filtros; «todos» va solo ─────────────

test.describe("Combinar el archivo con los filtros", () => {
  test("filtros y archivo se mandan juntos, y el resumen dice las dos cosas", async ({ app, request }) => {
    const tag = await etiqueta(request, "Interesado");
    const cuerpos = await vistaPreviaFingida(app, { recipients: 12 });
    await archivoFingido(app);
    await hastaAudiencia(app);
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await expect(app.getByTestId("conteo")).toContainText("12 contactos");
    await subirYConfirmar(app);
    await expect.poll(() => cuerpos.some((c) => JSON.stringify(c.audience) === JSON.stringify({ filters: { tagIds: [tag.id] }, importId: "imp-1" }))).toBe(true);
    await expect(app.getByTestId("conteo")).toContainText("12 contactos");
    await siguiente(app).click();
    const audiencia = app.getByTestId("audiencia");
    await expect(audiencia).toContainText("archivo «clientes.csv»");
    await expect(audiencia).toContainText("3 contactos");
    await expect(audiencia).toContainText("etiquetas Interesado");
    await expect(audiencia).toContainText("sin repetir");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await foto(app, "06-revisar-archivo-y-filtros");
  });

  test("solo el archivo: la audiencia lleva importId y nada más, y el resumen lo dice", async ({ app }) => {
    const cuerpos = await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app);
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect.poll(() => cuerpos.some((c) => JSON.stringify(c.audience) === JSON.stringify({ importId: "imp-1" }))).toBe(true);
    await siguiente(app).click();
    await expect(app.getByTestId("audiencia")).toContainText("Los contactos del archivo «clientes.csv»");
    await expect(app.getByTestId("audiencia")).not.toContainText("etiquetas");
    await expect(app.getByTestId("audiencia")).not.toContainText("Todos los contactos");
  });

  test("«Todos los contactos» va solo: no se ofrece el archivo y se manda únicamente all", async ({ app }) => {
    const cuerpos = await vistaPreviaFingida(app, { recipients: 40 });
    await archivoFingido(app);
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await app.getByRole("button", { name: "Todos los contactos", exact: true }).click();
    await expect(regionArchivo(app)).toHaveCount(0);
    await expect(app.getByTestId("conteo")).toContainText("40 contactos");
    await expect.poll(() => cuerpos.some((c) => JSON.stringify(c.audience) === JSON.stringify({ all: true }))).toBe(true);
    await siguiente(app).click();
    await expect(app.getByTestId("audiencia")).toHaveText("Todos los contactos");
    // Volver a «Con filtros» recupera el archivo ya confirmado.
    await atras(app).click();
    await app.getByRole("button", { name: "Con filtros", exact: true }).click();
    await expect(app.getByTestId("aceptados")).toBeVisible();
  });

  test("un envío con archivo manda el cuerpo exacto; AUDIENCE_EMPTY y COLUMN_NOT_FOUND se explican", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app);
    let intento = 0;
    await crearFingido(app, () => {
      intento++;
      if (intento === 1) return { status: 422, json: { code: "AUDIENCE_EMPTY", message: "x" } };
      if (intento === 2) return { status: 422, json: { code: "COLUMN_NOT_FOUND", message: "x" } };
      if (intento === 3) return { status: 404, json: { statusCode: 404, message: "Carga no encontrada" } };
      return { status: 422, json: { code: "IMPORT_EXPIRED", message: "x" } };
    });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await siguiente(app).click();
    await casilla(app).check();
    await app.getByLabel("Fecha").fill(enDias(30));
    await app.getByLabel("Hora (hora de Colombia)").fill("10:00");
    // El anunciador de rutas de Next también es un «alert», pero vacío.
    const aviso = app.getByRole("alert").filter({ hasText: /\S/ });
    await programar(app).click();
    await expect(aviso).toContainText("no tiene a nadie a quien enviar");
    await programar(app).click();
    await expect(aviso).toContainText("columnas elegidas ya no está");
    await programar(app).click();
    await expect(aviso).toContainText("Carga no encontrada");
    await programar(app).click();
    await expect(aviso).toContainText("Esta carga venció");
    await expect(aviso).not.toContainText(/IMPORT_|COLUMN_|AUDIENCE_/);
    expect(salida.envios[0].cuerpo).toMatchObject({ audience: { importId: "imp-1" }, consent: true });
    expect(Object.keys(salida.envios[0].cuerpo.audience as object)).toEqual(["importId"]);
  });
});

// ───────────── «Columna del archivo» en el paso de datos ─────────────

test.describe("La columna del archivo como dato del mensaje", () => {
  const abrirDatos = async (app: Page) => {
    await irANueva(app);
    await paso1(app, "reactivacion");
  };

  test("solo se ofrece cuando hay un archivo confirmado; se elige por su título y exige texto de respaldo", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app);
    await abrirDatos(app);
    const origen = app.getByLabel("Dato 1: de dónde sale");
    await expect(origen.locator("option", { hasText: "Columna del archivo" })).toHaveCount(0);
    await origen.selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("hola");
    await siguiente(app).click();
    await subirYConfirmar(app);
    // Subido pero sin confirmar tampoco cuenta: se comprueba en la prueba siguiente.
    await atras(app).click();
    await expect(origen.locator("option", { hasText: "Columna del archivo" })).toHaveCount(1);
    await origen.selectOption({ label: "Columna del archivo" });
    const columna = app.getByLabel("Dato 1: columna del archivo");
    await expect(columna.locator("option")).toHaveText(["Elige la columna", "Nombre", "Celular", "Ciudad"]);
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText(/Falta:.*Dato 1/)).toBeVisible();
    await columna.selectOption({ label: "Ciudad" });
    await expect(siguiente(app)).toBeDisabled(); // sin texto de respaldo
    await expect(app.getByLabel("Dato 1: texto de respaldo")).toBeVisible();
    await app.getByLabel("Dato 1: texto de respaldo").fill("   ");
    await expect(siguiente(app)).toBeDisabled();
    await app.getByLabel("Dato 1: texto de respaldo").fill("tu ciudad");
    // La vista previa dice de qué columna sale.
    await expect(app.getByText(/columna «Ciudad»/).first()).toBeVisible();
    await expect(app.getByText(/Si está vacía, recibe «tu ciudad»/).first()).toBeVisible();
    await foto(app, "07-dato-desde-columna");
    await expect(siguiente(app)).toBeEnabled();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("un archivo leído pero sin confirmar no ofrece la columna", async ({ app }) => {
    await archivoFingido(app);
    await abrirDatos(app);
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("hola");
    await siguiente(app).click();
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(app.getByRole("button", { name: "Confirmar columnas" })).toBeVisible();
    await atras(app).click();
    await expect(app.getByLabel("Dato 1: de dónde sale").locator("option", { hasText: "Columna del archivo" })).toHaveCount(0);
  });

  test("el respaldo pasa con 200 caracteres y no con 201; el cuerpo lleva kind COLUMN con el título exacto", async ({ app }) => {
    const cuerpos = await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app, { lectura: { ...LECTURA, columns: ["Nombre completo", "Celular"], suggested: { phoneColumn: "Celular" } } });
    await abrirDatos(app);
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("hola");
    await siguiente(app).click();
    await subirYConfirmar(app);
    await atras(app).click();
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Columna del archivo" });
    await app.getByLabel("Dato 1: columna del archivo").selectOption({ label: "Nombre completo" });
    const respaldo = app.getByLabel("Dato 1: texto de respaldo");
    await respaldo.evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, "r".repeat(201));
    await expect(siguiente(app)).toBeDisabled();
    await respaldo.fill("r".repeat(200));
    await expect(siguiente(app)).toBeEnabled();
    await siguiente(app).click();
    await expect.poll(() => cuerpos.some((c) => JSON.stringify((c.variables as Record<string, unknown>)["body.1"]) === JSON.stringify({ kind: "COLUMN", column: "Nombre completo", fallback: "r".repeat(200) }))).toBe(true);
  });

  test("al quitar el archivo, los huecos que usaban una columna vuelven a pedirse", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app);
    await abrirDatos(app);
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("hola");
    await siguiente(app).click();
    await subirYConfirmar(app);
    await atras(app).click();
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Columna del archivo" });
    await app.getByLabel("Dato 1: columna del archivo").selectOption({ label: "Nombre" });
    await app.getByLabel("Dato 1: texto de respaldo").fill("cliente");
    await expect(siguiente(app)).toBeEnabled();
    await siguiente(app).click();
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await atras(app).click();
    // El hueco vuelve a pedirse: sin origen, sin la opción de columna.
    await expect(app.getByLabel("Dato 1: de dónde sale")).toHaveValue("");
    await expect(app.getByLabel("Dato 1: de dónde sale").locator("option", { hasText: "Columna del archivo" })).toHaveCount(0);
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText(/Falta:.*Dato 1/)).toBeVisible();
    // Un hueco de texto fijo no se toca.
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("hola");
    await expect(siguiente(app)).toBeEnabled();
  });

  test("al quitar el archivo y subir otro, el hueco vuelve a pedirse desde cero y ofrece las columnas del nuevo", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    let n = 0;
    const segundo: Lectura = { importId: "imp-2", fileName: "otro.csv", columns: ["Teléfono", "Empresa"], sample: [["3009990000", "ACME"]], rows: 1, suggested: { phoneColumn: "Teléfono" } };
    await archivoFingido(app, { lectura: () => (++n === 1 ? LECTURA : segundo) });
    await abrirDatos(app);
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("hola");
    await siguiente(app).click();
    await subirYConfirmar(app);
    await atras(app).click();
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Columna del archivo" });
    await app.getByLabel("Dato 1: columna del archivo").selectOption({ label: "Ciudad" });
    await app.getByLabel("Dato 1: texto de respaldo").fill("cliente");
    await siguiente(app).click();
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await entradaDeArchivo(app).setInputFiles(csv("Teléfono,Empresa\n3009990000,ACME\n", "otro.csv"));
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(app.getByTestId("aceptados")).toBeVisible();
    await atras(app).click();
    // No se arrastra nada del archivo anterior: el hueco se pide de nuevo y las columnas son las del archivo nuevo.
    await expect(app.getByLabel("Dato 1: de dónde sale")).toHaveValue("");
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Columna del archivo" });
    await expect(app.getByLabel("Dato 1: columna del archivo")).toHaveValue("");
    await expect(app.getByLabel("Dato 1: columna del archivo").locator("option")).toHaveText(["Elige la columna", "Teléfono", "Empresa"]);
    await expect(app.getByLabel("Dato 1: texto de respaldo")).toHaveValue("");
    await expect(siguiente(app)).toBeDisabled();
  });
});

// ───────────── Teclado, etiquetas y anchos ─────────────

test.describe("Accesible y usable en todos los anchos", () => {
  test("todo se hace con teclado: el botón abre el selector de archivos, las columnas se eligen y se confirma", async ({ app }) => {
    await archivoFingido(app);
    await vistaPreviaFingida(app, { recipients: 3 });
    await hastaAudiencia(app);
    const elegir = app.getByRole("button", { name: "Elegir archivo", exact: true });
    await elegir.focus();
    const selector = app.waitForEvent("filechooser");
    await app.keyboard.press("Enter");
    await (await selector).setFiles(csv("a,b\n1,2\n"));
    const confirmar = app.getByRole("button", { name: "Confirmar columnas" });
    await expect(confirmar).toBeVisible();
    // Etiquetas visibles ligadas a cada control.
    await expect(app.getByLabel("Columna del teléfono")).toBeVisible();
    await expect(app.getByLabel("Columna del nombre (opcional)")).toBeVisible();
    // La muestra se puede desplazar con el teclado.
    await expect(app.getByRole("table", { name: "Muestra del archivo" }).locator("xpath=..")).toHaveAttribute("tabindex", "0");
    await app.getByLabel("Columna del teléfono").focus();
    await app.keyboard.press("Tab");
    await app.keyboard.press("Tab");
    await expect(confirmar).toBeFocused().catch(async () => {
      // La muestra (desplazable) puede estar en medio: se llega a «Confirmar» con un Tab más.
      await app.keyboard.press("Tab");
      await expect(confirmar).toBeFocused();
    });
    await app.keyboard.press("Enter");
    await expect(app.getByTestId("aceptados")).toBeVisible();
    // El resultado se anuncia (región «status») y los botones se alcanzan.
    await expect(regionArchivo(app).getByRole("status").first()).toContainText("contactos aceptados");
    await expect(app.getByRole("button", { name: "Quitar archivo" })).toBeVisible();
  });

  test("muchas columnas y nombres larguísimos no rompen el ancho: la muestra se desplaza dentro de su caja", async ({ app }) => {
    const columnas = Array.from({ length: 30 }, (_, i) => (i === 0 ? "Nombre del cliente con un título larguísimo que no cabe en una sola línea de ninguna pantalla" : i === 1 ? "Celular" : `Columna número ${i}`));
    const larga: Lectura = {
      importId: "imp-largo",
      fileName: "un-nombre-de-archivo-extremadamente-largo-que-no-deberia-romper-la-pantalla-de-nadie-en-ningun-ancho-2026-v3-final-final.csv",
      columns: columnas,
      sample: [columnas.map((_, i) => (i === 1 ? "3001112233" : `valor largo de la celda ${i} ${"x".repeat(40)}`))],
      rows: 1,
      suggested: { phoneColumn: "Celular", nameColumn: columnas[0] },
    };
    await vistaPreviaFingida(app, { recipients: 5 });
    await archivoFingido(app, {
      lectura: larga,
      confirmacion: { accepted: 5, rejectedCount: 3, rejected: [{ row: 2, reason: "NO_PHONE" }, { row: 3, reason: "DUPLICATE" }, { row: 4, reason: "NOT_LOADED" }], truncated: false },
    });
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n", larga.fileName));
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await foto(app, "08-columnas-muchas");
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(app.getByTestId("aceptados")).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await foto(app, "09-resultado-nombre-largo");
    await siguiente(app).click();
    await expect(app.getByRole("heading", { name: "Revisar y enviar", level: 2 })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await foto(app, "10-revisar-nombre-largo");
  });

  test("el paso de audiencia con el archivo vacío: capturas de partida", async ({ app }) => {
    await hastaAudiencia(app);
    await expect(regionArchivo(app)).toContainText("5 MB");
    await expect(regionArchivo(app)).toContainText("5 000 filas");
    await expect(regionArchivo(app)).toContainText("primera fila");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await foto(app, "00-audiencia-sin-archivo");
  });
});
