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

type ConMicrofonos = Window & { __mics?: MediaStream[]; __intentos?: number };

/** Guarda cada micrófono que pide la pantalla (para comprobar que se abre, se silencia y se suelta) y cuenta los intentos. */
async function espiarMicrofono(page: Page) {
  await page.addInitScript(() => {
    const w = window as ConMicrofonos;
    w.__mics = [];
    w.__intentos = 0;
    const original = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (!original) return;
    navigator.mediaDevices.getUserMedia = async (c) => {
      w.__intentos = (w.__intentos ?? 0) + 1;
      const s = await original(c);
      w.__mics!.push(s);
      return s;
    };
  });
}
const microfono = (page: Page) => page.evaluate(() => (window as ConMicrofonos).__mics!.map((s) => s.getAudioTracks().map((t) => ({ enabled: t.enabled, estado: t.readyState })))[0] ?? null);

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
  /** Bytes de audio que le llegaron a «WhatsApp» desde el navegador de la persona. */
  const recibido = () =>
    otra.evaluate(async () => {
      let total = 0;
      (await (window as unknown as { pc: RTCPeerConnection }).pc.getStats()).forEach((r) => {
        if (r.type === "inbound-rtp" && r.kind === "audio") total += r.bytesReceived ?? 0;
      });
      return total;
    });
  return { oferta, aceptar, conectado, recibido };
}

async function numeroSimulado(http: APIRequestContext): Promise<string> {
  const canales = (await (await http.get("channels")).json()) as { id: string; type: string; settings?: { simulated?: boolean } }[];
  const c = canales.find((x) => x.type === "WHATSAPP" && x.settings?.simulated);
  if (!c) throw new Error("La base de pruebas no tiene un número de WhatsApp simulado");
  return c.id;
}

let consecutivo = 0;
async function llamar(http: APIRequestContext, channelId: string, sdp: string, nombre: string, telefono?: string) {
  const tel = telefono ?? `57300${String(Date.now()).slice(-6)}${consecutivo++ % 10}`.slice(0, 13);
  const res = await http.post("dev/simulate/call", { data: { channelId, phone: tel, name: nombre, sdp } });
  expect(res.status()).toBe(202);
  return ((await res.json()) as { callId: string }).callId;
}

/** El aviso de tiempo real trae el id de la llamada en el CRM y de la persona: se escucha en el socket de la pantalla. */
function escucharAvisos(page: Page, nombre: string) {
  const avisos: { callId: string; personId: string }[] = [];
  page.on("websocket", (ws) =>
    ws.on("framereceived", (f) => {
      const m = typeof f.payload === "string" ? f.payload.match(/"call.incoming",(\{.*\})\]/) : null;
      const a = m ? (JSON.parse(m[1]!) as { callId: string; personId: string; nombre: string }) : null;
      if (a?.nombre === nombre) avisos.push({ callId: a.callId, personId: a.personId });
    }),
  );
  return { esperar: async (n = 1) => { await expect.poll(() => avisos.length).toBeGreaterThanOrEqual(n); return avisos[n - 1]!; } };
}

const sdpMinimo = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
const tarjeta = (page: Page, nombre: string) => page.getByRole("alertdialog", { name: `Llamada de ${nombre}` });

