import { mkdirSync } from "node:fs";
import type { APIRequestContext, Page, WebSocketRoute } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, USUARIOS, type Rol } from "./fixtures";

/**
 * Difusiones, pantallas (T13): el permiso en Equipo, la sección del menú y la lista con sus números.
 *
 * Qué va contra el servidor de verdad y qué va fingido:
 *  - REAL: quién ve la sección (permiso de la API), el interruptor de Equipo, programar y cancelar una difusión
 *    (siempre a más de 100 días y cancelada al terminar: NINGUNA prueba envía algo), y que un asesor ve solo las suyas.
 *  - FINGIDO en el navegador: los estados «Enviando» y «Terminada» y sus números (no se puede mandar nada de verdad
 *    en local), con la forma exacta de `GET /api/broadcasts`, y el aviso en vivo `broadcast.updated`, que se manda por
 *    un Socket.IO simulado con la forma exacta que emite el servidor.
 */

const CAPTURAS = "e2e/capturas/difusiones-lista";
mkdirSync(CAPTURAS, { recursive: true });

const ENLACE = 'aside a[href="/difusiones"]';

// ───────────── Ayudantes del servidor real ─────────────

function cabeceras(rol: Rol) {
  const sesion = JSON.parse(sesionDe(rol)) as { accessToken: string; user: { accounts: { id: string }[] } };
  return { authorization: `Bearer ${sesion.accessToken}`, "x-account-id": sesion.user.accounts[0].id, "content-type": "application/json" };
}

/** Da o quita el permiso de difusiones a una persona (lo mismo que el interruptor de Equipo, para dejar todo como estaba). */
async function fijarPermiso(request: APIRequestContext, correo: string, valor: boolean) {
  const h = cabeceras("propietario");
  const { members } = (await (await request.get("/api/members", { headers: h })).json()) as { members: { id: string; email: string; canSendBroadcasts: boolean }[] };
  const persona = members.find((m) => m.email === correo);
  if (!persona) throw new Error(`No hay un miembro ${correo}`);
  if (persona.canSendBroadcasts !== valor) {
    const res = await request.patch(`/api/members/${persona.id}`, { headers: h, data: { canSendBroadcasts: valor } });
    expect(res.ok()).toBe(true);
  }
}

/** Todo lo que programan estas pruebas contra el servidor real lleva uno de estos comienzos (los dos primeros son de pruebas viejas). */
const PREFIJOS_DE_PRUEBA = ["Prueba T14 ", "E2E ", "E2E real "];
const PREFIJO_REAL = "E2E real ";
let barrido = false;

/** Una vez por archivo: cancela lo programado que dejó una corrida anterior que se cortó antes de limpiar. */
async function barrerPruebas(request: APIRequestContext) {
  if (barrido) return;
  barrido = true;
  const res = await request.get("/api/broadcasts", { headers: cabeceras("propietario") });
  const { broadcasts } = (await res.json()) as { broadcasts: { id: string; name: string; status: string }[] };
  for (const b of broadcasts.filter((x) => x.status === "SCHEDULED" && PREFIJOS_DE_PRUEBA.some((p) => x.name.startsWith(p)))) {
    await request.post(`/api/broadcasts/${b.id}/cancel`, { headers: cabeceras("propietario") }).catch(() => undefined);
  }
}

/**
 * Programa una difusión DE VERDAD a más de 150 días: no sale nada hasta entonces y se cancela al terminar. Devuelve el id
 * en cuanto el servidor la crea, antes de comprobar nada, para que quien llama siempre pueda cancelarla en `finally`.
 */
async function programar(request: APIRequestContext, rol: Rol, nombre: string): Promise<string> {
  await barrerPruebas(request);
  if (!nombre.startsWith(PREFIJO_REAL)) throw new Error("Las difusiones reales de prueba llevan el nombre «E2E real …»");
  const h = cabeceras(rol);
  const canales = (await (await request.get("/api/channels", { headers: h })).json()) as { id: string; name: string }[];
  const canal = canales.find((c) => c.name === "WhatsApp Ventas");
  if (!canal) throw new Error("Falta el canal «WhatsApp Ventas» de la base de demostración");
  const at = new Date(Date.now() + 200 * 86_400_000).toISOString();
  const res = await request.post("/api/broadcasts", {
    headers: h,
    data: { name: nombre, channelId: canal.id, template: { name: "aviso_horario", language: "es" }, variables: {}, audience: { all: true }, consent: true, requestKey: `e2e-${nombre}-${Date.now()}`, at },
  });
  const creada = (await res.json().catch(() => ({}))) as { id?: string; status?: string };
  if (!creada.id) throw new Error(`El servidor no creó la difusión de prueba (HTTP ${res.status()})`);
  // Lo que se creó no es lo esperado: se cancela aquí mismo antes de avisar, para no dejar nada vivo.
  if (res.status() !== 201 || creada.status !== "SCHEDULED") {
    await cancelar(request, rol, creada.id);
    throw new Error(`La difusión de prueba salió con HTTP ${res.status()} y estado ${creada.status}`);
  }
  return creada.id;
}

async function cancelar(request: APIRequestContext, rol: Rol, id: string) {
  await request.post(`/api/broadcasts/${id}/cancel`, { headers: cabeceras(rol) }).catch(() => undefined);
}

