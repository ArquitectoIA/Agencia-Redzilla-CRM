import { mkdirSync } from "node:fs";
import type { APIRequestContext, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";
import { DIA, DIAS_LEJOS, PREFIJO_REAL, URL_CREAR, protegerEnvios, type Salida } from "./red-de-envios";

/**
 * Difusiones, audiencia desde un archivo (T18): subir .xlsx o .csv, elegir la columna de teléfono y la de nombre,
 * confirmar, ver aceptadas y rechazadas con su motivo; combinar con filtros; la columna del archivo como dato de un
 * hueco de la plantilla (solo con archivo confirmado); el resumen del último paso.
 *
 * Qué va contra el servidor de verdad y qué va fingido (NINGUNA prueba envía algo de verdad):
 *  - REAL (pocas subidas, el servidor deja 10 por minuto y 20 sin confirmar por persona; todo lo que se sube se confirma):
 *    un CSV con teléfonos fijos reservados para las pruebas (57300000xxxx), de punta a punta (columnas, muestra, aceptadas, rechazadas con
 *    motivo, columna como dato, conteo, programar a más de 150 días y cancelar en `finally`), y un CSV sin filas de datos.
 *  - FINGIDO: todos los códigos de error del lector y de la confirmación, el tope de 500 rechazadas, el cambio de archivo,
 *    la combinación con filtros y «todos», los anchos con muchas columnas.
 *  - Red de seguridad (compartida con difusiones-enviar: `e2e/red-de-envios.ts`): todo `POST /api/broadcasts` que no sea una
 *    programada a más de 150 días Y con un nombre que empiece por «E2E real » se corta en el navegador y la prueba falla si
 *    llegó a salir uno. Una prueba por condición la vigila.
 */

const CAPTURAS = "e2e/capturas/difusiones-archivo";
mkdirSync(CAPTURAS, { recursive: true });

const CASILLA = "Confirmo que tengo permiso de estas personas para escribirles y que soy responsable de este envío";
const enDias = (dias: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(Date.now() + dias * DIA));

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

/**
 * Teléfonos nacionales reservados para las pruebas contra el servidor real (rango 57300000xxxx, inventado): son los mismos
 * en cada corrida, así que los contactos que crea la carga se reutilizan y no se acumulan.
 */
const TELEFONOS_E2E = ["3000000101", "3000000102"];
/** Las etiquetas de las cargas de estas pruebas se llaman «Carga <archivo> <fecha> #<id>» y el archivo empieza así. */
const ARCHIVO_E2E = "e2e-";

/**
 * Borra las etiquetas «Carga e2e-…» (la que creó esta corrida y las que dejaron corridas que fallaron antes de llegar aquí)
 * con la ruta que ya existe, `DELETE /api/tags/:id`. Los contactos y la ficha de la carga no tienen ruta de borrado: quedan.
 */
async function borrarEtiquetasDeCarga(request: APIRequestContext) {
  const todas = await leer<{ id: string; name: string }[]>(request, "/tags");
  for (const t of todas.filter((x) => x.name.startsWith(`Carga ${ARCHIVO_E2E}`))) {
    const res = await request.delete(`/api/tags/${t.id}`, { headers: cabeceras("propietario") });
    if (!res.ok()) throw new Error(`No se pudo borrar la etiqueta de prueba «${t.name}» (${res.status()}): bórrala a mano`);
  }
}

/** Cancela lo programado por estas pruebas (cualquier nombre que empiece por el prefijo de prueba). */
async function cancelarPruebas(request: APIRequestContext) {
  const { broadcasts } = await leer<{ broadcasts: { id: string; name: string; status: string }[] }>(request, "/broadcasts");
  for (const b of broadcasts.filter((x) => x.name.startsWith(PREFIJO_REAL) && (x.status === "SCHEDULED" || x.status === "SENDING"))) {
    const res = await request.post(`/api/broadcasts/${b.id}/cancel`, { headers: cabeceras("propietario") });
    if (!res.ok()) throw new Error(`No se pudo cancelar la difusión de prueba «${b.name}» (${res.status()}): quedó programada en la base local, cancélala a mano`);
  }
}

// ───────────── Red de seguridad y dobles ─────────────

async function crearFingido(page: Page, responder: (cuerpo: Record<string, unknown>) => { status: number; json?: unknown }) {
  await page.route(URL_CREAR, async (route) => {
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
  /** Cargas que la pantalla pidió descartar (DELETE). */
  descartes: string[];
  confirmaciones: { id: string; cuerpo: Record<string, unknown> }[];
}

/** Dobles de `read` y `confirm`: cada uno responde lo que se le diga; apunta lo que le llega. */
async function archivoFingido(page: Page, o: { lectura?: Lectura | (() => Lectura) | { status: number; json: unknown }; confirmacion?: Confirmacion | { status: number; json: unknown }; /** Qué contesta el DELETE (por defecto, 204). */ descartar?: { status: number; json?: unknown }; /** Retrasa la respuesta de la confirmación hasta que esta promesa se cumpla. */ retrasarConfirmacion?: Promise<void> } = {}): Promise<Pedido> {
  const pedido: Pedido = { lecturas: 0, descartes: [], confirmaciones: [] };
  await page.route(/\/api\/broadcasts\/imports\/[^/]+$/, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    pedido.descartes.push(route.request().url().split("/").pop()!);
    return route.fulfill({ status: o.descartar?.status ?? 204, json: o.descartar?.json });
  });
  await page.route(/\/api\/broadcasts\/imports\/read$/, (route) => {
    pedido.lecturas++;
    const l = o.lectura ?? LECTURA;
    if (typeof l === "function") return route.fulfill({ json: l() });
    if ("status" in l) return route.fulfill({ status: l.status, json: l.json });
    return route.fulfill({ json: l });
  });
  await page.route(/\/api\/broadcasts\/imports\/[^/]+\/confirm$/, async (route) => {
    pedido.confirmaciones.push({ id: route.request().url().split("/").slice(-2)[0], cuerpo: route.request().postDataJSON() as Record<string, unknown> });
    if (o.retrasarConfirmacion) await o.retrasarConfirmacion;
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
    // Teléfonos FIJOS reservados para estas pruebas (57300000xxxx): todas las corridas reutilizan los mismos dos contactos
    // en vez de crear nuevos (no hay ruta para borrar un contacto ni una carga confirmada). Solo se crean la primera vez.
    const tel = (n: number) => TELEFONOS_E2E[n - 1];
    const nombre = `${PREFIJO_REAL}${Date.now()}`;
    const archivo = `${ARCHIVO_E2E}${Date.now()}.csv`;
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
      await borrarEtiquetasDeCarga(request);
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
  { code: "IMPORT_TOO_MANY_PENDING", status: 429, texto: /Tienes muchos archivos subidos sin terminar\. Se liberan solos en un día; si necesitas subir ya, avisa a soporte\./ },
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

  test("si no se aceptó a nadie, lo dice; el paso deja seguir pero el último paso no deja enviar ni programar", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 0 });
    await archivoFingido(app, { confirmacion: { accepted: 0, rejectedCount: 2, rejected: [{ row: 1, reason: "NO_PHONE" }, { row: 2, reason: "NO_PHONE" }], truncated: false } });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("aceptados")).toHaveText("Ningún contacto aceptado");
    await expect(regionArchivo(app)).toContainText("Ninguna fila sirvió");
    // El servidor cuenta 0 destinatarios: se puede ver el resumen, pero no se puede enviar ni programar.
    await siguiente(app).click();
    await expect(app.getByTestId("destinatarios")).toContainText("0 personas");
    await expect(app.getByRole("alert").filter({ hasText: "no tiene a nadie a quien enviar" })).toBeVisible();
    await casilla(app).check();
    await app.getByLabel("Fecha").fill(enDias(30));
    await app.getByLabel("Hora (hora de Colombia)").fill("10:00");
    await expect(programar(app)).toBeDisabled();
    await expect(app.getByRole("button", { name: "Enviar ahora", exact: true })).toBeDisabled();
    expect(salida.envios).toEqual([]);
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
    await expect.poll(() => cuerpos.at(-1)?.audience).toEqual({ importId: "imp-1" });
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
    await expect.poll(() => cuerpos.at(-1)?.audience).toEqual({ importId: "imp-2" });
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
    await expect.poll(() => cuerpos.at(-1)?.audience).toEqual({ filters: { tagIds: [tag.id] }, importId: "imp-1" });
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
    await expect.poll(() => cuerpos.at(-1)?.audience).toEqual({ importId: "imp-1" });
    await siguiente(app).click();
    await expect(app.getByTestId("audiencia")).toContainText("Los 3 contactos aceptados del archivo «clientes.csv»");
    await expect(app.getByTestId("audiencia").locator("bdi")).toHaveText("clientes.csv");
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
    await expect.poll(() => cuerpos.at(-1)?.audience).toEqual({ all: true });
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
    await expect(aviso).toContainText("Esta carga venció o ya no existe. Quita el archivo y súbelo otra vez.");
    await expect(app.getByRole("button", { name: "Quitar archivo" })).toBeVisible();
    await programar(app).click();
    await expect(aviso).toContainText("Esta carga venció o ya no existe");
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
    await expect.poll(() => (cuerpos.at(-1)?.variables as Record<string, unknown> | undefined)?.["body.1"]).toEqual({ kind: "COLUMN", column: "Nombre completo", fallback: "r".repeat(200) });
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

// ───────────── Tras la revisión independiente (T18, ronda 2) ─────────────

/** La plantilla tal como la entrega `GET /api/templates`, solo con lo que estas pruebas necesitan. */
const plantillaCon = (id: string, name: string, over: { headerSlot?: boolean; slots?: number } = {}) => {
  const slots = [
    ...(over.headerSlot ? [{ key: "header.1", component: "header", name: "1" }] : []),
    ...Array.from({ length: over.slots ?? 0 }, (_, i) => ({ key: `body.${i + 1}`, component: "body", name: String(i + 1) })),
  ];
  return { id, name, language: "es", category: "MARKETING", body: "Hola", status: "APPROVED", wabaId: "", metaId: null, components: null, media: null, channels: [], structure: { body: "Hola", buttons: [], slots } };
};

async function conPlantillas(page: Page, extras: ReturnType<typeof plantillaCon>[]) {
  await page.route(/\/api\/templates$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const reales = (await (await route.fetch()).json()) as unknown[];
    return route.fulfill({ json: [...reales, ...extras] });
  });
}

/** Paso 1 y 2 con el hueco «Dato 1» como texto fijo; se queda en el paso de audiencia. */
async function hastaAudienciaConHueco(page: Page) {
  await irANueva(page);
  await paso1(page, "reactivacion");
  await page.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
  await page.getByLabel("Dato 1: texto fijo").fill("hola");
  await siguiente(page).click();
  await expect(page.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();
}

/** Con el archivo ya confirmado, vuelve al paso de datos y deja «Dato 1» saliendo de una columna. */
async function datoDesdeColumna(page: Page, columna = "Nombre") {
  await atras(page).click();
  await page.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Columna del archivo" });
  await page.getByLabel("Dato 1: columna del archivo").selectOption({ label: columna });
  await page.getByLabel("Dato 1: texto de respaldo").fill("cliente");
  await siguiente(page).click();
  await expect(page.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();
}

const todos = (page: Page) => page.getByRole("button", { name: "Todos los contactos", exact: true });
const conFiltros = (page: Page) => page.getByRole("button", { name: "Con filtros", exact: true });

test.describe("Un dato de columna con «Todos los contactos»", () => {
  test("no deja la pantalla atascada sin explicación: avisa qué dato, lo dice en la barra, y todo vuelve al regresar a «Con filtros»", async ({ app }) => {
    const cuerpos = await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app);
    await hastaAudienciaConHueco(app);
    await subirYConfirmar(app);
    await datoDesdeColumna(app);
    await expect(siguiente(app)).toBeEnabled();

    await todos(app).click();
    const aviso = app.getByRole("alert").filter({ hasText: "sale de una columna del archivo" });
    await expect(aviso).toContainText("El dato «Dato 1» del mensaje sale de una columna del archivo. Con «Todos los contactos» el archivo no se usa: vuelve a «Con filtros» o cambia ese dato en el paso Datos.");
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText(/Falta: cambiar el dato «Dato 1» \(sale de una columna del archivo\) o volver a «Con filtros»/)).toBeVisible();
    // El conteo no manda a «elegir un filtro» cuando se eligió «todos».
    await expect(app.getByText("Elige al menos un filtro")).toHaveCount(0);
    await expect(app.getByText("Resuelve el aviso de arriba")).toBeVisible();
    await foto(app, "11-columna-con-todos");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    // Una definición con columna y «todos» no se manda a contar (no existe como tal).
    const antes = cuerpos.length;
    await app.waitForTimeout(700);
    expect(cuerpos.length).toBe(antes);

    // Salida 1: volver a «Con filtros».
    await conFiltros(app).click();
    await expect(aviso).toHaveCount(0);
    await expect(app.getByTestId("aceptados")).toBeVisible();
    await expect(siguiente(app)).toBeEnabled();
    // Salida 2: cambiar el dato en el paso Datos.
    await todos(app).click();
    await expect(siguiente(app)).toBeDisabled();
    await atras(app).click();
    await expect(app.getByLabel("Dato 1: de dónde sale")).toHaveValue("");
    await app.getByLabel("Dato 1: de dónde sale").selectOption({ label: "Texto fijo" });
    await app.getByLabel("Dato 1: texto fijo").fill("hola");
    await siguiente(app).click();
    await expect(aviso).toHaveCount(0);
    await expect(app.getByTestId("conteo")).toContainText("3 contactos");
    await expect(siguiente(app)).toBeEnabled();
  });
});

test.describe("Mientras se sube o se confirma el archivo", () => {
  test("no se puede avanzar, retroceder ni cambiar a «todos»; al terminar la respuesta no se pierde", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    let soltarLectura: () => void = () => undefined;
    const lectura = new Promise<void>((r) => (soltarLectura = r));
    await app.route(/\/api\/broadcasts\/imports\/read$/, async (route) => {
      await lectura;
      await route.fulfill({ json: LECTURA });
    });
    await hastaAudiencia(app);
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await expect(app.getByTestId("conteo")).toContainText("3 contactos");
    await expect(siguiente(app)).toBeEnabled();
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(regionArchivo(app).getByRole("status")).toContainText("Leyendo el archivo");
    await expect(siguiente(app)).toBeDisabled();
    await expect(atras(app)).toBeDisabled();
    await expect(todos(app)).toBeDisabled();
    await expect(app.getByText("Falta: esperar a que termine de subir o confirmar el archivo")).toBeVisible();
    // Un clic forzado tampoco avanza.
    await siguiente(app).click({ force: true, noWaitAfter: true, timeout: 1000 }).catch(() => undefined);
    await expect(app.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();
    soltarLectura();
    // La respuesta llega a una pantalla que sigue ahí.
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toBeVisible();
    await expect(app.getByText("esperar a que termine de subir")).toHaveCount(0);
    await expect(atras(app)).toBeEnabled();
  });

  test("durante la confirmación pasa lo mismo, y un doble clic en «Confirmar columnas» manda una sola confirmación", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    let soltar: () => void = () => undefined;
    const espera = new Promise<void>((r) => (soltar = r));
    const pedido = await archivoFingido(app, { retrasarConfirmacion: espera });
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await app.getByRole("button", { name: "Confirmar columnas" }).dblclick();
    await expect(regionArchivo(app).getByRole("status")).toContainText("Confirmando las columnas");
    await expect(siguiente(app)).toBeDisabled();
    await expect(atras(app)).toBeDisabled();
    await expect(todos(app)).toBeDisabled();
    await expect(app.getByText("Falta: esperar a que termine de subir o confirmar el archivo")).toBeVisible();
    await expect.poll(() => pedido.confirmaciones.length).toBe(1);
    soltar();
    await expect(app.getByTestId("aceptados")).toBeVisible();
    expect(pedido.confirmaciones.length).toBe(1);
    await expect(siguiente(app)).toBeEnabled();
  });
});

test.describe("Quitar y descartar", () => {
  test("quitar una carga leída sin confirmar la descarta en el servidor; una confirmada no se descarta", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    const pedido = await archivoFingido(app);
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await expect.poll(() => pedido.descartes).toEqual(["imp-1"]);
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeFocused();
    // Una confirmada: sus contactos ya existen, no se llama a descartar.
    await subirYConfirmar(app);
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeVisible();
    await app.waitForTimeout(500);
    expect(pedido.descartes).toEqual(["imp-1"]);
  });

  test("si descartar falla en el servidor, igual se quita en pantalla y no se muestra ningún error", async ({ app }) => {
    const pedido = await archivoFingido(app, { descartar: { status: 500, json: { message: "boom" } } });
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await expect.poll(() => pedido.descartes.length).toBe(1);
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toHaveCount(0);
    await expect(regionArchivo(app).getByRole("alert")).toHaveCount(0);
  });

  test("con un archivo ya leído o confirmado, elegir otro por el campo oculto se ignora: no hay dos cargas a la vez", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    const pedido = await archivoFingido(app);
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toBeVisible();
    await entradaDeArchivo(app).setInputFiles(csv("c,d\n3,4\n", "otro.csv"));
    await app.waitForTimeout(400);
    expect(pedido.lecturas).toBe(1);
    await expect(regionArchivo(app)).toContainText("clientes.csv");
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(app.getByTestId("aceptados")).toBeVisible();
    await entradaDeArchivo(app).setInputFiles(csv("c,d\n3,4\n", "otro.csv"));
    await app.waitForTimeout(400);
    expect(pedido.lecturas).toBe(1);
    expect(pedido.descartes).toEqual([]);
  });

  test("tras un error que descarta la carga, el foco va a «Elegir archivo»", async ({ app }) => {
    await archivoFingido(app, { confirmacion: { status: 422, json: { code: "IMPORT_EXPIRED", message: "x" } } });
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(regionArchivo(app).getByRole("alert")).toContainText("Esta carga venció");
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeFocused();
  });

  test("quitar el archivo y subir otro con una columna del MISMO título: el hueco se pide de nuevo", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    let n = 0;
    const otro: Lectura = { ...LECTURA, importId: "imp-2", fileName: "otro.csv" };
    await archivoFingido(app, { lectura: () => (++n === 1 ? LECTURA : otro) });
    await hastaAudienciaConHueco(app);
    await subirYConfirmar(app);
    await datoDesdeColumna(app, "Ciudad");
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    await entradaDeArchivo(app).setInputFiles(csv("Nombre,Celular,Ciudad\nAna,3001112233,Cali\n", "otro.csv"));
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(app.getByTestId("aceptados")).toBeVisible();
    // Las columnas se llaman igual, pero el hueco no se queda con la elección del archivo anterior.
    await expect(siguiente(app)).toBeDisabled();
    await expect(app.getByText(/Falta:.*Dato 1/)).toBeVisible();
    await atras(app).click();
    await expect(app.getByLabel("Dato 1: de dónde sale")).toHaveValue("");
  });

  test("los nombres de archivo y de columnas van aislados para que un nombre raro no desordene el texto", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app, { lectura: { ...LECTURA, fileName: "مرحبا-clientes.csv" } });
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await expect(regionArchivo(app).locator("bdi", { hasText: "مرحبا-clientes.csv" })).toHaveCount(1);
    await expect(app.getByRole("table", { name: "Muestra del archivo" }).locator("th bdi")).toHaveText(["Nombre", "Celular", "Ciudad"]);
  });
});

