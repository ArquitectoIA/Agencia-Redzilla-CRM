import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Pestaña «Proveedores» del agente: una cadena de modelos por rol (atención al cliente y trabajo interno; gratuitos por
 * defecto), su orden, las llaves propias, el aviso de privacidad de los gratuitos y el botón de probar. El servidor se
 * simula; las reglas reales se prueban en el backend.
 */
const catalogo = [
  { provider: "groq", label: "Groq", free: true, mayUseData: false, models: ["llama-3.3-70b-versatile"] },
  { provider: "gemini", label: "Google Gemini", free: true, mayUseData: true, models: ["gemini-2.0-flash"] },
  { provider: "openrouter", label: "OpenRouter (modelos gratuitos)", free: true, mayUseData: true, models: ["nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemma-4-31b-it:free"] },
  { provider: "openai", label: "OpenAI", free: false, mayUseData: false, models: [] },
  { provider: "anthropic", label: "Anthropic (Claude)", free: false, mayUseData: false, models: ["claude-sonnet-5-5"] },
];
type Paso = { id: string | null; position: number; provider: string; model: string; hasOwnKey: boolean; keyMask: string | null; free: boolean; mayUseData: boolean };
const paso = (position: number, provider: string, model: string, extra: Partial<Paso> = {}): Paso => {
  const info = catalogo.find((c) => c.provider === provider);
  return { id: null, position, provider, model, hasOwnKey: false, keyMask: null, free: info?.free ?? false, mayUseData: info?.mayUseData ?? false, ...extra };
};
const porDefecto = () => [paso(0, "groq", "llama-3.3-70b-versatile"), paso(1, "gemini", "gemini-2.0-flash"), paso(2, "openrouter", "nvidia/nemotron-3-ultra-550b-a55b:free")];
const vista = (chain: Paso[], extra: Record<string, unknown> = {}) => ({ role: "ATENCION", usesAttentionChain: false, isDefault: chain.every((c) => c.id === null), usingTestAi: false, noAiAvailable: false, chain, catalog: catalogo, ...extra });
const internaUsaAtencion = () => ({ role: "INTERNO", usesAttentionChain: true, isDefault: false, usingTestAi: false, noAiAvailable: false, chain: [], catalog: catalogo });

/** «Avanzado» llega cerrado: la cadena técnica se ve al abrirlo. */
const abrirAvanzado = (app: Page) => app.getByTestId("avanzado-proveedores").locator("summary").click();

const RUTA = /\/api\/ai\/providers(\?.*)?$/;
const rolDe = (url: string) => new URL(url).searchParams.get("role") ?? "ATENCION";