/** Cambia a otra persona en la misma pestaña: al abrir, la web pide renovar la sesión y se le contesta con la de ese rol. */
async function entrarComo(page: Page, rol: Rol, ruta: string) {
  await page.unroute("**/api/auth/refresh");
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe(rol) }));
  await abrir(page, ruta);
}

// ───────────── Ayudantes de los datos fingidos ─────────────

type Estado = "SCHEDULED" | "SENDING" | "FINISHED" | "CANCELED";
interface Numeros {
  recipients: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  replied: number;
}

/** Igual que `percentOf` del servidor: un decimal, sin destinatarios 0. */
const porcentaje = (parte: number, total: number) => (total > 0 && parte > 0 ? Math.min(100, Math.round((parte / total) * 1000) / 10) : 0);

const resumen = (n: Numeros) => ({
  counters: { ...n, pending: Math.max(0, n.recipients - n.sent - n.failed) },
  percentages: { sent: porcentaje(n.sent, n.recipients), delivered: porcentaje(n.delivered, n.recipients), read: porcentaje(n.read, n.recipients), failed: porcentaje(n.failed, n.recipients), replied: porcentaje(n.replied, n.recipients) },
});

const SIN_NUMEROS: Numeros = { recipients: 0, sent: 0, delivered: 0, read: 0, failed: 0, replied: 0 };

/** Una fila de `GET /api/broadcasts` con la forma exacta que devuelve el servidor. */
const difusion = (id: string, name: string, status: Estado, over: Partial<{ cancelReason: string | null; scheduledAt: string | null; startedAt: string | null; finishedAt: string | null; numeros: Numeros }> = {}) => ({
  id,
  name,
  status,
  cancelReason: over.cancelReason ?? null,
  scheduledAt: over.scheduledAt ?? null,
  startedAt: over.startedAt ?? null,
  finishedAt: over.finishedAt ?? null,
  createdAt: "2026-12-01T15:00:00.000Z",
  excluded: { BLOCKED: 0, OPTED_OUT: 0, NO_IDENTIFIER: 0 },
  ...resumen(over.numeros ?? SIN_NUMEROS),
});

type Fila = ReturnType<typeof difusion>;

/** Responde la lista con estas filas y apunta cada cancelación que la pantalla mande. */
async function listaFingida(page: Page, filas: Fila[]) {
  const cancelaciones: string[] = [];
  await page.route("**/api/broadcasts", (route) => (route.request().method() === "GET" ? route.fulfill({ json: { broadcasts: filas } }) : route.fallback()));
  await page.route("**/api/broadcasts/*/cancel", (route) => {
    const id = /broadcasts\/([^/]+)\/cancel/.exec(route.request().url())![1];
    cancelaciones.push(id);
    const fila = filas.find((f) => f.id === id)!;
    return route.fulfill({ status: 201, json: { ...fila, status: "CANCELED", cancelReason: "MANUAL" } });
  });
  return cancelaciones;
}

const fila = (page: Page, nombre: string) => page.getByRole("listitem").filter({ hasText: nombre });
const dato = (f: ReturnType<typeof fila>, clave: string) => f.locator(`[data-stat="${clave}"]`);

// ───────────── Permiso y menú ─────────────