test.describe("Carga vencida detectada al contar o al enviar", () => {
  test("al contar: lo dice y ofrece «Quitar archivo» en lugar de un «Reintentar» inútil", async ({ app }) => {
    let vencida = false;
    await app.route(/\/api\/broadcasts\/preview$/, (route) => {
      if (vencida) return route.fulfill({ status: 404, json: { statusCode: 404, message: "Carga no encontrada" } });
      return route.fulfill({ json: { missing: [], recipients: 3, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 }, cap: 5000, over: 0 } });
    });
    await archivoFingido(app);
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("conteo")).toContainText("3 contactos");
    vencida = true;
    // Un filtro nuevo obliga a contar otra vez.
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    const aviso = app.getByRole("alert").filter({ hasText: "Esta carga venció o ya no existe. Quita el archivo y súbelo otra vez." });
    await expect(aviso).toBeVisible();
    await expect(app.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
    await foto(app, "12-carga-vencida-al-contar");
    await aviso.getByRole("button", { name: "Quitar archivo" }).click();
    await expect(aviso).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeVisible();
  });

  test("en el último paso: igual (también con IMPORT_EXPIRED), y «Quitar archivo» lleva de vuelta a la audiencia", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await crearFingido(app, () => ({ status: 422, json: { code: "IMPORT_EXPIRED", message: "x" } }));
    await archivoFingido(app);
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("conteo")).toContainText("3 contactos");
    await siguiente(app).click();
    await expect(app.getByRole("heading", { name: "Revisar y enviar", level: 2 })).toBeVisible();
    await casilla(app).check();
    await app.getByLabel("Fecha").fill(enDias(30));
    await app.getByLabel("Hora (hora de Colombia)").fill("10:00");
    await programar(app).click();
    const aviso = app.getByRole("alert").filter({ hasText: "Esta carga venció o ya no existe" });
    await expect(aviso).toBeVisible();
    await expect(app.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
    await aviso.getByRole("button", { name: "Quitar archivo" }).click();
    await expect(app.getByRole("heading", { name: "Audiencia", level: 2 })).toBeVisible();
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeVisible();
  });
});