test.describe("llamadas entrantes en pantalla", () => {
  test("el aviso sale desde cualquier pantalla con el nombre; «Rechazar» lo quita y el chat dice «Llamada rechazada»", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await abrir(app, "/contactos");
    const nombre = `Prueba aviso ${Date.now()}`;
    await llamar(http, canal, sdpMinimo, nombre);
    const aviso = tarjeta(app, nombre);
    await expect(aviso).toBeVisible({ timeout: 8000 });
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
    const avisos = escucharAvisos(app, nombre);
    await abrir(app, "/contactos");
    const { oferta } = await whatsapp(app);
    await llamar(http, canal, oferta, nombre);
    const { callId } = await avisos.esperar();
    const aviso = tarjeta(app, nombre);
    await expect(aviso).toBeVisible();
    // El asesor la toma por la API (la respuesta de audio no hace falta: solo importa que cambie de dueño).
    const tomar = await otra.http.post(`calls/${callId}/responder`, { data: { sdp: sdpMinimo } });
    expect([204, 200]).toContain(tomar.status());
    await expect(aviso).toBeHidden({ timeout: 5000 });
  });

  test("contestar: micrófono abierto, audio en los dos sentidos, contador, silenciar de verdad, colgar y fila «contestada · mm:ss»", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await espiarMicrofono(app);
    const nombre = `Prueba audio ${Date.now()}`;
    const avisos = escucharAvisos(app, nombre);
    await abrir(app, "/contactos");
    const wa = await whatsapp(app);
    await app.route("**/api/calls/*/responder", async (route) => {
      await wa.aceptar((route.request().postDataJSON() as { sdp: string }).sdp);
      await route.continue();
    });
    await llamar(http, canal, wa.oferta, nombre);
    const aviso = tarjeta(app, nombre);
    await expect(aviso).toBeVisible();
    const confirmo = app.waitForRequest((r) => r.url().includes("/audio-conectado") && r.method() === "POST");
    await aviso.getByRole("button", { name: "Contestar" }).click();
    await expect(aviso.getByTestId("llamada-estado")).toContainText("En llamada", { timeout: 20_000 });
    await confirmo;
    await expect.poll(() => wa.conectado()).toBe("connected");
    // Audio de ida (micrófono → WhatsApp) y de vuelta (WhatsApp → la pantalla).
    await expect.poll(() => wa.recibido(), { timeout: 10_000 }).toBeGreaterThan(0);
    await expect.poll(() => app.evaluate(() => document.querySelector("audio")?.srcObject !== null)).toBe(true);
    // El contador corre en segundos (no en milisegundos).
    await expect(aviso.getByTestId("llamada-duracion")).toHaveText(/^00:0[1-6]$/, { timeout: 8000 });
    expect(await microfono(app)).toEqual([{ enabled: true, estado: "live" }]);
    await aviso.getByRole("button", { name: "Silenciar" }).click();
    await expect(aviso.getByRole("button", { name: "Activar micrófono" })).toHaveAttribute("aria-pressed", "true");
    expect(await microfono(app)).toEqual([{ enabled: false, estado: "live" }]);
    await aviso.getByRole("button", { name: "Activar micrófono" }).click();
    expect(await microfono(app)).toEqual([{ enabled: true, estado: "live" }]);
    const cuelgo = app.waitForRequest((r) => r.url().includes("/colgar") && r.method() === "POST");
    await aviso.getByRole("button", { name: "Colgar" }).click();
    await cuelgo;
    await expect(aviso).toBeHidden();
    expect(await microfono(app)).toEqual([{ enabled: true, estado: "ended" }]);
    await abrir(app, "/bandeja");
    await app.getByText(nombre).first().click();
    await expect(app.getByText(/Llamada contestada · \d\d:\d\d/).first()).toBeVisible({ timeout: 10_000 });
    // Y la ficha la lista como contestada, con su duración.
    const { personId } = await avisos.esperar();
    await abrir(app, `/contactos/${personId}`);
    await app.getByRole("tab", { name: /Actividad/ }).click();
    await expect(app.getByTestId("llamadas-de-whatsapp").locator(":scope > div").first()).toContainText(/Contestada\s*\d\d:\d\d/);
  });

  test("si WhatsApp no acepta la respuesta, la llamada sigue sonando y se puede reintentar", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await abrir(app, "/contactos");
    const nombre = `Prueba reintento ${Date.now()}`;
    const wa = await whatsapp(app);
    let intentos = 0;
    await app.route("**/api/calls/*/responder", async (route) => {
      intentos++;
      if (intentos === 1) return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ message: "WhatsApp no aceptó la respuesta" }) });
      await wa.aceptar((route.request().postDataJSON() as { sdp: string }).sdp);
      await route.continue();
    });
    await llamar(http, canal, wa.oferta, nombre);
    const aviso = tarjeta(app, nombre);
    await aviso.getByRole("button", { name: "Contestar" }).click();
    await expect(aviso.getByRole("alert")).toContainText("WhatsApp no aceptó la respuesta");
    await expect(aviso.getByRole("button", { name: "Rechazar" })).toBeVisible();
    const segundo = app.waitForResponse((r) => r.url().includes("/responder") && r.status() === 204);
    await aviso.getByRole("button", { name: "Reintentar" }).click();
    await segundo;
    expect(intentos).toBe(2);
  });

  test("si falla la confirmación del audio, la llamada se cuelga y no queda tomada en silencio", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await espiarMicrofono(app);
    await abrir(app, "/contactos");
    const nombre = `Prueba confirmar ${Date.now()}`;
    const wa = await whatsapp(app);
    await app.route("**/api/calls/*/responder", async (route) => {
      await wa.aceptar((route.request().postDataJSON() as { sdp: string }).sdp);
      await route.continue();
    });
    await app.route("**/api/calls/*/audio-conectado", (route) => route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ message: "WhatsApp no confirmó la llamada" }) }));
    await llamar(http, canal, wa.oferta, nombre);
    const aviso = tarjeta(app, nombre);
    const cuelgo = app.waitForRequest((r) => r.url().includes("/colgar") && r.method() === "POST");
    await aviso.getByRole("button", { name: "Contestar" }).click();
    await cuelgo;
    await expect(app.getByText("WhatsApp no confirmó la llamada").first()).toBeVisible();
    await expect(aviso).toBeHidden({ timeout: 8000 });
    expect(await microfono(app)).toEqual([{ enabled: true, estado: "ended" }]);
  });

  test("la misma persona en dos pestañas: al contestar en una, la otra deja de ofrecer «Contestar»", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await abrir(app, "/contactos");
    const segunda = await app.context().newPage();
    await segunda.addInitScript(() => {
      window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
      window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
    });
    await segunda.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("gerente") }));
    await abrir(segunda, "/contactos");
    const nombre = `Prueba pestañas ${Date.now()}`;
    const wa = await whatsapp(app);
    await llamar(http, canal, wa.oferta, nombre);
    await expect(tarjeta(app, nombre)).toBeVisible();
    await expect(tarjeta(segunda, nombre)).toBeVisible();
    await tarjeta(app, nombre).getByRole("button", { name: "Contestar" }).click();
    await expect(tarjeta(segunda, nombre)).toBeHidden({ timeout: 8000 });
    await expect(tarjeta(app, nombre)).toBeVisible();
  });

  test("sin permiso de micrófono se explica y la llamada sigue sonando; «Reintentar» vuelve a pedirlo", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    await app.addInitScript(() => {
      const w = window as ConMicrofonos;
      w.__intentos = 0;
      navigator.mediaDevices.getUserMedia = () => {
        w.__intentos = (w.__intentos ?? 0) + 1;
        return Promise.reject(new DOMException("denegado", "NotAllowedError"));
      };
    });
    await abrir(app, "/contactos");
    const nombre = `Prueba sin mic ${Date.now()}`;
    await llamar(http, canal, sdpMinimo, nombre);
    const aviso = tarjeta(app, nombre);
    await expect(aviso).toBeVisible();
    await aviso.getByRole("button", { name: "Contestar" }).click();
    await expect(aviso.getByRole("alert")).toContainText("micrófono");
    await expect(aviso.getByRole("button", { name: "Rechazar" })).toBeVisible();
    await aviso.getByRole("button", { name: "Reintentar" }).click();
    await expect.poll(() => app.evaluate(() => (window as ConMicrofonos).__intentos)).toBe(2);
  });
});