test.describe("Quién ve la sección Difusiones", () => {
  test.use({ rol: "observador" });

  test("M1: el observador no ve la sección y, por la dirección, no ve la lista ni la pide", async ({ app }) => {
    const peticiones: string[] = [];
    app.on("request", (r) => /\/api\/broadcasts(\?|$)/.test(r.url()) && peticiones.push(r.url()));
    await abrir(app, "/inicio");
    await expect(app.locator('aside a[href="/bandeja"]')).toHaveCount(1);
    await expect(app.locator(ENLACE)).toHaveCount(0);
    await abrir(app, "/difusiones");
    await expect(app.getByRole("heading", { name: "Difusiones" })).toBeVisible();
    await expect(app.getByText("No tienes permiso para usar difusiones")).toBeVisible();
    await expect(app.getByRole("link", { name: "Nueva difusión" })).toHaveCount(0);
    expect(peticiones).toEqual([]);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});

test.describe("Asesor sin permiso", () => {
  test.use({ rol: "asesor" });

  test("M1: sin permiso no aparece la sección y la dirección directa no muestra la lista", async ({ app, request }) => {
    await fijarPermiso(request, USUARIOS.asesor, false);
    const acceso = app.waitForResponse((r) => r.url().endsWith("/api/broadcasts/access"));
    await abrir(app, "/inicio");
    expect(await (await acceso).json()).toEqual({ canSend: false, canConfigure: false });
    await expect(app.locator('aside a[href="/bandeja"]')).toHaveCount(1);
    await expect(app.locator(ENLACE)).toHaveCount(0);

    const peticiones: string[] = [];
    app.on("request", (r) => /\/api\/broadcasts(\?|$)/.test(r.url()) && peticiones.push(r.url()));
    await abrir(app, "/difusiones");
    await expect(app.getByText("No tienes permiso para usar difusiones")).toBeVisible();
    await expect(app.getByRole("link", { name: "Nueva difusión" })).toHaveCount(0);
    expect(peticiones).toEqual([]);
    // El servidor también la rechaza: no depende de que la pantalla la esconda.
    expect((await request.get("/api/broadcasts", { headers: cabeceras("asesor") })).status()).toBe(403);
  });
});

test.describe("Permiso de difusiones en Equipo", () => {
  test.use({ rol: "propietario" });

  test("M2: el propietario activa el interruptor y la sección aparece para ese asesor; queda como estaba", async ({ app, request }) => {
    await fijarPermiso(request, USUARIOS.asesor, false);
    try {
      await abrir(app, "/ajustes");
      await app.getByRole("main").getByRole("button", { name: "Equipo", exact: true }).click();
      const persona = (correo: string) => app.getByRole("listitem").filter({ hasText: correo });
      const permiso = persona(USUARIOS.asesor).getByRole("switch", { name: "Puede enviar difusiones" });
      await expect(permiso).not.toBeChecked();
      // Propietario y observador no llevan el interruptor: uno siempre puede, el otro nunca.
      await expect(persona(USUARIOS.propietario).getByRole("switch", { name: "Puede enviar difusiones" })).toHaveCount(0);
      await expect(persona(USUARIOS.observador).getByRole("switch", { name: "Puede enviar difusiones" })).toHaveCount(0);
      await app.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-equipo-antes.png`, fullPage: true });

      await permiso.click();
      await expect(permiso).toBeChecked();
      await app.reload();
      await app.getByRole("main").getByRole("button", { name: "Equipo", exact: true }).click();
      await expect(permiso).toBeChecked();
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await app.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-equipo-con-permiso.png`, fullPage: true });

      // Ahora el asesor sí la ve y entra a la lista.
      await entrarComo(app, "asesor", "/inicio");
      await expect(app.locator(ENLACE)).toHaveCount(1);
      if ((app.viewportSize()?.width ?? 0) >= 768) await expect(app.locator(ENLACE)).toBeVisible();
      await abrir(app, "/difusiones");
      await expect(app.getByRole("heading", { name: "Difusiones" })).toBeVisible();
      await expect(app.getByText("No tienes permiso para usar difusiones")).toHaveCount(0);
      await expect(app.getByRole("link", { name: "Nueva difusión" })).toBeVisible();
    } finally {
      await fijarPermiso(request, USUARIOS.asesor, false);
    }
  });

  test("el propietario ve la sección siempre, sin interruptor propio", async ({ app }) => {
    await abrir(app, "/inicio");
    await expect(app.locator(ENLACE)).toHaveCount(1);
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Equipo", exact: true }).click();
    await expect(app.getByRole("listitem").filter({ hasText: USUARIOS.asesor }).getByRole("switch", { name: "Puede enviar difusiones" })).toHaveCount(1);
    await expect(app.getByRole("listitem").filter({ hasText: USUARIOS.propietario }).getByRole("switch", { name: "Puede enviar difusiones" })).toHaveCount(0);
  });
});

// ───────────── La lista (datos fingidos con la forma del servidor) ─────────────

