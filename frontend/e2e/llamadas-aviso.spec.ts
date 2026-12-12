import type { APIRequestContext, Page } from "@playwright/test";
import { request } from "@playwright/test";
import { abrir, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * Llamadas de WhatsApp que entran, vistas desde la pantalla (plan llamadas-fase-1-entrantes, T022 a T028).
 * Contra la API real de pruebas: la llamada la simula el servidor (`/dev/simulate/call`) y el audio se negocia con otra pestaña
 * del mismo navegador que hace de «WhatsApp» (WebRTC de verdad, micrófono falso de Chromium).
 */
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["microphone"] });

const API = process.env.E2E_API_URL ?? "http://localhost:4100/api";

interface Sesion {
  accessToken: string;
  user: { id: string; accounts: { id: string }[] };
}
const sesion = (rol: Rol) => JSON.parse(sesionDe(rol)) as Sesion;

async function api(rol: Rol, cuentaPedida?: string): Promise<{ http: APIRequestContext; yo: Sesion; cuenta: string }> {
  const yo = sesion(rol);
  const cuenta = cuentaPedida ?? yo.user.accounts[0]!.id;
  const http = await request.newContext({ baseURL: API + "/", extraHTTPHeaders: { Authorization: `Bearer ${yo.accessToken}`, "X-Account-Id": cuenta } });
  return { http, yo, cuenta };
}

/** Una pestaña que hace de WhatsApp: arma la oferta de audio y, cuando llega la respuesta, la acepta. */
async function whatsapp(page: Page) {
  const otra = await page.context().newPage();
  await otra.goto(new URL(page.url()).origin + "/api/health");
  const oferta = await otra.evaluate(async () => {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    const pc = new RTCPeerConnection();
    mic.getTracks().forEach((t) => pc.addTrack(t, mic));
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise<void>((ok) => {
      if (pc.iceGatheringState === "complete") return ok();
      pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && ok());
      setTimeout(ok, 4000);
    });
    (window as unknown as { pc: RTCPeerConnection }).pc = pc;
    return pc.localDescription!.sdp;
  });
  const aceptar = (respuesta: string) => otra.evaluate((sdp) => (window as unknown as { pc: RTCPeerConnection }).pc.setRemoteDescription({ type: "answer", sdp }), respuesta);
  const conectado = () => otra.evaluate(() => (window as unknown as { pc: RTCPeerConnection }).pc.connectionState);
  return { oferta, aceptar, conectado };
}

async function numeroSimulado(http: APIRequestContext): Promise<string> {
  const canales = (await (await http.get("channels")).json()) as { id: string; type: string; settings?: { simulated?: boolean } }[];
  const c = canales.find((x) => x.type === "WHATSAPP" && x.settings?.simulated);
  if (!c) throw new Error("La base de pruebas no tiene un número de WhatsApp simulado");
  return c.id;
}

let consecutivo = 0;
async function llamar(http: APIRequestContext, channelId: string, sdp: string, nombre: string) {
  const telefono = `57300${String(Date.now()).slice(-6)}${consecutivo++ % 10}`.slice(0, 13);
  const res = await http.post("dev/simulate/call", { data: { channelId, phone: telefono, name: nombre, sdp } });
  expect(res.status()).toBe(202);
  return ((await res.json()) as { callId: string }).callId;
}

const sdpMinimo = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";

