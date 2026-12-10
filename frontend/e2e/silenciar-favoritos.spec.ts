import type { Page, WebSocketRoute } from "@playwright/test";
import { test as sinNavegador } from "@playwright/test";
import { debeSonar, TOPE_GENERAL_MS, TOPE_POR_CHAT_MS, type DatosDelTono } from "../src/features/inbox/lib/sonido";

/** El silencio general vive en la tuerca de la bandeja, en el botón «Avisos»: se abre el panel, se entra a «Avisos» y se toca el interruptor. */
const tuerca = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Configuración de la bandeja" });
async function abrirPanel(page: import("@playwright/test").Page) {
  const panel = page.getByRole("dialog", { name: "Configuración de la bandeja" });
  if (!(await panel.isVisible())) await tuerca(page).click();
  await expect(panel).toBeVisible();
  const entrar = panel.getByRole("button", { name: /^Avisos/ });
  if (await entrar.isVisible()) await entrar.click();
  await expect(panel.getByRole("heading", { name: "Avisos" })).toBeVisible();
  return panel;
}
async function menuSilencio(page: import("@playwright/test").Page, nombre: RegExp) {
  const panel = await abrirPanel(page);
  await panel.getByRole("switch", { name: nombre }).click();
  await page.keyboard.press("Escape");
}
/** Mira en el panel si todo está silenciado; con `esperado` además lo exige. */
async function estaSilenciado(page: import("@playwright/test").Page, esperado?: boolean) {
  const panel = await abrirPanel(page);
  const activo = panel.getByRole("switch", { name: /^Activar todo/ });
  const silenciado = (await activo.count()) > 0;
  if (esperado !== undefined) {
    await expect(esperado ? activo : panel.getByRole("switch", { name: /^Silenciar todo/ })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  return silenciado;
}
import { abrir, expect, test } from "./fixtures";
import { abrirListas, esperarLista } from "./ayudas-filtros";

/**
 * Sonido, silenciar y favoritos (todo personal de cada cuenta).
 *  - La decisión de «¿suena el tono?» se prueba sin navegador.
 *  - Silenciar de a uno (8 horas / 1 semana / siempre), el interruptor general, favoritos y la lista «Favoritos».
 *  - El tono real: se cambia el audio del navegador por uno falso que cuenta las notas y se simula un mensaje que llega.
 * Cada prueba deja todo como estaba.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const maria = /María Fernanda López/;
// En pantallas anchas las opciones salen como submenú; en el celular, en una ventanita con botones.
const opcionDeSilencio = (page: Page, nombre: string) =>
  (page.viewportSize()?.width ?? 1280) < 768 ? page.getByRole("dialog").getByRole("button", { name: nombre }) : page.getByRole("menuitem", { name: nombre });
const menuDeFila = async (page: Page, nombre: RegExp) => {
  await fila(page, nombre).first().click({ button: "right" });
  return page.getByRole("menu");
};

sinNavegador.describe("debeSonar (sin navegador)", () => {
  const base: DatosDelTono = {
    mensaje: { direction: "INBOUND", senderType: "CONTACT", conversationId: "c1" },
    abiertaYVisible: false,
    chatSilenciado: false,
    silencioTotal: false,
    ahora: 100_000,
    ultimoGeneral: null,
    ultimoDelChat: null,
  };
  sinNavegador("suena con un mensaje de un contacto y nada que lo calle", () => {
    sinNavegador.expect(debeSonar(base)).toBe(true);
  });
  sinNavegador("no suena con mensajes propios, del bot o del equipo", () => {
    sinNavegador.expect(debeSonar({ ...base, mensaje: { ...base.mensaje, direction: "OUTBOUND" } })).toBe(false);
    sinNavegador.expect(debeSonar({ ...base, mensaje: { ...base.mensaje, senderType: "BOT" } })).toBe(false);
    sinNavegador.expect(debeSonar({ ...base, mensaje: { ...base.mensaje, senderType: "USER" } })).toBe(false);
  });
  sinNavegador("lo callan: chat silenciado, silencio general y chat abierto a la vista", () => {
    sinNavegador.expect(debeSonar({ ...base, chatSilenciado: true })).toBe(false);
    sinNavegador.expect(debeSonar({ ...base, silencioTotal: true })).toBe(false);
    sinNavegador.expect(debeSonar({ ...base, abiertaYVisible: true })).toBe(false);
  });
  sinNavegador("una ráfaga no es una avalancha: topes general y por chat, y vuelve a sonar al pasar el tiempo", () => {
    sinNavegador.expect(debeSonar({ ...base, ultimoGeneral: base.ahora - (TOPE_GENERAL_MS - 1) })).toBe(false);
    sinNavegador.expect(debeSonar({ ...base, ultimoGeneral: base.ahora - TOPE_GENERAL_MS })).toBe(true);
    sinNavegador.expect(debeSonar({ ...base, ultimoDelChat: base.ahora - (TOPE_POR_CHAT_MS - 1) })).toBe(false);
    sinNavegador.expect(debeSonar({ ...base, ultimoDelChat: base.ahora - TOPE_POR_CHAT_MS })).toBe(true);
  });
});

test.describe("Silenciar un chat", () => {
  test("de a uno: 8 horas pone el icono y «Activar sonido» lo quita; el chat sigue en la lista", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      let menu = await menuDeFila(app, maria);
      // Un solo botón «Silenciar notificaciones» que despliega las opciones (como en WhatsApp).
      await expect(menu.getByRole("menuitem", { name: /^(8 horas|1 semana|Siempre)/ })).toHaveCount(0);
      await menu.getByRole("menuitem", { name: "Silenciar notificaciones" }).click();
      for (const nombre of ["8 horas", "1 semana", "Siempre", "Personalizado…"]) await expect(opcionDeSilencio(app, nombre)).toBeVisible();
      await opcionDeSilencio(app, "8 horas").click();
      await expect(fila(app, maria).getByRole("img", { name: "Silenciada" })).toBeVisible();
      await expect(fila(app, maria)).toBeVisible();

      menu = await menuDeFila(app, maria);
      await expect(menu.getByRole("menuitem", { name: /^Silenciar/ })).toHaveCount(0);
      await menu.getByRole("menuitem", { name: "Activar sonido" }).click();
      await expect(fila(app, maria).getByRole("img", { name: "Silenciada" })).toHaveCount(0);
    } finally {
      const menu = await menuDeFila(app, maria);
      const activar = menu.getByRole("menuitem", { name: "Activar sonido" });
      if (await activar.count()) await activar.click();
      else await app.keyboard.press("Escape");
    }
  });

  test("el silencio se queda guardado al recargar y se puede quitar desde el chat", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      const menu = await menuDeFila(app, maria);
      await menu.getByRole("menuitem", { name: "Silenciar notificaciones" }).click();
      await opcionDeSilencio(app, "Siempre").click();
      await expect(fila(app, maria).getByRole("img", { name: "Silenciada" })).toBeVisible();
      await app.reload();
      await expect(fila(app, maria).getByRole("img", { name: "Silenciada" })).toBeVisible();
      await fila(app, maria).click();
      // En el encabezado del chat el estado se ve junto al nombre y se quita desde el ⋮ (el mismo menú de la fila).
      await expect(app.getByRole("img", { name: "Chat silenciado" })).toBeVisible();
      await app.getByRole("button", { name: "Más opciones del chat" }).click();
      await app.getByRole("menuitem", { name: "Activar sonido" }).click();
      await expect(app.getByRole("img", { name: "Chat silenciado" })).toHaveCount(0);
      await app.getByRole("button", { name: "Más opciones del chat" }).click();
      await expect(app.getByRole("menuitem", { name: "Silenciar notificaciones" })).toBeVisible();
      await app.keyboard.press("Escape");
    } finally {
      await abrir(app, "/bandeja?vista=todas");
      const menu = await menuDeFila(app, maria);
      const activar = menu.getByRole("menuitem", { name: "Activar sonido" });
      if (await activar.count()) await activar.click();
      else await app.keyboard.press("Escape");
    }
  });
});

test.describe("Interruptor general", () => {
  test("«Silenciar todo» cambia a «Activar todo» y se conserva al recargar", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      await menuSilencio(app, /^Silenciar todo/);
      await expect(tuerca(app)).toBeVisible();
      await expect((await abrirPanel(app)).getByRole("switch", { name: /^Activar todo/ })).toHaveAttribute("aria-checked", "true");
      await app.keyboard.press("Escape");
      await app.reload();
      await expect(tuerca(app)).toBeVisible();
      await estaSilenciado(app, true);
    } finally {
      if (await estaSilenciado(app)) await menuSilencio(app, /^Activar todo/);
      await estaSilenciado(app, false);
    }
  });
});

test.describe("Favoritos", () => {
  test("la estrella marca el chat y «Favoritos» en Etiquetas muestra solo los favoritos, con su cuenta", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    try {
      const menu = await menuDeFila(app, maria);
      await menu.getByRole("menuitem", { name: "Agregar a favoritos" }).click();
      await expect(fila(app, maria).getByRole("img", { name: "Favorita" })).toBeVisible();

      await abrirListas(app);
      const lista = app.getByRole("menu");
      await expect(lista.getByRole("menuitem", { name: /Favoritos/ })).toBeVisible();
      await lista.getByRole("menuitem", { name: /Favoritos/ }).click();
      await expect(app).toHaveURL(/favoritos=1/);
      await esperarLista(app, "Favoritos");
      await expect(fila(app, maria)).toBeVisible();
      await expect(fila(app, /Carlos Andrés Pérez/)).toHaveCount(0);

      // «Todas» quita el filtro.
      await abrirListas(app);
      await app.getByRole("menuitem", { name: /^Todas/ }).click();
      await expect(app).not.toHaveURL(/favoritos=1/);
      await expect(fila(app, /Carlos Andrés Pérez/)).toBeVisible();
    } finally {
      await abrir(app, "/bandeja?vista=todas");
      const menu = await menuDeFila(app, maria);
      const quitar = menu.getByRole("menuitem", { name: "Quitar de favoritos" });
      if (await quitar.count()) await quitar.click();
      else await app.keyboard.press("Escape");
    }
  });

  test("también se marca desde el chat y la estrella aparece y desaparece en la fila", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await fila(app, maria).click();
    // Se marca desde el menú ⋮ del encabezado; el chat favorito muestra una estrellita junto al nombre.
    await app.getByRole("button", { name: "Más opciones del chat" }).click();
    await app.getByRole("menuitem", { name: "Agregar a favoritos" }).click();
    await expect(app.getByRole("img", { name: "Chat favorito" })).toBeVisible();
    try {
      await abrir(app, "/bandeja?vista=todas");
      await expect(fila(app, maria).getByRole("img", { name: "Favorita" })).toBeVisible();
    } finally {
      const menu = await menuDeFila(app, maria);
      const quitar = menu.getByRole("menuitem", { name: "Quitar de favoritos" });
      if (await quitar.count()) await quitar.click();
      else await app.keyboard.press("Escape");
    }
    await expect(fila(app, maria).getByRole("img", { name: "Favorita" })).toHaveCount(0);
  });

  test("si el servidor falla, avisa y no deja la estrella puesta", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.route("**/conversations/*/favorite", (ruta) => ruta.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "falló" }) }));
    const menu = await menuDeFila(app, maria);
    await menu.getByRole("menuitem", { name: "Agregar a favoritos" }).click();
    await expect(app.getByText("falló", { exact: true }).first()).toBeVisible();
    await expect(fila(app, maria).getByRole("img", { name: "Favorita" })).toHaveCount(0);
  });
});

test.describe("Observador", () => {
  test.use({ rol: "observador" });
  test("no ve las opciones de silenciar ni de favoritos", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    const menu = await menuDeFila(app, /\S/);
    await expect(menu.getByRole("menuitem", { name: /^Silenciar/ })).toHaveCount(0);
    await expect(menu.getByRole("menuitem", { name: /favoritos/i })).toHaveCount(0);
  });
});

test.describe("El tono al llegar un mensaje", () => {
  /** Audio falso: cuenta las notas que se piden (cada tono son dos). */
  async function conAudioFalso(page: Page) {
    await page.addInitScript(() => {
      const w = window as unknown as { __notas: number; AudioContext: unknown };
      w.__notas = 0;
      class AudioFalso {
        currentTime = 0;
        destination = {};
        resume() {
          return Promise.resolve();
        }
        createOscillator() {
          w.__notas += 1;
          return { type: "", frequency: { value: 0 }, connect: (x: unknown) => x, start() {}, stop() {} };
        }
        createGain() {
          return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x };
        }
      }
      w.AudioContext = AudioFalso;
    });
  }
  const notas = (page: Page) => page.evaluate(() => (window as unknown as { __notas: number }).__notas);

  /**
   * Se queda con la conexión en vivo de la página para entregarle un mensaje «llegado» sin pasar por la cola compartida
   * del simulador (la comparte la API de la persona). El mensaje viaja como lo manda el servidor: un paquete de Socket.IO.
   */
  async function conSocket(page: Page) {
    const abiertos: WebSocketRoute[] = [];
    await page.routeWebSocket(/socket\.io/, (ws) => {
      const servidor = ws.connectToServer();
      ws.onMessage((m) => servidor.send(m));
      servidor.onMessage((m) => ws.send(m));
      abiertos.push(ws);
    });
    return async (conversationId: string, texto: string) => {
      await expect.poll(() => abiertos.length).toBeGreaterThan(0);
      const mensaje = { id: `falso-${Date.now()}-${Math.random().toString(36).slice(2)}`, conversationId, direction: "INBOUND", senderType: "CONTACT", type: "TEXT", body: texto, createdAt: new Date().toISOString() };
      abiertos[abiertos.length - 1]!.send("42" + JSON.stringify(["message.created", mensaje]));
    };
  }
  const idDe = async (page: Page, nombre: RegExp) => ((await fila(page, nombre).getAttribute("href")) ?? "").match(/\/bandeja\/([^?/]+)/)![1]!;

  test("suena una vez al llegar un mensaje de un contacto y una ráfaga no lo repite", async ({ app }) => {
    await conAudioFalso(app);
    const entregar = await conSocket(app);
    await abrir(app, "/bandeja?vista=todas");
    const id = await idDe(app, maria);
    // El primer toque de la persona despierta el audio (el navegador no deja sonar antes).
    await app.locator("main").first().click({ position: { x: 5, y: 5 } });
    await entregar(id, "Primer mensaje");
    await expect.poll(() => notas(app), { timeout: 15_000 }).toBe(2);
    await entregar(id, "Segundo mensaje enseguida");
    await app.waitForTimeout(1_500);
    expect(await notas(app)).toBe(2);
  });

  test("no suena con el silencio general, y vuelve a sonar al quitarlo", async ({ app }) => {
    test.setTimeout(60_000);
    await conAudioFalso(app);
    const entregar = await conSocket(app);
    await abrir(app, "/bandeja?vista=todas");
    const id = await idDe(app, maria);
    await app.locator("main").first().click({ position: { x: 5, y: 5 } });
    try {
      await menuSilencio(app, /^Silenciar todo/);
      await expect(tuerca(app)).toBeVisible();
      await estaSilenciado(app, true);
      await entregar(id, "Mensaje con silencio general");
      await app.waitForTimeout(2_000);
      expect(await notas(app)).toBe(0);
    } finally {
      if (await estaSilenciado(app)) await menuSilencio(app, /^Activar todo/);
    }
    await estaSilenciado(app, false);
    await entregar(id, "Mensaje ya sin silencio");
    await expect.poll(() => notas(app), { timeout: 15_000 }).toBe(2);
  });

  test("un chat silenciado no suena aunque llegue su mensaje, sigue en la lista, y al activarlo vuelve a sonar", async ({ app }) => {
    test.setTimeout(60_000);
    await conAudioFalso(app);
    const entregar = await conSocket(app);
    await abrir(app, "/bandeja?vista=todas");
    const id = await idDe(app, maria);
    await app.locator("main").first().click({ position: { x: 5, y: 5 } });
    try {
      const menu = await menuDeFila(app, maria);
      await menu.getByRole("menuitem", { name: "Silenciar notificaciones" }).click();
      await opcionDeSilencio(app, "Siempre").click();
      await expect(fila(app, maria).getByRole("img", { name: "Silenciada" })).toBeVisible();
      await entregar(id, "Mensaje con el chat silenciado");
      await app.waitForTimeout(2_000);
      expect(await notas(app)).toBe(0);
      await expect(fila(app, maria)).toBeVisible();
    } finally {
      const menu = await menuDeFila(app, maria);
      const activar = menu.getByRole("menuitem", { name: "Activar sonido" });
      if (await activar.count()) await activar.click();
      else await app.keyboard.press("Escape");
    }
    await expect(fila(app, maria).getByRole("img", { name: "Silenciada" })).toHaveCount(0);
    await entregar(id, "Mensaje con el sonido activado");
    await expect.poll(() => notas(app), { timeout: 20_000 }).toBe(2);
  });

  test("no suena si ya tienes ese chat abierto y a la vista", async ({ app }) => {
    await conAudioFalso(app);
    const entregar = await conSocket(app);
    await abrir(app, "/bandeja?vista=todas");
    const id = await idDe(app, maria);
    await fila(app, maria).click();
    await expect(app).toHaveURL(new RegExp(`/bandeja/${id}`));
    await entregar(id, "Mensaje en el chat abierto");
    await app.waitForTimeout(2_000);
    expect(await notas(app)).toBe(0);
  });
});