// ───────────── Los errores generales de la subida ─────────────

test.describe("Errores generales de la subida", () => {
  const CASOS: { nombre: string; status: number; json: unknown; texto: RegExp }[] = [
    { nombre: "401", status: 401, json: { message: "Unauthorized" }, texto: /Tu sesión se cerró/ },
    { nombre: "403", status: 403, json: { message: "Forbidden resource" }, texto: /Ya no tienes permiso para usar difusiones/ },
    { nombre: "413 sin código", status: 413, json: { message: "Payload too large" }, texto: /pesa más de 5 MB/ },
    { nombre: "500", status: 500, json: { message: "Internal server error" }, texto: /problema nuestro/ },
  ];
  for (const c of CASOS) {
    test(`al leer, un ${c.nombre} da un mensaje propio, sin texto del servidor`, async ({ app }) => {
      await archivoFingido(app, { lectura: { status: c.status, json: c.json } });
      await hastaAudiencia(app);
      await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
      const alerta = regionArchivo(app).getByRole("alert");
      await expect(alerta).toContainText(c.texto);
      await expect(alerta).not.toContainText(/Unauthorized|Forbidden resource|Payload too large|Internal server error/);
    });
  }

  test("al confirmar, un 404 sin mensaje claro descarta la carga y un 403 y un 401 se explican sin descartarla", async ({ app }) => {
    let respuesta: { status: number; json: unknown } = { status: 404, json: { statusCode: 404, message: "Not Found" } };
    await archivoFingido(app);
    await app.route(/\/api\/broadcasts\/imports\/[^/]+\/confirm$/, (route) => route.fulfill(respuesta));
    await hastaAudiencia(app);
    await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
    await app.getByRole("button", { name: "Confirmar columnas" }).click();
    await expect(regionArchivo(app).getByRole("alert")).toContainText("Carga no encontrada: sube el archivo otra vez");
    await expect(app.getByRole("button", { name: "Elegir archivo", exact: true })).toBeVisible();
    for (const [status, texto] of [[403, /Ya no tienes permiso/], [401, /Tu sesión se cerró/]] as const) {
      respuesta = { status, json: { message: "x" } };
      await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
      await app.getByRole("button", { name: "Confirmar columnas" }).click();
      await expect(regionArchivo(app).getByRole("alert")).toContainText(texto);
      // La carga no se descarta: se puede volver a intentar.
      await expect(app.getByRole("button", { name: "Confirmar columnas" })).toBeEnabled();
      await app.getByRole("button", { name: "Quitar archivo" }).click();
    }
  });

  test("IMPORT_BUSY, IMPORT_ALREADY_CONFIRMED y el tope de cargas pendientes tienen su mensaje", async ({ app }) => {
    const respuestas: [number, Record<string, unknown>, RegExp][] = [
      [503, { code: "IMPORT_BUSY", message: "x" }, /Hay muchas cargas confirmándose\. Inténtalo en un momento\./],
      [409, { code: "IMPORT_ALREADY_CONFIRMED", message: "x" }, /ya se confirmó y no se puede descartar/],
      [429, { code: "IMPORT_TOO_MANY_PENDING", message: "x" }, /Tienes muchos archivos subidos sin terminar\. Se liberan solos en un día; si necesitas subir ya, avisa a soporte\./],
    ];
    let i = 0;
    await app.route(/\/api\/broadcasts\/imports\/read$/, (route) => route.fulfill({ status: respuestas[i][0], json: respuestas[i][1] }));
    await hastaAudiencia(app);
    for (; i < respuestas.length; i++) {
      await entradaDeArchivo(app).setInputFiles(csv("a,b\n1,2\n"));
      await expect(regionArchivo(app).getByRole("alert")).toContainText(respuestas[i][2]);
      await expect(regionArchivo(app).getByRole("alert")).not.toContainText(/IMPORT_/);
    }
  });
});