test.describe("cambio de cuenta", () => {
  test("al pasar a otra cuenta, la llamada que sonaba en la anterior se va de la pantalla", async ({ app }, info) => {
    test.skip(info.project.name.startsWith("movil"), "El menú de cuentas está en la barra lateral, que no existe en celular");
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    const real = JSON.parse(sesionDe("gerente")) as { user: { accounts: Record<string, unknown>[] } };
    // Se finge una segunda cuenta en la sesión para poder cambiar desde el menú.
    real.user.accounts.push({ ...real.user.accounts[0], id: "cuenta-falsa", name: "Otra empresa", slug: "otra-empresa" });
    await app.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(real) }));
    await abrir(app, "/contactos");
    const nombre = `Prueba cuenta ${Date.now()}`;
    await llamar(http, canal, sdpMinimo, nombre);
    await expect(tarjeta(app, nombre)).toBeVisible();
    await app.getByRole("button", { name: /Redzilla Demo|Cuenta:/ }).first().click();
    await app.getByRole("menuitem", { name: /Otra empresa/ }).click();
    await expect(tarjeta(app, nombre)).toBeHidden({ timeout: 5000 });
  });
});

test.describe("la ficha", () => {
  test("lista las llamadas de la más nueva a la más vieja con su resultado, y se actualiza sola", async ({ app }) => {
    const { http } = await api("gerente");
    const canal = await numeroSimulado(http);
    const nombre = `Prueba ficha ${Date.now()}`;
    const telefono = `57311${String(Date.now()).slice(-7)}`;
    const avisos = escucharAvisos(app, nombre);
    await abrir(app, "/contactos");
    await llamar(http, canal, sdpMinimo, nombre, telefono);
    const primera = tarjeta(app, nombre);
    await expect(primera).toBeVisible();
    await primera.getByRole("button", { name: "Rechazar" }).click();
    await expect(primera).toBeHidden();
    const { personId } = await avisos.esperar();
    await abrir(app, `/contactos/${personId}`);
    await app.getByRole("tab", { name: /Actividad/ }).click();
    const filas = app.getByTestId("llamadas-de-whatsapp").locator(":scope > div");
    await expect(filas).toHaveCount(1);
    await expect(filas.first()).toContainText("Rechazada");
    // Con la ficha abierta entra otra llamada: aparece arriba sin recargar.
    await llamar(http, canal, sdpMinimo, nombre, telefono);
    await expect(filas).toHaveCount(2, { timeout: 8000 });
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
    const nombre = `Prueba observador ${Date.now()}`;
    await abrir(app, "/contactos");
    await llamar(gerente.http, canal, sdpMinimo, nombre);
    await app.waitForTimeout(2500);
    await expect(app.getByRole("alertdialog")).toHaveCount(0);
    const res = await obs.http.post(`calls/cualquiera/responder`, { data: { sdp: sdpMinimo } });
    expect(res.status()).toBe(403);
    await abrir(app, "/bandeja");
    await app.getByText(nombre).first().click();
    await expect(app.getByText("Llamada entrante").first()).toBeVisible();
  });
});