test.describe("Proveedores de IA (dueño)", () => {
  test.use({ rol: "propietario" });

  test("muestra dos secciones, una por rol, cada una con su explicación", async ({ app }) => {
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(porDefecto()) }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const atencion = app.getByTestId("proveedores-atencion");
    const interno = app.getByTestId("proveedores-interno");
    await expect(atencion).toContainText("Atención al cliente");
    await expect(atencion).toContainText("habla con tus clientes");
    await expect(interno).toContainText("Trabajo interno");
    await expect(interno).toContainText("nunca habla con clientes");
  });

  test("la cadena de atención sale en orden, con el aviso de datos solo donde corresponde", async ({ app }) => {
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(porDefecto()) }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const tarjeta = app.getByTestId("proveedores-atencion");
    await expect(tarjeta.getByTestId("paso-proveedor-0")).toContainText("Groq");
    await expect(tarjeta.getByTestId("paso-proveedor-1")).toContainText("Google Gemini");
    await expect(tarjeta.getByTestId("paso-proveedor-2")).toContainText("OpenRouter");
    await expect(tarjeta.getByTestId("paso-proveedor-0").getByText("Gratuito", { exact: true })).toBeVisible();
    await expect(tarjeta.getByTestId("paso-proveedor-0").getByTestId("aviso-datos")).toHaveCount(0);
    await expect(tarjeta.getByTestId("paso-proveedor-1").getByTestId("aviso-datos")).toContainText("puede usar");
    await expect(tarjeta.getByTestId("paso-proveedor-2").getByTestId("aviso-datos")).toBeVisible();
  });

  test("los modelos sugeridos de OpenRouter salen de la lista viva e incluyen Nemotron", async ({ app }) => {
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(porDefecto()) }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    await expect(app.getByTestId("proveedores-atencion").getByTestId("paso-proveedor-0")).toBeVisible();
    const opciones = await app.locator("datalist option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    expect(opciones).toEqual(expect.arrayContaining(["nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemma-4-31b-it:free"]));
  });

  test("el trabajo interno sin cadena propia dice que usa la de atención y permite crear una propia", async ({ app }) => {
    let enviado: { url: string; chain: Record<string, unknown>[] } | null = null;
    await app.route(RUTA, async (route) => {
      if (route.request().method() === "PUT") {
        enviado = { url: route.request().url(), ...route.request().postDataJSON() };
        return route.fulfill({ json: { ...vista([paso(0, "gemini", "gemini-2.0-flash", { id: "z" })]), role: "INTERNO" } });
      }
      return route.fulfill({ json: rolDe(route.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(porDefecto()) });
    });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const interno = app.getByTestId("proveedores-interno");
    await expect(interno.getByTestId("usa-cadena-de-atencion")).toContainText("misma cadena");
    await expect(interno.getByTestId("paso-proveedor-0")).toHaveCount(0);
    await interno.getByRole("button", { name: "Crear una cadena propia" }).click();
    await expect(interno.getByTestId("paso-proveedor-0")).toBeVisible();
    await interno.getByTestId("guardar-proveedores").click();
    await expect.poll(() => enviado).not.toBeNull();
    expect(enviado!.url).toContain("role=INTERNO");
    expect(enviado!.chain).toHaveLength(1);
  });

  test("con cadena propia el trabajo interno puede volver a usar la de atención (envía la cadena vacía)", async ({ app }) => {
    let enviado: { url: string; chain: unknown[] } | null = null;
    await app.route(RUTA, async (route) => {
      if (route.request().method() === "PUT") {
        enviado = { url: route.request().url(), ...route.request().postDataJSON() };
        return route.fulfill({ json: internaUsaAtencion() });
      }
      return route.fulfill({ json: rolDe(route.request().url()) === "INTERNO" ? { ...vista([paso(0, "gemini", "gemini-2.0-flash", { id: "z" })]), role: "INTERNO" } : vista(porDefecto()) });
    });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    let aviso = "";
    app.once("dialog", (d) => {
      aviso = d.message();
      void d.accept();
    });
    await app.getByTestId("proveedores-interno").getByRole("button", { name: "Usar la cadena de atención al cliente" }).click();
    await expect.poll(() => enviado).not.toBeNull();
    expect(aviso).toContain("llaves guardadas");
    expect(enviado!.url).toContain("role=INTERNO");
    expect(enviado!.chain).toEqual([]);
  });

  test("si la IA es de prueba lo dice claro", async ({ app }) => {
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? { ...internaUsaAtencion(), usingTestAi: true } : vista([paso(0, "mock", "mock-small", { free: false })], { usingTestAi: true }) }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    await expect(app.getByTestId("proveedores-atencion").getByTestId("ia-de-prueba")).toContainText("IA de prueba");
  });

  test("sin IA disponible la cuenta lo dice completo, también en celular", async ({ app }) => {
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? { ...internaUsaAtencion(), noAiAvailable: true } : vista([], { noAiAvailable: true, isDefault: true }) }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const aviso = app.getByTestId("proveedores-atencion").getByTestId("sin-ia-disponible");
    await expect(aviso).toContainText("No hay IA disponible");
    await expect(app.getByTestId("proveedores-atencion").getByTestId("ia-de-prueba")).toHaveCount(0);
    for (const [width, height] of [[375, 812], [1366, 768]]) {
      await app.setViewportSize({ width, height });
      await expect(aviso).toBeVisible();
      expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    // En celular todo botón de la tarjeta mide al menos 44 px (estándar táctil).
    await app.setViewportSize({ width: 375, height: 812 });
    const chicos = await app.getByTestId("proveedores-atencion").locator("button, a").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map((e) => e.textContent?.trim() || e.getAttribute("aria-label")));
    expect(chicos).toEqual([]);
  });

  test("subir un paso cambia el orden y «Guardar» envía la cadena de atención en ese orden, sin llaves que no se tocaron", async ({ app }) => {
    let enviado: { url: string; chain: Record<string, unknown>[] } | null = null;
    await app.route(RUTA, async (route) => {
      if (route.request().method() === "PUT") {
        enviado = { url: route.request().url(), ...route.request().postDataJSON() };
        return route.fulfill({ json: vista(porDefecto()) });
      }
      if (rolDe(route.request().url()) === "INTERNO") return route.fulfill({ json: internaUsaAtencion() });
      return route.fulfill({ json: vista([paso(0, "groq", "llama-3.3-70b-versatile", { id: "a" }), paso(1, "gemini", "gemini-2.0-flash", { id: "b", hasOwnKey: true, keyMask: "••••1234", free: false, mayUseData: false })]) });
    });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const tarjeta = app.getByTestId("proveedores-atencion");
    await tarjeta.getByTestId("paso-proveedor-1").getByRole("button", { name: "Subir" }).click();
    await expect(tarjeta.getByTestId("paso-proveedor-0")).toContainText("Google Gemini");
    await tarjeta.getByTestId("guardar-proveedores").click();
    await expect.poll(() => enviado).not.toBeNull();
    expect(enviado!.url).toContain("role=ATENCION");
    expect(enviado!.chain.map((c) => [c.id, c.provider])).toEqual([["b", "gemini"], ["a", "groq"]]);
    expect(enviado!.chain.every((c) => !("apiKey" in c))).toBe(true);
  });

  test("pegar una llave propia la envía; mostrarla guardada solo enseña los últimos cuatro", async ({ app }) => {
    let enviado: { chain: Record<string, unknown>[] } | null = null;
    await app.route(RUTA, async (route) => {
      if (route.request().method() === "PUT") {
        enviado = route.request().postDataJSON();
        return route.fulfill({ json: vista(porDefecto()) });
      }
      if (rolDe(route.request().url()) === "INTERNO") return route.fulfill({ json: internaUsaAtencion() });
      return route.fulfill({ json: vista([paso(0, "groq", "llama-3.3-70b-versatile", { id: "a", hasOwnKey: true, keyMask: "••••9876", free: false })]) });
    });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const tarjeta = app.getByTestId("proveedores-atencion");
    await expect(tarjeta.getByTestId("paso-proveedor-0")).toContainText("••••9876");
    await tarjeta.getByTestId("paso-proveedor-0").getByLabel("Llave propia").fill("gsk_nueva_llave_123456");
    await tarjeta.getByTestId("guardar-proveedores").click();
    await expect.poll(() => enviado).not.toBeNull();
    expect(enviado!.chain[0]).toMatchObject({ id: "a", provider: "groq", apiKey: "gsk_nueva_llave_123456" });
  });

  test("se puede agregar y quitar pasos, con un máximo de 3 y un mínimo de 1", async ({ app }) => {
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(porDefecto()) }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const tarjeta = app.getByTestId("proveedores-atencion");
    const agregar = tarjeta.getByRole("button", { name: "Agregar proveedor" });
    // La cadena por defecto ya tiene tres: es el máximo.
    await expect(tarjeta.getByTestId("paso-proveedor-2")).toBeVisible();
    await expect(agregar).toBeDisabled();
    await expect(tarjeta.getByTestId("maximo-proveedores")).toHaveText("Máximo 3 proveedores.");
    for (let i = 0; i < 2; i++) await tarjeta.getByTestId("paso-proveedor-0").getByRole("button", { name: "Quitar" }).click();
    await expect(tarjeta.getByTestId("paso-proveedor-1")).toHaveCount(0);
    await expect(tarjeta.getByTestId("paso-proveedor-0").getByRole("button", { name: "Quitar" })).toBeDisabled();
    await agregar.click();
    await expect(tarjeta.getByTestId("paso-proveedor-1")).toBeVisible();
  });

  test("una cuenta con más de tres pasos guardados lo ve y no puede guardar hasta quitar los que sobran", async ({ app }) => {
    const cinco = [0, 1, 2, 3, 4].map((i) => paso(i, "groq", "llama-3.3-70b-versatile", { id: `p${i}` }));
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(cinco) }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const tarjeta = app.getByTestId("proveedores-atencion");
    await expect(tarjeta.getByTestId("maximo-proveedores")).toContainText("quita 2 para guardar");
    await expect(tarjeta.getByTestId("guardar-proveedores")).toBeDisabled();
    await tarjeta.getByTestId("paso-proveedor-4").getByRole("button", { name: "Quitar" }).click();
    await tarjeta.getByTestId("paso-proveedor-3").getByRole("button", { name: "Quitar" }).click();
    await expect(tarjeta.getByTestId("guardar-proveedores")).toBeEnabled();
  });

  test("«Probar» muestra si el proveedor responde y en cuánto tiempo, o el motivo si falla", async ({ app }) => {
    await app.route(RUTA, (r) => r.fulfill({ json: rolDe(r.request().url()) === "INTERNO" ? internaUsaAtencion() : vista(porDefecto()) }));
    let n = 0;
    await app.route("**/api/ai/providers/test", (r) => r.fulfill({ json: n++ === 0 ? { ok: true, ms: 412 } : { ok: false, ms: 80, error: "Llave inválida" } }));
    await abrir(app, "/agente-ia?pestana=proveedores");
    await abrirAvanzado(app);
    const tarjeta = app.getByTestId("proveedores-atencion");
    await tarjeta.getByTestId("paso-proveedor-0").getByRole("button", { name: "Probar" }).click();
    await expect(tarjeta.getByTestId("resultado-prueba-0")).toContainText("Responde");
    await expect(tarjeta.getByTestId("resultado-prueba-0")).toContainText("412");
    await tarjeta.getByTestId("paso-proveedor-1").getByRole("button", { name: "Probar" }).click();
    await expect(tarjeta.getByTestId("resultado-prueba-1")).toContainText("Llave inválida");
  });
});

test.describe("Proveedores de IA (gerente)", () => {
  test.use({ rol: "gerente" });

  test("el gerente no ve la pestaña de proveedores ni sus llaves, aunque abra la dirección", async ({ app }) => {
    await abrir(app, "/agente-ia?pestana=proveedores");
    await expect(app.getByRole("heading", { name: "Redzy", exact: true })).toBeVisible();
    await expect(app.getByRole("tab", { name: "Tu IA" })).toHaveCount(0);
    await expect(app.getByTestId("proveedores-atencion")).toHaveCount(0);
    await expect(app.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
  });
});