test.describe("llamadas entrantes en pantalla", () => {
  test("el aviso sale desde cualquier pantalla con el nombre; «Rechazar» lo quita y el chat dice «Llamada rechazada»", async ({ app, rol: _rol }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await abrir(app, "/contactos");
    const nombre = `Prueba aviso ${Date.now()}`;
    const t0 = Date.now();
    await llamar(http, canal, sdpMinimo, nombre);
    const aviso = app.getByRole("alertdialog", { name: `Llamada de ${nombre}` });
    await expect(aviso).toBeVisible({ timeout: 3000 });
    expect(Date.now() - t0).toBeLessThan(3500);
    await aviso.getByRole("button", { name: "Rechazar" }).click();
    await expect(aviso).toBeHidden();
    await abrir(app, "/bandeja");
    await app.getByText(nombre).first().click();
    await expect(app.getByText("Llamada rechazada").first()).toBeVisible();
  });

  test("si otra persona la toma, deja de sonar en esta pantalla", async ({ app }) => {
    const { http, cuenta } = await api("gerente");
    const otra = await api("asesor", cuenta);
    const canal = await numeroSimulado(http);
    const nombre = `Prueba toma ${Date.now()}`;
    // El id de la llamada en el CRM viaja en el aviso de tiempo real.
    const idInterno = new Promise<string>((ok) => app.on("websocket", (ws) => ws.on("framereceived", (f) => {
      const m = typeof f.payload === "string" ? f.payload.match(/"call.incoming",({.*})]/) : null;
      const aviso = m ? (JSON.parse(m[1]!) as { callId: string; nombre: string }) : null;
      if (aviso?.nombre === nombre) ok(aviso.callId);
    })));
    await abrir(app, "/contactos");
    const { oferta } = await whatsapp(app);
    await llamar(http, canal, oferta, nombre);
    const callId = await idInterno;
    const aviso = app.getByRole("alertdialog", { name: `Llamada de ${nombre}` });
    await expect(aviso).toBeVisible();
    // El asesor la toma por la API (la respuesta de audio no hace falta: solo importa que cambie de dueño).
    const tomar = await otra.http.post(`calls/${callId}/responder`, { data: { sdp: sdpMinimo } });
    expect([204, 200]).toContain(tomar.status());
    await expect(aviso).toBeHidden({ timeout: 5000 });
  });

  test("contestar con el micrófono: el audio se negocia, corre el contador, silenciar y colgar dejan «contestada · mm:ss»", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await abrir(app, "/contactos");
    const nombre = `Prueba audio ${Date.now()}`;
    const wa = await whatsapp(app);
    await app.route("**/api/calls/*/responder", async (route) => {
      const cuerpo = route.request().postDataJSON() as { sdp: string };
      await wa.aceptar(cuerpo.sdp);
      await route.continue();
    });
    await llamar(http, canal, wa.oferta, nombre);
    const aviso = app.getByRole("alertdialog", { name: `Llamada de ${nombre}` });
    await expect(aviso).toBeVisible();
    await aviso.getByRole("button", { name: "Contestar" }).click();
    await expect(aviso.getByTestId("llamada-estado")).toContainText("En llamada", { timeout: 20_000 });
    await expect.poll(() => wa.conectado()).toBe("connected");
    await expect(aviso.getByTestId("llamada-duracion")).not.toHaveText("00:00", { timeout: 5000 });
    const silenciar = aviso.getByRole("button", { name: "Silenciar" });
    await silenciar.click();
    await expect(aviso.getByRole("button", { name: "Activar micrófono" })).toHaveAttribute("aria-pressed", "true");
    await aviso.getByRole("button", { name: "Colgar" }).click();
    await expect(aviso).toBeHidden();
    await abrir(app, "/bandeja");
    await app.getByText(nombre).first().click();
    await expect(app.getByText(/Llamada contestada/).first()).toBeVisible({ timeout: 10_000 });
  });

  test("sin permiso de micrófono se explica y la llamada sigue sonando para reintentar o rechazar", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await app.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denegado", "NotAllowedError"));
    });
    await abrir(app, "/contactos");
    const nombre = `Prueba sin mic ${Date.now()}`;
    await llamar(http, canal, sdpMinimo, nombre);
    const aviso = app.getByRole("alertdialog", { name: `Llamada de ${nombre}` });
    await expect(aviso).toBeVisible();
    await aviso.getByRole("button", { name: "Contestar" }).click();
    await expect(aviso.getByRole("alert")).toContainText("micrófono");
    await expect(aviso.getByRole("button", { name: "Rechazar" })).toBeVisible();
    await expect(aviso.getByRole("button", { name: "Reintentar" })).toBeVisible();
  });
});

test.describe("la ficha", () => {
  test("lista las llamadas de WhatsApp de la más nueva a la más vieja con su resultado", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    const nombre = `Prueba ficha ${Date.now()}`;
    const telefono = `57311${String(Date.now()).slice(-7)}`;
    const personas: string[] = [];
    app.on("websocket", (ws) => ws.on("framereceived", (f) => {
      const m = typeof f.payload === "string" ? f.payload.match(/"call.incoming",(\{.*\})\]/) : null;
      const aviso = m ? (JSON.parse(m[1]!) as { personId: string; nombre: string }) : null;
      if (aviso?.nombre === nombre) personas.push(aviso.personId);
    }));
    await abrir(app, "/contactos");
    for (let i = 0; i < 2; i++) {
      const res = await http.post("dev/simulate/call", { data: { channelId: canal, phone: telefono, name: nombre, sdp: sdpMinimo } });
      expect(res.status()).toBe(202);
      const aviso = app.getByRole("alertdialog", { name: `Llamada de ${nombre}` }).first();
      await expect(aviso).toBeVisible();
      // La primera se rechaza; la segunda se deja sonando y se pierde de vista al abrir otra pantalla.
      if (i === 0) {
        await aviso.getByRole("button", { name: "Rechazar" }).click();
        await expect(aviso).toBeHidden();
      }
    }
    await expect.poll(() => personas.length).toBeGreaterThan(0);
    await abrir(app, `/contactos/${personas[0]}`);
    await app.getByRole("tab", { name: /Actividad/ }).click();
    const lista = app.getByTestId("llamadas-de-whatsapp");
    await expect(lista).toBeVisible();
    const filas = lista.locator(":scope > div");
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(0)).toContainText("Sonando");
    await expect(filas.nth(1)).toContainText("Rechazada");
  });
});

test.describe("el observador", () => {
  test.use({ rol: "observador" });
  test("ve el registro de la llamada pero no recibe aviso, y el servidor le niega contestar", async ({ app }) => {
    const gerente = await api("gerente");
    const obs = await api("observador", gerente.cuenta);
    const canal = await numeroSimulado(gerente.http);
    await abrir(app, "/contactos");
    const nombre = `Prueba observador ${Date.now()}`;
    const callId = await llamar(gerente.http, canal, sdpMinimo, nombre);
    await app.waitForTimeout(2500);
    await expect(app.getByRole("alertdialog")).toHaveCount(0);
    const res = await obs.http.post(`calls/${callId}/responder`, { data: { sdp: sdpMinimo } });
    expect(res.status()).toBe(403);
    await abrir(app, "/bandeja");
    await app.getByText(nombre).first().click();
    await expect(app.getByText("Llamada entrante").first()).toBeVisible();
  });
});