// ───────────── Recortes, tope del hueco de cabecera y cuerpo exacto ─────────────

test.describe("Detalles que se vigilan", () => {
  test("si la lista de rechazadas trae menos que el total aunque el servidor no diga «truncada», igual se avisa del recorte", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app, { confirmacion: { accepted: 3, rejectedCount: 5, rejected: [{ row: 1, reason: "NO_PHONE" }, { row: 2, reason: "NO_PHONE" }, { row: 3, reason: "DUPLICATE" }], truncated: false } });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(regionArchivo(app)).toContainText("Solo se muestran las primeras 3 de 5 filas rechazadas");
  });

  test("y si la lista está completa, no se avisa de ningún recorte", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app, { confirmacion: { accepted: 3, rejectedCount: 1, rejected: [{ row: 1, reason: "NO_PHONE" }], truncated: false } });
    await hastaAudiencia(app);
    await subirYConfirmar(app);
    await expect(app.getByTestId("rechazados")).toHaveText("1 fila rechazada");
    await expect(regionArchivo(app)).not.toContainText("Solo se muestran");
  });

  test("el respaldo de un hueco de la CABECERA que sale de una columna admite 60 caracteres y no 61", async ({ app }) => {
    await vistaPreviaFingida(app, { recipients: 3 });
    await archivoFingido(app);
    await conPlantillas(app, [plantillaCon("x-cab-col", "con_cabecera_variable", { headerSlot: true })]);
    await irANueva(app);
    await paso1(app, "con_cabecera_variable");
    const origen = app.getByLabel("Encabezado · dato 1: de dónde sale");
    await origen.selectOption({ label: "Texto fijo" });
    await app.getByLabel("Encabezado · dato 1: texto fijo").fill("hola");
    await siguiente(app).click();
    await subirYConfirmar(app);
    await atras(app).click();
    await origen.selectOption({ label: "Columna del archivo" });
    await app.getByLabel("Encabezado · dato 1: columna del archivo").selectOption({ label: "Nombre" });
    const respaldo = app.getByLabel("Encabezado · dato 1: texto de respaldo");
    await respaldo.fill("r".repeat(60));
    await expect(siguiente(app)).toBeEnabled();
    await respaldo.evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, "r".repeat(61));
    await expect(siguiente(app)).toBeDisabled();
    await respaldo.fill("r".repeat(60));
    await expect(siguiente(app)).toBeEnabled();
  });

  test("un envío con filtros y archivo manda exactamente: filtros, importId, variables, consent, requestKey y hora", async ({ app, request }) => {
    const canal = await canalVentas(request);
    const tag = await etiqueta(request, "Interesado");
    await vistaPreviaFingida(app, { recipients: 5 });
    await archivoFingido(app);
    await crearFingido(app, (cuerpo) => ({ status: 201, json: { id: "nuevo", name: cuerpo.name, status: "SCHEDULED", cancelReason: null, scheduledAt: cuerpo.at, startedAt: null, finishedAt: null, createdAt: "2026-12-05T15:00:00.000Z", counters: { recipients: 5, sent: 0, delivered: 0, read: 0, failed: 0, replied: 0, pending: 5 }, percentages: { sent: 0, delivered: 0, read: 0, failed: 0, replied: 0 } } }));
    await hastaAudienciaConHueco(app);
    await app.getByRole("group", { name: "Etiquetas" }).getByRole("button", { name: "Interesado" }).click();
    await subirYConfirmar(app);
    await datoDesdeColumna(app, "Nombre");
    await siguiente(app).click();
    await expect(app.getByRole("heading", { name: "Revisar y enviar", level: 2 })).toBeVisible();
    await casilla(app).check();
    const fecha = enDias(30);
    await app.getByLabel("Fecha").fill(fecha);
    await app.getByLabel("Hora (hora de Colombia)").fill("10:00");
    await programar(app).click();
    await expect(app).toHaveURL(/\/difusiones$/);
    expect(salida.envios.length).toBe(1);
    expect(salida.envios[0].cuerpo).toEqual({
      name: "Difusión con archivo",
      channelId: canal.id,
      template: { name: "reactivacion", language: "es" },
      variables: { "body.1": { kind: "COLUMN", column: "Nombre", fallback: "cliente" } },
      audience: { filters: { tagIds: [tag.id] }, importId: "imp-1" },
      consent: true,
      requestKey: expect.any(String),
      at: `${fecha}T10:00:00-05:00`,
    });
  });

  // ───────────── La red de seguridad contra envíos reales: una prueba por condición ─────────────

  /** POST a `/api/broadcasts` desde el navegador; devuelve el estado y cuántos llegaron a un «servidor» que es un doble de la prueba. */
  async function enviarDesdeElNavegador(app: Page, cuerpo: Record<string, unknown>, ruta = "/api/broadcasts") {
    let llegaron = 0;
    // Un doble en el CONTEXTO hace de servidor: la red de seguridad (en la página) solo lo alcanza si deja pasar la petición.
    await app.context().route(URL_CREAR, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      llegaron++;
      return route.fulfill({ status: 201, json: { id: "doble" } });
    });
    await abrir(app, "/inicio");
    const estado = await app.evaluate(async ([url, body]) => (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body })).status, [ruta, JSON.stringify(cuerpo)] as const);
    return { estado, llegaron };
  }
  const lejana = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();

  test("red de seguridad: sin `at` (enviar ahora) se bloquea aunque el nombre tenga el prefijo «E2E real »", async ({ app }) => {
    const { estado, llegaron } = await enviarDesdeElNavegador(app, { name: `${PREFIJO_REAL}sin fecha` });
    expect([estado, llegaron]).toEqual([500, 0]);
    expect(salida.peligrosos).toHaveLength(1);
    salida.peligrosos.length = 0; // lo esperado: la red de seguridad lo cortó
  });

  test("red de seguridad: con `at` lejana pero SIN el prefijo se bloquea", async ({ app }) => {
    const { estado, llegaron } = await enviarDesdeElNavegador(app, { name: "Difusión cualquiera", at: lejana(400) });
    expect([estado, llegaron]).toEqual([500, 0]);
    expect(salida.peligrosos).toHaveLength(1);
    salida.peligrosos.length = 0;
  });

  test("red de seguridad: prefijo y `at` a 149 días se bloquea (el borde son 150)", async ({ app }) => {
    expect(DIAS_LEJOS).toBe(150);
    const { estado, llegaron } = await enviarDesdeElNavegador(app, { name: `${PREFIJO_REAL}149`, at: lejana(149) });
    expect([estado, llegaron]).toEqual([500, 0]);
    expect(salida.peligrosos).toHaveLength(1);
    salida.peligrosos.length = 0;
  });

  test("red de seguridad: prefijo y `at` a 151 días pasa, y llega a un doble de la prueba, nunca al servidor", async ({ app }) => {
    const { estado, llegaron } = await enviarDesdeElNavegador(app, { name: `${PREFIJO_REAL}151`, at: lejana(151) });
    expect([estado, llegaron]).toEqual([201, 1]);
    expect(salida.peligrosos).toEqual([]);
  });

  test("red de seguridad: la ruta con barra final y con consulta se corta igual", async ({ app }) => {
    for (const ruta of ["/api/broadcasts/", "/api/broadcasts?x=1", "/api/broadcasts/?x=1"]) {
      const { estado, llegaron } = await enviarDesdeElNavegador(app, { name: "E2E sin prefijo", at: null }, ruta);
      expect([ruta, estado, llegaron]).toEqual([ruta, 500, 0]);
    }
    expect(salida.peligrosos).toHaveLength(3);
    salida.peligrosos.length = 0;
  });
});

// ───────────── Descartar de verdad, contra el servidor ─────────────

test.describe("Descartar contra el servidor real", () => {
  test("REAL: quitar una carga leída sin confirmar la borra de verdad (una segunda llamada da 404) y no deja contactos", async ({ app, request }) => {
    await hastaAudiencia(app);
    const respuesta = app.waitForResponse((r) => r.url().endsWith("/api/broadcasts/imports/read") && r.request().method() === "POST");
    await entradaDeArchivo(app).setInputFiles(csv(`Nombre,Celular\nSin Confirmar ${Date.now()},3000000000\n`, `e2e-descartar-${Date.now()}.csv`));
    const { importId } = (await (await respuesta).json()) as { importId: string };
    await expect(app.getByRole("heading", { name: "Elige las columnas" })).toBeVisible();
    const borrada = app.waitForResponse((r) => r.url().endsWith(`/api/broadcasts/imports/${importId}`) && r.request().method() === "DELETE");
    await app.getByRole("button", { name: "Quitar archivo" }).click();
    expect((await borrada).status()).toBe(204);
    const otra = await request.delete(`/api/broadcasts/imports/${importId}`, { headers: cabeceras("propietario") });
    expect(otra.status()).toBe(404);
  });
});