test.describe("Lista de difusiones", () => {
  test.use({ rol: "propietario" });

  test("M34: una difusión a 10 muestra 10, 9, 8, 5, 2 y 3, cada uno con su porcentaje; de fallidos solo cantidad y porcentaje, sin enlace", async ({ app }) => {
    await listaFingida(app, [difusion("b1", "Promo de diciembre", "FINISHED", { startedAt: "2026-12-02T15:00:00.000Z", finishedAt: "2026-12-02T15:10:00.000Z", numeros: { recipients: 10, sent: 9, delivered: 8, read: 5, failed: 2, replied: 3 } })]);
    await abrir(app, "/difusiones");
    const f = fila(app, "Promo de diciembre");
    await expect(f).toBeVisible();
    await expect(dato(f, "recipients")).toContainText("Destinatarios");
    await expect(dato(f, "recipients")).toContainText("10");
    await expect(dato(f, "sent")).toContainText(/Enviados[\s\S]*9[\s\S]*90 %/);
    await expect(dato(f, "delivered")).toContainText(/Entregados[\s\S]*8[\s\S]*80 %/);
    await expect(dato(f, "read")).toContainText(/Vistos[\s\S]*5[\s\S]*50 %/);
    await expect(dato(f, "failed")).toContainText(/Fallidos[\s\S]*2[\s\S]*20 %/);
    await expect(dato(f, "replied")).toContainText(/Respondieron[\s\S]*3[\s\S]*30 %/);
    // M35: de los fallidos, cantidad y porcentaje; no hay a dónde ir a ver motivos ni personas.
    await expect(dato(f, "failed").getByRole("link")).toHaveCount(0);
    await expect(dato(f, "failed").getByRole("button")).toHaveCount(0);
    await expect(f.getByRole("link")).toHaveCount(0);
    await expect(f.getByRole("button", { name: /Cancelar/ })).toHaveCount(0);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("los cuatro estados, con la fecha en hora de Colombia y el motivo de la cancelación; sin desplazamiento horizontal", async ({ app }) => {
    await listaFingida(app, [
      difusion("p1", "Programada para agosto", "SCHEDULED", { scheduledAt: "2027-08-15T20:30:00.000Z" }),
      difusion("e1", "Saliendo ahora mismo con un nombre bastante largo para probar cómo se parte en el celular sin romper la fila", "SENDING", { startedAt: "2026-12-05T14:00:00.000Z", numeros: { recipients: 5000, sent: 1234, delivered: 1000, read: 400, failed: 21, replied: 30 } }),
      difusion("t1", "Ya terminada", "FINISHED", { finishedAt: "2026-12-02T15:10:00.000Z", numeros: { recipients: 10, sent: 10, delivered: 10, read: 9, failed: 0, replied: 1 } }),
      difusion("c1", "Cancelada a mano", "CANCELED", { cancelReason: "MANUAL" }),
      difusion("c2", "Cancelada por plantilla", "CANCELED", { cancelReason: "TEMPLATE" }),
      difusion("c3", "Cancelada por canal", "CANCELED", { cancelReason: "CHANNEL" }),
      difusion("c4", "Cancelada por permiso", "CANCELED", { cancelReason: "PERMISSION" }),
      difusion("c5", "Cancelada sin motivo visible", "CANCELED", { cancelReason: null }),
    ]);
    await abrir(app, "/difusiones");

    const programada = fila(app, "Programada para agosto");
    await expect(programada).toContainText("Programada");
    await expect(programada).toContainText(/15 de agosto de 2027/);
    await expect(programada).toContainText(/3:30\s*p\.\s*m\./); // 20:30 UTC = 3:30 p. m. en Colombia
    await expect(programada).toContainText("hora de Colombia");
    await expect(programada.getByRole("button", { name: /Cancelar/ })).toBeVisible();
    // Aún no hay destinatarios contados: no se muestran seis ceros que confundan.
    await expect(dato(programada, "sent")).toHaveCount(0);

    const enviando = fila(app, "Saliendo ahora mismo");
    await expect(enviando).toContainText("Enviando");
    await expect(dato(enviando, "recipients")).toContainText("5.000");
    await expect(dato(enviando, "sent")).toContainText(/1\.234[\s\S]*24,7 %/);
    await expect(enviando.getByRole("button", { name: /Cancelar/ })).toBeVisible();

    const terminada = fila(app, "Ya terminada");
    await expect(terminada).toContainText("Terminada");
    await expect(terminada.getByRole("button", { name: /Cancelar/ })).toHaveCount(0);

    await expect(fila(app, "Cancelada a mano")).toContainText(/Cancelada[\s\S]*Se canceló a mano/);
    await expect(fila(app, "Cancelada por plantilla")).toContainText(/Cancelada[\s\S]*plantilla/);
    await expect(fila(app, "Cancelada por canal")).toContainText(/Cancelada[\s\S]*canal/);
    await expect(fila(app, "Cancelada por permiso")).toContainText(/Cancelada[\s\S]*permiso/);
    const sinMotivo = fila(app, "Cancelada sin motivo visible");
    await expect(sinMotivo).toContainText("Cancelada");
    await expect(sinMotivo.getByTestId("motivo")).toHaveCount(0);
    for (const nombre of ["Cancelada a mano", "Cancelada sin motivo visible"]) await expect(fila(app, nombre).getByRole("button", { name: /Cancelar/ })).toHaveCount(0);

    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-lista.png`, fullPage: true });
  });

  test("sin difusiones: estado vacío con el botón para crear la primera", async ({ app }) => {
    await listaFingida(app, []);
    await abrir(app, "/difusiones");
    await expect(app.getByText("Aún no hay difusiones")).toBeVisible();
    await expect(app.getByRole("link", { name: /Nueva difusión/ }).first()).toHaveAttribute("href", "/difusiones/nueva");
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-vacia.png`, fullPage: true });
  });

  test("«Nueva difusión» lleva al asistente de /difusiones/nueva", async ({ app }) => {
    await listaFingida(app, []);
    await abrir(app, "/difusiones");
    await app.getByRole("link", { name: /Nueva difusión/ }).first().click();
    await expect(app).toHaveURL(/\/difusiones\/nueva$/);
    await expect(app.getByRole("heading", { name: "Nueva difusión" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Plantilla", level: 2 })).toBeVisible();
    await expect(app.getByLabel("Nombre de la difusión")).toBeVisible();
  });

  test("Cancelar pide confirmación; «No» no manda nada y «Sí» cancela la que se eligió", async ({ app }) => {
    const cancelaciones = await listaFingida(app, [difusion("p1", "Programada para agosto", "SCHEDULED", { scheduledAt: "2027-08-15T20:30:00.000Z" }), difusion("e1", "Saliendo ahora", "SENDING", { numeros: { recipients: 10, sent: 3, delivered: 2, read: 1, failed: 0, replied: 0 } })]);
    await abrir(app, "/difusiones");
    await fila(app, "Programada para agosto").getByRole("button", { name: /Cancelar/ }).click();
    const dialogo = app.getByRole("dialog");
    await expect(dialogo).toContainText("¿Cancelar esta difusión?");
    await expect(dialogo).toContainText("Programada para agosto");
    await dialogo.getByRole("button", { name: "No, dejarla" }).click();
    await expect(dialogo).toHaveCount(0);
    expect(cancelaciones).toEqual([]);

    await fila(app, "Saliendo ahora").getByRole("button", { name: /Cancelar/ }).click();
    await expect(app.getByRole("dialog")).toContainText("ya salieron no se pueden recoger");
    await app.getByRole("dialog").getByRole("button", { name: "Sí, cancelar" }).click();
    await expect(app.getByRole("dialog")).toHaveCount(0);
    expect(cancelaciones).toEqual(["e1"]);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("M36: la fila cambia sin recargar cuando llega el aviso en vivo (Socket.IO simulado con la forma del servidor)", async ({ app }) => {
    const filas = [difusion("e1", "Saliendo ahora", "SENDING", { numeros: { recipients: 10, sent: 3, delivered: 2, read: 1, failed: 0, replied: 0 } }), difusion("e2", "Otra en curso", "SENDING", { numeros: { recipients: 4, sent: 1, delivered: 0, read: 0, failed: 0, replied: 0 } })];
    await listaFingida(app, filas);
    const socket = await socketSimulado(app);
    await abrir(app, "/difusiones");
    await expect(dato(fila(app, "Saliendo ahora"), "sent")).toContainText(/3[\s\S]*30 %/);
    await socket.conectado;

    let navegaciones = 0;
    app.on("framenavigated", () => navegaciones++);
    // Lo que emite `BroadcastCountersService.emit`: id, estado, contadores y porcentajes (sin nombre ni fechas).
    socket.avisar({ id: "e1", status: "SENDING", ...resumen({ recipients: 10, sent: 9, delivered: 8, read: 5, failed: 2, replied: 3 }) });
    const f = fila(app, "Saliendo ahora");
    await expect(dato(f, "sent")).toContainText(/9[\s\S]*90 %/);
    await expect(dato(f, "delivered")).toContainText(/8[\s\S]*80 %/);
    await expect(dato(f, "read")).toContainText(/5[\s\S]*50 %/);
    await expect(dato(f, "failed")).toContainText(/2[\s\S]*20 %/);
    await expect(dato(f, "replied")).toContainText(/3[\s\S]*30 %/);
    // La otra fila no se toca, y el nombre y los datos que el aviso no trae se conservan.
    await expect(dato(fila(app, "Otra en curso"), "sent")).toContainText(/1[\s\S]*25 %/);
    await expect(f).toContainText("Enviando");
    expect(navegaciones).toBe(0);
    // Al terminar el envío, el aviso cambia el estado a «Terminada» y desaparece «Cancelar».
    // El servidor ya tiene el estado nuevo: la web, al cambiar de estado, vuelve a pedir la lista y la recibe así.
    const final = { recipients: 10, sent: 10, delivered: 9, read: 6, failed: 0, replied: 3 };
    filas[0] = difusion("e1", "Saliendo ahora", "FINISHED", { finishedAt: "2026-12-05T15:00:00.000Z", numeros: final });
    socket.avisar({ id: "e1", status: "FINISHED", ...resumen(final) });
    await expect(f).toContainText("Terminada");
    await expect(f.getByRole("button", { name: /Cancelar/ })).toHaveCount(0);
    expect(navegaciones).toBe(0);
  });
});

/**
 * Socket.IO simulado: contesta el saludo del servidor (Engine.IO v4 / Socket.IO v5) y deja mandar a la página
 * eventos con el formato real de un paquete EVENT (`42["evento",datos]`). Así se prueba lo que la web hace con el
 * aviso sin depender de que el servidor tenga un envío en curso.
 */
async function socketSimulado(page: Page) {
  let ws: WebSocketRoute | null = null;
  let listo!: () => void;
  const conectado = new Promise<void>((resolve) => (listo = resolve));
  const saludos = { n: 0 };
  await page.routeWebSocket(/socket\.io/, (ruta) => {
    ws = ruta;
    ruta.send(JSON.stringify({ sid: "sim", upgrades: [], pingInterval: 300_000, pingTimeout: 300_000, maxPayload: 1_000_000 }).replace(/^/, "0"));
    ruta.onMessage((m) => {
      if (typeof m === "string" && m.startsWith("40")) {
        ruta.send('40{"sid":"sim-socket"}');
        saludos.n++;
        listo();
      }
      if (m === "2") ruta.send("3");
    });
  });
  return {
    conectado,
    saludos,
    avisar: (datos: unknown) => ws!.send(`42${JSON.stringify(["broadcast.updated", datos])}`),
    /** El servidor cierra la conexión: la web debe reconectarse sola. */
    cortar: () => ws!.close(),
  };
}

/**
 * Lleva el Socket.IO de la web al servidor de verdad. En esta máquina la web (3100) apunta por omisión al socket del
 * puerto 4000, que es de otra sesión; con `E2E_API_URL=http://localhost:4100` se redirige al servidor de este árbol. Sin esa variable la
 * prueba que lo usa se salta (no se puede saber a qué servidor hablar).
 */
const API_REAL = process.env.E2E_API_URL;
async function socketReal(page: Page) {
  const estado = { abiertos: 0, conectados: 0 };
  await page.routeWebSocket(/\/socket\.io\//, (ruta) => {
    const destino = new URL(ruta.url());
    const api = new URL(API_REAL!);
    destino.protocol = api.protocol === "https:" ? "wss:" : "ws:";
    destino.host = api.host;
    const real = new WebSocket(destino.toString());
    const pendientes: string[] = [];
    real.onopen = () => {
      estado.abiertos++;
      pendientes.splice(0).forEach((m) => real.send(m));
    };
    real.onmessage = (e) => {
      // «40{...}»: el servidor aceptó la conexión de Socket.IO; desde aquí los avisos le llegan a esta pestaña.
      if (typeof e.data === "string" && e.data.startsWith("40")) estado.conectados++;
      ruta.send(String(e.data));
    };
    real.onclose = () => void ruta.close().catch(() => undefined);
    ruta.onMessage((m) => (real.readyState === WebSocket.OPEN ? real.send(String(m)) : pendientes.push(String(m))));
    ruta.onClose(() => real.close());
  });
  return estado;
}

// ───────────── Con el servidor de verdad ─────────────

test.describe("Difusiones reales (programadas a futuro lejano, canceladas al terminar)", () => {
  test.use({ rol: "propietario" });

  test("una programada real aparece con su fecha, y Cancelar la cancela en el servidor", async ({ app, request }) => {
    const nombre = `${PREFIJO_REAL}programada ${Date.now()}`;
    const id = await programar(request, "propietario", nombre);
    try {
      await abrir(app, "/difusiones");
      const f = fila(app, nombre);
      await expect(f).toContainText("Programada");
      await expect(f).toContainText("hora de Colombia");
      await f.getByRole("button", { name: /Cancelar/ }).click();
      await app.getByRole("dialog").getByRole("button", { name: "Sí, cancelar" }).click();
      await expect(f).toContainText(/Cancelada[\s\S]*Se canceló a mano/);
      await expect(f.getByRole("button", { name: /Cancelar/ })).toHaveCount(0);
      const guardada = (await (await request.get(`/api/broadcasts/${id}`, { headers: cabeceras("propietario") })).json()) as { status: string; cancelReason: string };
      expect(guardada).toMatchObject({ status: "CANCELED", cancelReason: "MANUAL" });
    } finally {
      await cancelar(request, "propietario", id);
    }
  });

  test("M36 con el servidor real: si la cancelan desde otro lado, la fila cambia sin recargar", async ({ app, request }) => {
    test.skip(!API_REAL, "Hace falta E2E_API_URL (la dirección de la API de este árbol) para llevar el socket al servidor real");
    const socket = await socketReal(app);
    const nombre = `${PREFIJO_REAL}en vivo ${Date.now()}`;
    const id = await programar(request, "propietario", nombre);
    try {
      await abrir(app, "/difusiones");
      const f = fila(app, nombre);
      await expect(f).toContainText("Programada");
      // Espera a que la web esté de verdad conectada por Socket.IO (el servidor ya aceptó la conexión) y a que termine de
      // pedir la lista que pide al conectarse: así la fila cambia por el aviso en vivo y no por ese repaso.
      await expect.poll(() => socket.conectados, { timeout: 10_000 }).toBeGreaterThan(0);
      await app.waitForLoadState("networkidle");
      let navegaciones = 0;
      app.on("framenavigated", () => navegaciones++);
      await cancelar(request, "propietario", id);
      await expect(f).toContainText(/Cancelada[\s\S]*Se canceló a mano/, { timeout: 10_000 });
      expect(navegaciones).toBe(0);
    } finally {
      await cancelar(request, "propietario", id);
    }
  });

  test("R1: un asesor con permiso ve solo las suyas; el propietario ve todas", async ({ app, request }) => {
    await fijarPermiso(request, USUARIOS.asesor, true);
    const sufijo = Date.now();
    const deAsesor = `${PREFIJO_REAL}del asesor ${sufijo}`;
    const deDueno = `${PREFIJO_REAL}del propietario ${sufijo}`;
    const ids: { rol: Rol; id: string }[] = [];
    try {
      ids.push({ rol: "asesor", id: await programar(request, "asesor", deAsesor) });
      ids.push({ rol: "propietario", id: await programar(request, "propietario", deDueno) });

      await entrarComo(app, "asesor", "/difusiones");
      await expect(fila(app, deAsesor)).toBeVisible();
      await expect(fila(app, deDueno)).toHaveCount(0);

      await entrarComo(app, "propietario", "/difusiones");
      await expect(fila(app, deAsesor)).toBeVisible();
      await expect(fila(app, deDueno)).toBeVisible();
    } finally {
      for (const d of ids) await cancelar(request, d.rol, d.id);
      await fijarPermiso(request, USUARIOS.asesor, false);
    }
  });
});

// ───────────── Arreglos de la revisión de la T13 ─────────────

/** Una lista que se puede retener: mientras `retener` esté activo, cada GET queda esperando hasta que se libere. */
async function listaRetenible(page: Page, filas: () => Fila[]) {
  const estado = { gets: 0, retener: false, retenidas: [] as (() => Promise<void>)[] };
  await page.route("**/api/broadcasts", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    estado.gets++;
    if (!estado.retener) return route.fulfill({ json: { broadcasts: filas() } });
    // Se contesta con lo que había al hacer la petición (una respuesta vieja), cuando alguien la libere.
    const viejas = structuredClone(filas());
    estado.retenidas.push(() => route.fulfill({ json: { broadcasts: viejas } }));
  });
  return estado;
}

test.describe("Lista: arreglos de la revisión", () => {
  test.use({ rol: "propietario" });

  test("una cancelada que nunca llegó a enviar dice «No llegó a enviarse.» y no muestra seis ceros; una que sí envió conserva sus números", async ({ app }) => {
    await listaFingida(app, [
      difusion("c1", "Cancelada antes de salir", "CANCELED", { cancelReason: "MANUAL" }),
      difusion("c2", "Cancelada a medias", "CANCELED", { cancelReason: "MANUAL", numeros: { recipients: 10, sent: 4, delivered: 3, read: 1, failed: 0, replied: 0 } }),
    ]);
    await abrir(app, "/difusiones");
    const nunca = fila(app, "Cancelada antes de salir");
    await expect(nunca).toContainText("No llegó a enviarse.");
    await expect(nunca.locator("[data-stat]")).toHaveCount(0);
    const amedias = fila(app, "Cancelada a medias");
    await expect(amedias).not.toContainText("No llegó a enviarse.");
    await expect(dato(amedias, "sent")).toContainText(/4[\s\S]*40 %/);
  });

  test("el motivo «a mano» no dice quién la canceló: un propietario ve las de otros", async ({ app }) => {
    await listaFingida(app, [difusion("c1", "Cancelada por alguien", "CANCELED", { cancelReason: "MANUAL" })]);
    await abrir(app, "/difusiones");
    await expect(fila(app, "Cancelada por alguien").getByTestId("motivo")).toHaveText("Se canceló a mano");
    await expect(app.getByText("La cancelaste")).toHaveCount(0);
  });

  test("un estado desconocido o DRAFT del servidor no pinta una insignia vacía: DRAFT no se muestra y el desconocido tiene etiqueta", async ({ app }) => {
    await listaFingida(app, [difusion("d1", "Un borrador viejo", "DRAFT" as never), difusion("x1", "Con estado raro", "PAUSED" as never), difusion("ok", "Normal", "FINISHED")]);
    await abrir(app, "/difusiones");
    await expect(fila(app, "Normal")).toBeVisible();
    await expect(fila(app, "Un borrador viejo")).toHaveCount(0);
    const rara = fila(app, "Con estado raro");
    await expect(rara).toContainText("Estado desconocido");
    await expect(rara.getByRole("button", { name: /Cancelar/ })).toHaveCount(0);
  });

  test("el diálogo de cancelar lee la fila viva: si pasa de programada a enviando mientras está abierto, el texto cambia", async ({ app }) => {
    let filas = [difusion("p1", "Cambia de estado", "SCHEDULED", { scheduledAt: "2027-08-15T20:30:00.000Z" })];
    await app.route("**/api/broadcasts", (route) => (route.request().method() === "GET" ? route.fulfill({ json: { broadcasts: filas } }) : route.fallback()));
    const socket = await socketSimulado(app);
    await abrir(app, "/difusiones");
    await socket.conectado;
    await fila(app, "Cambia de estado").getByRole("button", { name: /Cancelar/ }).click();
    const dialogo = app.getByRole("dialog");
    await expect(dialogo).toContainText("No se envía ningún mensaje");
    const numeros = { recipients: 10, sent: 2, delivered: 1, read: 0, failed: 0, replied: 0 };
    filas = [difusion("p1", "Cambia de estado", "SENDING", { numeros })];
    socket.avisar({ id: "p1", status: "SENDING", ...resumen(numeros) });
    await expect(dialogo).toContainText("ya salieron no se pueden recoger");
    // Si termina mientras el diálogo está abierto, ya no hay nada que cancelar y se cierra.
    filas = [difusion("p1", "Cambia de estado", "FINISHED", { numeros: { ...numeros, sent: 10 } })];
    socket.avisar({ id: "p1", status: "FINISHED", ...resumen({ ...numeros, sent: 10 }) });
    await expect(dialogo).toHaveCount(0);
  });

  test("a) la fecha programada se ve en hora de Colombia aunque el navegador esté en otra zona", async ({ browser }) => {
    const contexto = await browser.newContext({ timezoneId: "Asia/Tokyo", locale: "es-CO" });
    const pagina = await contexto.newPage();
    try {
      await pagina.addInitScript(() => {
        window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
        window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
      });
      await pagina.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("propietario") }));
      // En Tokio (UTC+9) 20:30 UTC ya es el 16 de agosto, 5:30 a. m.: en Colombia sigue siendo el 15, 3:30 p. m.
      expect(await pagina.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("Asia/Tokyo");
      await listaFingida(pagina, [difusion("p1", "Programada para agosto", "SCHEDULED", { scheduledAt: "2027-08-15T20:30:00.000Z" })]);
      await abrir(pagina, "/difusiones");
      const f = fila(pagina, "Programada para agosto");
      await expect(f).toContainText(/15 de agosto de 2027/);
      await expect(f).toContainText(/3:30\s*p\.\s*m\./);
      await expect(f).not.toContainText(/16 de agosto/);
    } finally {
      await contexto.close();
    }
  });

  test("b) un aviso en vivo de una difusión que no está en la lista hace que se vuelva a pedir la lista", async ({ app }) => {
    let filas = [difusion("e1", "Ya estaba", "SENDING", { numeros: { recipients: 4, sent: 1, delivered: 0, read: 0, failed: 0, replied: 0 } })];
    const lista = await listaRetenible(app, () => filas);
    const socket = await socketSimulado(app);
    await abrir(app, "/difusiones");
    await socket.conectado;
    await app.waitForLoadState("networkidle");
    const antes = lista.gets;
    const nueva = { recipients: 3, sent: 0, delivered: 0, read: 0, failed: 0, replied: 0 };
    filas = [difusion("n1", "Recién creada por otra persona", "SENDING", { numeros: nueva }), ...filas];
    socket.avisar({ id: "n1", status: "SENDING", ...resumen(nueva) });
    await expect(fila(app, "Recién creada por otra persona")).toBeVisible();
    expect(lista.gets).toBeGreaterThan(antes);
  });

  test("c) al reconectarse el socket se vuelve a pedir la lista, por si se perdió un aviso", async ({ app }) => {
    const filas = [difusion("e1", "En curso", "SENDING", { numeros: { recipients: 4, sent: 1, delivered: 0, read: 0, failed: 0, replied: 0 } })];
    const lista = await listaRetenible(app, () => filas);
    const socket = await socketSimulado(app);
    await abrir(app, "/difusiones");
    await socket.conectado;
    await app.waitForLoadState("networkidle");
    const antes = lista.gets;
    const saludos = socket.saludos.n;
    socket.cortar();
    await expect.poll(() => socket.saludos.n, { timeout: 15_000 }).toBeGreaterThan(saludos);
    await expect.poll(() => lista.gets, { timeout: 8_000 }).toBeGreaterThan(antes);
  });

  test("una respuesta vieja de la lista que llega después de un aviso no hace retroceder los números", async ({ app }) => {
    const viejo = { recipients: 10, sent: 3, delivered: 2, read: 1, failed: 0, replied: 0 };
    const filas = [difusion("e1", "Saliendo ahora", "SENDING", { numeros: viejo })];
    const lista = await listaRetenible(app, () => filas);
    const socket = await socketSimulado(app);
    await abrir(app, "/difusiones");
    await socket.conectado;
    await app.waitForLoadState("networkidle");
    await expect(dato(fila(app, "Saliendo ahora"), "sent")).toContainText(/3[\s\S]*30 %/);

    // Una petición de la lista sale y queda esperando (con los números viejos)…
    lista.retener = true;
    socket.avisar({ id: "otra", status: "SENDING", ...resumen(SIN_NUMEROS) });
    await expect.poll(() => lista.retenidas.length).toBe(1);
    // …llega un aviso con números más nuevos…
    socket.avisar({ id: "e1", status: "SENDING", ...resumen({ recipients: 10, sent: 9, delivered: 8, read: 5, failed: 0, replied: 0 }) });
    await expect(dato(fila(app, "Saliendo ahora"), "sent")).toContainText(/9[\s\S]*90 %/);
    // …y recién entonces llega la respuesta vieja: no debe pisar lo nuevo.
    const llego = app.waitForResponse((r) => /\/api\/broadcasts$/.test(r.url()) && r.request().method() === "GET");
    await lista.retenidas[0]();
    await llego;
    // Un cuadro de pantalla después de la respuesta: lo que se iba a pintar con ella ya se pintó.
    await app.evaluate(() => new Promise<void>((listo) => requestAnimationFrame(() => setTimeout(listo, 0))));
    await expect(dato(fila(app, "Saliendo ahora"), "sent")).toContainText(/9[\s\S]*90 %/);
  });
});

test.describe("Permiso: fallas y permiso retirado", () => {
  test.use({ rol: "asesor" });

  test("si no se puede comprobar el permiso (500), no se muestra la lista ni «No tienes permiso»: dice que no se pudo comprobar y deja reintentar", async ({ app }) => {
    let falla = true;
    await app.route("**/api/broadcasts/access", (route) => (falla ? route.fulfill({ status: 500, json: { message: "Internal server error" } }) : route.fulfill({ json: { canSend: true, canConfigure: false } })));
    const peticiones: string[] = [];
    app.on("request", (r) => /\/api\/broadcasts(\?|$)/.test(r.url()) && peticiones.push(r.url()));
    await listaFingida(app, [difusion("b1", "Una de las mías", "FINISHED")]);
    await abrir(app, "/difusiones");
    await expect(app.getByText("No pudimos comprobar tu permiso")).toBeVisible();
    await expect(app.getByText("No tienes permiso para usar difusiones")).toHaveCount(0);
    await expect(app.getByRole("list", { name: "Difusiones" })).toHaveCount(0);
    expect(peticiones).toEqual([]);
    falla = false;
    await app.getByRole("button", { name: "Reintentar" }).click();
    await expect(app.getByText("Una de las mías")).toBeVisible();
    await expect(app.getByText("No pudimos comprobar tu permiso")).toHaveCount(0);
  });

  test("un canSend:false real sigue mostrando «No tienes permiso»", async ({ app }) => {
    await app.route("**/api/broadcasts/access", (route) => route.fulfill({ json: { canSend: false, canConfigure: false } }));
    await abrir(app, "/difusiones");
    await expect(app.getByText("No tienes permiso para usar difusiones")).toBeVisible();
    await expect(app.getByText("No pudimos comprobar tu permiso")).toHaveCount(0);
  });

  test("si le quitan el permiso con la sesión abierta, un 403 en la lista corrige el menú y la página, sin «No pudimos cargar»", async ({ app }) => {
    let permiso = true;
    // El estado del permiso solo cambia en el servidor: la web no lo vuelve a preguntar si nada se lo pide.
    await app.route("**/api/broadcasts/access", (route) => route.fulfill({ json: { canSend: permiso, canConfigure: false } }));
    await app.route("**/api/broadcasts", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (permiso) return route.fulfill({ json: { broadcasts: [] } });
      return route.fulfill({ status: 403, json: { message: "Forbidden resource", statusCode: 403 } });
    });
    const socket = await socketSimulado(app);
    await abrir(app, "/difusiones");
    await socket.conectado;
    await expect(app.getByText("Aún no hay difusiones")).toBeVisible();
    await expect(app.locator(ENLACE)).toHaveCount(1);
    // Le quitan el permiso; un aviso en vivo hace que la web vuelva a pedir la lista y el servidor la rechaza.
    permiso = false;
    socket.avisar({ id: "otra", status: "SENDING", ...resumen(SIN_NUMEROS) });
    await expect(app.getByText("No tienes permiso para usar difusiones")).toBeVisible();
    await expect(app.getByText(/No pudimos cargar|Forbidden|403/)).toHaveCount(0);
    await expect(app.locator(ENLACE)).toHaveCount(0);
  });
});
