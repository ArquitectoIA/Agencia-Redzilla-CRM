import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * D3 · Conecta tu IA: la guía de tres pasos (elegir proveedor, sacar la llave, pegarla y probarla), hasta tres llaves en
 * cadena, el aviso de privacidad de las llaves gratuitas y la vista simple «IA incluida» / «Mi propia IA». El servidor se
 * simula; las reglas reales (máximo 3, llaves cifradas, otra cuenta no entra) se prueban en el backend. Corre en todos los
 * anchos de celular y de escritorio.
 */
const catalogo = [
  { provider: "groq", label: "Groq", free: true, mayUseData: false, models: ["llama-3.3-70b-versatile"] },
  { provider: "gemini", label: "Google Gemini", free: true, mayUseData: true, models: ["gemini-2.0-flash"] },
  { provider: "openrouter", label: "OpenRouter (modelos gratuitos)", free: true, mayUseData: true, models: ["nvidia/nemotron-3-ultra-550b-a55b:free"] },
  { provider: "openai", label: "OpenAI", free: false, mayUseData: false, models: [] },
  { provider: "anthropic", label: "Anthropic (Claude)", free: false, mayUseData: false, models: ["claude-sonnet-5-5"] },
];
type Paso = { id: string | null; position: number; provider: string; model: string; hasOwnKey: boolean; keyMask: string | null; free: boolean; mayUseData: boolean };
const paso = (position: number, provider: string, model: string, extra: Partial<Paso> = {}): Paso => {
  const info = catalogo.find((c) => c.provider === provider);
  return { id: null, position, provider, model, hasOwnKey: false, keyMask: null, free: info?.free ?? false, mayUseData: info?.mayUseData ?? false, ...extra };
};
const incluida = () => [paso(0, "groq", "llama-3.3-70b-versatile"), paso(1, "gemini", "gemini-2.0-flash"), paso(2, "openrouter", "nvidia/nemotron-3-ultra-550b-a55b:free")];
const propia = (provider: string, id: string, position: number, mask: string) => paso(position, provider, catalogo.find((c) => c.provider === provider)!.models[0], { id, hasOwnKey: true, keyMask: mask, free: false });
const vista = (chain: Paso[]) => ({ role: "ATENCION", usesAttentionChain: false, isDefault: chain.every((c) => c.id === null), usingTestAi: false, noAiAvailable: false, chain, catalog: catalogo });
const internaUsaAtencion = () => ({ role: "INTERNO", usesAttentionChain: true, isDefault: false, usingTestAi: false, noAiAvailable: false, chain: [], catalog: catalogo });
const uso = (byModel: { provider: string; model: string; calls: number }[], fallbackCalls = 0) => ({
  totals: { costUsd: 0, calls: byModel.reduce((n, m) => n + m.calls, 0), inputTokens: 0, outputTokens: 0, cachedTokens: 0, fallbackCalls, failedCalls: 0 },
  byModel: byModel.map((m) => ({ ...m, costUsd: 0, inputTokens: 0, outputTokens: 0 })),
  byTask: [],
  byAccount: [],
  byConversation: [],
  daily: [],
});

const RUTA = /\/api\/ai\/providers(\?.*)?$/;
const rolDe = (url: string) => new URL(url).searchParams.get("role") ?? "ATENCION";

/** Simula el servidor: la cadena de atención que se le pide y lo que llega al guardar. */
async function simular(app: Page, cadena: Paso[], opciones: { guardado?: (cuerpo: { chain: Record<string, unknown>[] }) => void; prueba?: (n: number) => { status: number; json: unknown } } = {}) {
  let n = 0;
  await app.route(RUTA, async (route) => {
    if (route.request().method() === "PUT") {
      const cuerpo = route.request().postDataJSON();
      opciones.guardado?.(cuerpo);
      // Como el servidor: con llave nueva o con un paso que ya la tenía (id) es propia; si no, queda la gratuita de la plataforma.
      const nueva = (cuerpo.chain as { id?: string; provider: string; model: string; apiKey?: string }[]).map((c, i) => (c.apiKey || c.id ? propia(c.provider, c.id ?? `nuevo-${i}`, i, "••••9999") : paso(i, c.provider, c.model)));
      return route.fulfill({ json: vista(nueva) });
    }
    return route.fulfill({ json: rolDe(route.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(cadena) });
  });
  await app.route("**/api/ai/providers/test", (r) => {
    const res = opciones.prueba?.(n++) ?? { status: 200, json: { ok: true, ms: 300 } };
    return r.fulfill({ status: res.status, json: res.json });
  });
  await app.route(/\/api\/ai\/usage(\?.*)?$/, (r) => r.fulfill({ json: uso([{ provider: "groq", model: "llama-3.3-70b-versatile", calls: 42 }, { provider: "gemini", model: "gemini-2.0-flash", calls: 7 }], 3) }));
}

const sinDesplazamiento = (app: Page) => app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** Todo botón, enlace o casilla (su rótulo) visible de la guía mide al menos 44 px de alto. */
const chicos = (app: Page) =>
  app
    .getByTestId("guia-conectar-ia")
    .locator("button, a, label:has(input)")
    .evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent?.trim() || e.getAttribute("aria-label")));

test.describe("Conecta tu IA (dueño)", () => {
  test.use({ rol: "propietario" });

  test("la vista simple dice «IA incluida» sin llaves propias y ofrece conectar la mía", async ({ app }) => {
    await simular(app, incluida());
    await abrir(app, "/agente-ia?pestana=proveedores");
    const tarjeta = app.getByTestId("conecta-tu-ia");
    await expect(tarjeta.getByTestId("motor-incluida")).toContainText("En uso");
    await expect(tarjeta.getByTestId("motor-propia")).not.toContainText("En uso");
    await expect(tarjeta.getByTestId("conectar-mi-ia")).toHaveText("Conectar mi IA");
    expect(await sinDesplazamiento(app)).toBe(true);
    // Sin palabras técnicas en la vista simple.
    await expect(tarjeta).not.toContainText(/token|modelo|dólar|USD/i);
  });

  test("con llaves propias dice «Mi propia IA» y muestra el consumo en respuestas, sin términos técnicos", async ({ app }) => {
    await simular(app, [propia("groq", "a", 0, "••••1111"), propia("gemini", "b", 1, "••••2222")]);
    await abrir(app, "/agente-ia?pestana=proveedores");
    const tarjeta = app.getByTestId("conecta-tu-ia");
    await expect(tarjeta.getByTestId("motor-propia")).toContainText("En uso");
    await expect(tarjeta.getByTestId("llaves-conectadas")).toContainText("Principal");
    await expect(tarjeta.getByTestId("llaves-conectadas")).toContainText("Respaldo 1");
    await expect(tarjeta.getByTestId("consumo-groq")).toHaveText("42 respuestas este mes");
    await expect(tarjeta.getByTestId("consumo-gemini")).toHaveText("7 respuestas este mes");
    await expect(tarjeta).toContainText("3 respuestas salieron de una llave de respaldo");
    await expect(tarjeta).not.toContainText(/token|dólar|USD/i);
    expect(await sinDesplazamiento(app)).toBe(true);
  });

  test("la guía lleva de la mano en tres pasos, un paso por pantalla, y guarda la llave probada", async ({ app }, info) => {
    let guardado: { chain: Record<string, unknown>[] } | null = null;
    let enviadoAProbar: Record<string, unknown> | null = null;
    await simular(app, incluida(), { guardado: (c) => (guardado = c) });
    await app.route("**/api/ai/providers/test", (r) => {
      enviadoAProbar = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true, ms: 300 } });
    });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    // Paso 1: elegir. «Siguiente» no avanza sin elegir.
    await expect(guia.getByTestId("guia-progreso")).toHaveText("Paso 1 de 3");
    await expect(guia.getByTestId("guia-siguiente")).toBeDisabled();
    await guia.getByTestId("guia-proveedor-groq").click();
    await expect(guia.getByTestId("guia-proveedor-groq")).toHaveAttribute("aria-checked", "true");
    expect(await chicos(app)).toEqual([]);
    await app.screenshot({ path: info.outputPath("paso-1.png") });
    await guia.getByTestId("guia-siguiente").click();
    // Paso 2: enlace y captura.
    await expect(guia.getByTestId("guia-progreso")).toHaveText("Paso 2 de 3");
    const enlace = guia.getByTestId("guia-enlace");
    await expect(enlace).toHaveAttribute("href", "https://console.groq.com/keys");
    await expect(enlace).toHaveAttribute("target", "_blank");
    await expect(enlace).toHaveAttribute("rel", /noopener/);
    await expect(guia.getByTestId("guia-captura")).toBeVisible();
    await expect.poll(() => guia.getByTestId("guia-captura").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    expect(await chicos(app)).toEqual([]);
    await app.screenshot({ path: info.outputPath("paso-2.png") });
    await guia.getByTestId("guia-siguiente").click();
    // Paso 3: pegar, probar, guardar. Sin probar no se puede guardar.
    await expect(guia.getByTestId("guia-progreso")).toHaveText("Paso 3 de 3");
    await expect(guia.getByTestId("guia-guardar")).toBeDisabled();
    await expect(guia.getByTestId("guia-probar")).toBeDisabled();
    // El campo abre el teclado de texto y no corrige ni pone mayúsculas a una llave.
    await expect(guia.getByTestId("guia-llave")).toHaveAttribute("autocapitalize", "none");
    await expect(guia.getByTestId("guia-llave")).toHaveAttribute("spellcheck", "false");
    await expect(guia.getByTestId("guia-aviso-datos")).toHaveCount(0);
    await guia.getByTestId("guia-llave").fill("gsk_llave_de_prueba_12345");
    await guia.getByTestId("guia-probar").click();
    await expect(guia.getByTestId("guia-resultado")).toContainText("Funciona");
    expect(enviadoAProbar).toMatchObject({ provider: "groq", model: "llama-3.3-70b-versatile", apiKey: "gsk_llave_de_prueba_12345" });
    expect(await chicos(app)).toEqual([]);
    await app.screenshot({ path: info.outputPath("paso-3.png") });
    await guia.getByTestId("guia-guardar").click();
    await expect(guia.getByTestId("guia-listo")).toContainText("1 de 3 llaves");
    expect(guardado).not.toBeNull();
    // La llave nueva va primero; lo que ya estaba (gratuito de la plataforma) queda de respaldo, sin pasar de tres.
    expect(guardado!.chain.map((c) => c.provider)).toEqual(["groq", "gemini", "openrouter"]);
    expect(guardado!.chain[0]).toMatchObject({ apiKey: "gsk_llave_de_prueba_12345" });
    expect(guardado!.chain.slice(1).every((c) => !("apiKey" in c))).toBe(true);
    await app.screenshot({ path: info.outputPath("listo.png") });
    await guia.getByTestId("guia-cerrar").click();
    await expect(guia).toHaveCount(0);
  });

  test("una llave gratuita de Gemini avisa de la privacidad y no se guarda sin aceptarlo", async ({ app }) => {
    await simular(app, incluida());
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    await guia.getByTestId("guia-proveedor-gemini").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-llave").fill("AIzaSyLlaveDePrueba123456");
    await guia.getByTestId("guia-probar").click();
    await expect(guia.getByTestId("guia-resultado")).toContainText("Funciona");
    await expect(guia.getByTestId("guia-aviso-datos")).toContainText("puede usar los mensajes");
    await expect(guia.getByTestId("guia-guardar")).toBeDisabled();
    await guia.getByTestId("guia-acepta").check();
    await expect(guia.getByTestId("guia-guardar")).toBeEnabled();
    expect(await chicos(app)).toEqual([]);
  });

  test("una llave que no sirve se explica sin términos técnicos y no se puede guardar", async ({ app }) => {
    await simular(app, incluida(), { prueba: () => ({ status: 200, json: { ok: false, ms: 80, error: "Llave de groq inválida" } }) });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    await guia.getByTestId("guia-proveedor-groq").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-llave").fill("gsk_mala_12345678");
    await guia.getByTestId("guia-probar").click();
    await expect(guia.getByTestId("guia-resultado")).toContainText("La llave no sirve");
    await expect(guia.getByTestId("guia-guardar")).toBeDisabled();
    // Cambiar la llave obliga a probarla de nuevo.
    await guia.getByTestId("guia-llave").fill("gsk_otra_12345678");
    await expect(guia.getByTestId("guia-resultado")).toHaveCount(0);
  });

  test("al pasar el tope de pruebas por minuto avisa claro que hay que esperar", async ({ app }) => {
    await simular(app, incluida(), { prueba: () => ({ status: 429, json: { message: "ThrottlerException: Too Many Requests" } }) });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    await guia.getByTestId("guia-proveedor-groq").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-llave").fill("gsk_llave_12345678");
    await guia.getByTestId("guia-probar").click();
    await expect(guia.getByTestId("guia-resultado")).toHaveText("Probaste varias veces seguidas. Espera un minuto y vuelve a probar.");
  });

  test("«Pegar lo que copié» lee el portapapeles con un toque; si el navegador no deja, dice cómo pegar a mano", async ({ app, context }) => {
    await simular(app, incluida());
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    await guia.getByTestId("guia-proveedor-groq").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-siguiente").click();
    // Con permiso: pega lo copiado.
    await app.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { readText: () => Promise.resolve("  gsk_copiada_12345678  ") }, configurable: true });
    });
    await guia.getByTestId("guia-pegar").click();
    await expect(guia.getByTestId("guia-llave")).toHaveValue("gsk_copiada_12345678");
    await expect(guia.getByTestId("guia-probar")).toBeEnabled();
    // Sin permiso: explica cómo pegar a mano.
    await app.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { readText: () => Promise.reject(new Error("denegado")) }, configurable: true });
    });
    await guia.getByTestId("guia-llave").fill("");
    await guia.getByTestId("guia-pegar").click();
    await expect(guia.getByTestId("guia-pegar-fallo")).toContainText("Mantén pulsado");
  });

  test("con tres llaves ya conectadas no se agrega una cuarta, pero sí se reemplaza una; las ya guardadas no pierden su llave", async ({ app }) => {
    let guardado: { chain: Record<string, unknown>[] } | null = null;
    await simular(app, [propia("groq", "a", 0, "••••1111"), propia("gemini", "b", 1, "••••2222"), propia("openrouter", "c", 2, "••••3333")], { guardado: (c) => (guardado = c) });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await expect(app.getByTestId("conectar-mi-ia")).toHaveText("Cambiar una llave");
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    await expect(guia.getByTestId("guia-proveedor-groq")).toContainText("Ya conectada: ••••1111");
    await guia.getByTestId("guia-proveedor-groq").click();
    await expect(guia.getByTestId("guia-siguiente")).toBeEnabled();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-siguiente").click();
    await guia.getByTestId("guia-llave").fill("gsk_reemplazo_12345678");
    await guia.getByTestId("guia-probar").click();
    await expect(guia.getByTestId("guia-resultado")).toContainText("Funciona");
    await guia.getByTestId("guia-guardar").click();
    await expect(guia.getByTestId("guia-listo")).toContainText("3 de 3 llaves");
    // Se manda el id y el proveedor de cada paso; solo el reemplazado trae llave nueva (las demás las conserva el servidor).
    expect(guardado!.chain).toEqual([
      { id: "a", provider: "groq", model: "llama-3.3-70b-versatile", apiKey: "gsk_reemplazo_12345678" },
      { id: "b", provider: "gemini", model: "gemini-2.0-flash" },
      { id: "c", provider: "openrouter", model: "nvidia/nemotron-3-ultra-550b-a55b:free" },
    ]);
    await expect(guia.getByTestId("guia-llena")).toHaveCount(0);
  });

  test("con tres llaves, elegir un proveedor sin llave no deja avanzar y lo explica", async ({ app }) => {
    await simular(app, [propia("groq", "a", 0, "••••1111"), propia("groq", "b", 1, "••••2222"), propia("groq", "c", 2, "••••3333")]);
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    await guia.getByTestId("guia-proveedor-gemini").click();
    await expect(guia.getByTestId("guia-llena")).toContainText("Ya tienes 3 llaves");
    await expect(guia.getByTestId("guia-siguiente")).toBeDisabled();
  });

  test("«Volver a la IA incluida» pide confirmar y deja la cadena gratuita sin llaves propias", async ({ app }) => {
    let guardado: { chain: Record<string, unknown>[] } | null = null;
    await simular(app, [propia("groq", "a", 0, "••••1111")], { guardado: (c) => (guardado = c) });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("volver-incluida").click();
    await expect(app.getByRole("alertdialog")).toContainText("Se borrarán tus llaves guardadas");
    expect(guardado).toBeNull();
    await app.getByTestId("confirmar-incluida").click();
    await expect.poll(() => guardado).not.toBeNull();
    expect(guardado!.chain.map((c) => c.provider)).toEqual(["groq", "gemini", "openrouter"]);
    expect(guardado!.chain.every((c) => !("apiKey" in c) && !("id" in c))).toBe(true);
  });

  test("«Conectar mi IA» del aviso de la bandeja abre la guía", async ({ app }) => {
    await simular(app, incluida());
    await abrir(app, "/agente-ia?pestana=proveedores&guia=1");
    await expect(app.getByTestId("guia-conectar-ia")).toBeVisible();
    await expect(app).toHaveURL(/pestana=proveedores$/);
  });

  test("la guía se cierra con el botón Cerrar y, en celular, deslizando la manija hacia abajo", async ({ app }, info) => {
    await simular(app, incluida());
    await abrir(app, "/agente-ia?pestana=proveedores");
    await app.getByTestId("conectar-mi-ia").click();
    await expect(app.getByTestId("guia-conectar-ia")).toBeVisible();
    await app.getByRole("button", { name: "Cerrar" }).click();
    await expect(app.getByTestId("guia-conectar-ia")).toHaveCount(0);
    if (!(info.project.use.isMobile ?? false)) return;
    await app.getByTestId("conectar-mi-ia").click();
    const guia = app.getByTestId("guia-conectar-ia");
    // En celular sube desde abajo y ocupa el ancho de la pantalla.
    await expect.poll(async () => Math.round((await guia.boundingBox())!.width)).toBe(app.viewportSize()!.width);
    const caja = await guia.boundingBox();
    const ventana = app.viewportSize()!;
    expect(caja!.x).toBeLessThanOrEqual(1);
    expect(Math.round(caja!.width)).toBe(ventana.width);
    await expect.poll(async () => Math.round((await guia.boundingBox())!.y + (await guia.boundingBox())!.height)).toBe(ventana.height);
    // Deslizar: se simulan los toques de la manija.
    await app.getByTestId("guia-manija").evaluate((el) => {
      const toque = (tipo: string, y: number) => el.dispatchEvent(new TouchEvent(tipo, { bubbles: true, cancelable: true, touches: tipo === "touchend" ? [] : [new Touch({ identifier: 1, target: el, clientX: 100, clientY: y })] }));
      toque("touchstart", 100);
      toque("touchmove", 260);
      toque("touchend", 260);
    });
    await expect(guia).toHaveCount(0);
  });

  test("a 375 y a 1366 px la guía no se desplaza de lado y el botón principal queda a la vista con el teclado abierto", async ({ app }) => {
    await simular(app, incluida());
    await abrir(app, "/agente-ia?pestana=proveedores");
    for (const [width, height] of [[375, 812], [1366, 768]]) {
      await app.setViewportSize({ width, height });
      await app.getByTestId("conectar-mi-ia").click();
      const guia = app.getByTestId("guia-conectar-ia");
      await guia.getByTestId("guia-proveedor-gemini").click();
      for (let i = 0; i < 2; i++) await guia.getByTestId("guia-siguiente").click();
      expect(await sinDesplazamiento(app)).toBe(true);
      // Teclado abierto: la pantalla se achica y el botón «Guardar» (en el pie) sigue dentro de ella.
      await app.setViewportSize({ width, height: Math.round(height * 0.45) });
      await guia.getByTestId("guia-llave").focus();
      await expect(guia.getByTestId("guia-guardar")).toBeInViewport();
      const caja = await guia.boundingBox();
      expect(caja!.y).toBeGreaterThanOrEqual(0);
      await app.setViewportSize({ width, height });
      await app.getByRole("button", { name: "Cerrar" }).click();
      await expect(guia).toHaveCount(0);
    }
  });
});

test.describe("Conecta tu IA (otros cargos)", () => {
  test.use({ rol: "gerente" });

  test("el gerente no ve la guía ni las llaves, aunque pida la dirección que la abre", async ({ app }) => {
    await abrir(app, "/agente-ia?pestana=proveedores&guia=1");
    await expect(app.getByRole("heading", { name: "Redzy", exact: true, level: 1 })).toBeVisible();
    await expect(app.getByTestId("conecta-tu-ia")).toHaveCount(0);
    await expect(app.getByTestId("guia-conectar-ia")).toHaveCount(0);
    await expect(app.getByRole("tab", { name: "Proveedores" })).toHaveCount(0);
  });
});

test.describe("Conecta tu IA (asesor)", () => {
  test.use({ rol: "asesor" });

  test("el asesor tampoco: solo ve el entrenamiento", async ({ app }) => {
    await abrir(app, "/agente-ia?pestana=proveedores&guia=1");
    await expect(app.getByTestId("conecta-tu-ia")).toHaveCount(0);
    await expect(app.getByTestId("guia-conectar-ia")).toHaveCount(0);
  });
});
