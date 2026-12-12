import { abrir, expect, test } from "./fixtures";

/**
 * Tarjeta «Proveedores de IA» del agente: la cadena de modelos de la cuenta (gratuitos por defecto), su orden, las llaves
 * propias, el aviso de privacidad de los gratuitos y el botón de probar. El servidor se simula; las reglas reales se
 * prueban en el backend.
 */
const catalogo = [
  { provider: "groq", label: "Groq", free: true, mayUseData: false, models: ["llama-3.3-70b-versatile"] },
  { provider: "gemini", label: "Google Gemini", free: true, mayUseData: true, models: ["gemini-2.0-flash"] },
  { provider: "openrouter", label: "OpenRouter (modelos gratuitos)", free: true, mayUseData: true, models: ["meta-llama/llama-3.3-70b-instruct:free"] },
  { provider: "openai", label: "OpenAI", free: false, mayUseData: false, models: [] },
  { provider: "anthropic", label: "Anthropic (Claude)", free: false, mayUseData: false, models: ["claude-sonnet-5-5"] },
];
type Paso = { id: string | null; position: number; provider: string; model: string; hasOwnKey: boolean; keyMask: string | null; free: boolean; mayUseData: boolean };
const paso = (position: number, provider: string, model: string, extra: Partial<Paso> = {}): Paso => {
  const info = catalogo.find((c) => c.provider === provider);
  return { id: null, position, provider, model, hasOwnKey: false, keyMask: null, free: info?.free ?? false, mayUseData: info?.mayUseData ?? false, ...extra };
};
const porDefecto = () => [paso(0, "groq", "llama-3.3-70b-versatile"), paso(1, "gemini", "gemini-2.0-flash"), paso(2, "openrouter", "meta-llama/llama-3.3-70b-instruct:free")];
const vista = (chain: Paso[], extra: Record<string, unknown> = {}) => ({ isDefault: chain.every((c) => c.id === null), usingTestAi: false, chain, catalog: catalogo, ...extra });

test.describe("Proveedores de IA (dueño)", () => {
  test.use({ rol: "propietario" });

  test("muestra la cadena gratuita por defecto en orden, con el aviso de datos solo donde corresponde", async ({ app }) => {
    await app.route("**/api/ai/providers", (r) => r.fulfill({ json: vista(porDefecto()) }));
    await abrir(app, "/agente-ia");
    const tarjeta = app.getByTestId("proveedores");
    await expect(tarjeta).toBeVisible();
    await expect(app.getByTestId("paso-proveedor-0")).toContainText("Groq");
    await expect(app.getByTestId("paso-proveedor-1")).toContainText("Google Gemini");
    await expect(app.getByTestId("paso-proveedor-2")).toContainText("OpenRouter");
    await expect(app.getByTestId("paso-proveedor-0").getByText("Gratuito", { exact: true })).toBeVisible();
    await expect(app.getByTestId("paso-proveedor-0").getByTestId("aviso-datos")).toHaveCount(0);
    await expect(app.getByTestId("paso-proveedor-1").getByTestId("aviso-datos")).toContainText("puede usar");
    await expect(app.getByTestId("paso-proveedor-2").getByTestId("aviso-datos")).toBeVisible();
  });

  test("si la IA es de prueba lo dice claro", async ({ app }) => {
    await app.route("**/api/ai/providers", (r) => r.fulfill({ json: vista([paso(0, "mock", "mock-small", { free: false })], { usingTestAi: true }) }));
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("ia-de-prueba")).toContainText("IA de prueba");
  });

  test("subir un paso cambia el orden y «Guardar» envía la cadena en ese orden, sin llaves que no se tocaron", async ({ app }) => {
    let enviado: { chain: Record<string, unknown>[] } | null = null;
    await app.route("**/api/ai/providers", async (route) => {
      if (route.request().method() === "PUT") {
        enviado = route.request().postDataJSON();
        return route.fulfill({ json: vista(porDefecto()) });
      }
      return route.fulfill({ json: vista([paso(0, "groq", "llama-3.3-70b-versatile", { id: "a" }), paso(1, "gemini", "gemini-2.0-flash", { id: "b", hasOwnKey: true, keyMask: "••••1234", free: false, mayUseData: false })]) });
    });
    await abrir(app, "/agente-ia");
    await app.getByTestId("paso-proveedor-1").getByRole("button", { name: "Subir" }).click();
    await expect(app.getByTestId("paso-proveedor-0")).toContainText("Google Gemini");
    await app.getByTestId("guardar-proveedores").click();
    await expect.poll(() => enviado).not.toBeNull();
    expect(enviado!.chain.map((c) => [c.id, c.provider])).toEqual([["b", "gemini"], ["a", "groq"]]);
    expect(enviado!.chain.every((c) => !("apiKey" in c))).toBe(true);
  });

  test("pegar una llave propia la envía; mostrarla guardada solo enseña los últimos cuatro", async ({ app }) => {
    let enviado: { chain: Record<string, unknown>[] } | null = null;
    await app.route("**/api/ai/providers", async (route) => {
      if (route.request().method() === "PUT") {
        enviado = route.request().postDataJSON();
        return route.fulfill({ json: vista(porDefecto()) });
      }
      return route.fulfill({ json: vista([paso(0, "groq", "llama-3.3-70b-versatile", { id: "a", hasOwnKey: true, keyMask: "••••9876", free: false })]) });
    });
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("paso-proveedor-0")).toContainText("••••9876");
    await app.getByTestId("paso-proveedor-0").getByLabel("Llave propia").fill("gsk_nueva_llave_123456");
    await app.getByTestId("guardar-proveedores").click();
    await expect.poll(() => enviado).not.toBeNull();
    expect(enviado!.chain[0]).toMatchObject({ id: "a", provider: "groq", apiKey: "gsk_nueva_llave_123456" });
  });

  test("se puede agregar y quitar pasos, con un máximo de 5 y un mínimo de 1", async ({ app }) => {
    await app.route("**/api/ai/providers", (r) => r.fulfill({ json: vista(porDefecto()) }));
    await abrir(app, "/agente-ia");
    const agregar = app.getByRole("button", { name: "Agregar proveedor" });
    await agregar.click();
    await agregar.click();
    await expect(app.getByTestId("paso-proveedor-4")).toBeVisible();
    await expect(agregar).toBeDisabled();
    for (let i = 0; i < 4; i++) await app.getByTestId("paso-proveedor-0").getByRole("button", { name: "Quitar" }).click();
    await expect(app.getByTestId("paso-proveedor-1")).toHaveCount(0);
    await expect(app.getByTestId("paso-proveedor-0").getByRole("button", { name: "Quitar" })).toBeDisabled();
  });

  test("«Probar» muestra si el proveedor responde y en cuánto tiempo, o el motivo si falla", async ({ app }) => {
    await app.route("**/api/ai/providers", (r) => r.fulfill({ json: vista(porDefecto()) }));
    let n = 0;
    await app.route("**/api/ai/providers/test", (r) => r.fulfill({ json: n++ === 0 ? { ok: true, ms: 412 } : { ok: false, ms: 80, error: "Llave inválida" } }));
    await abrir(app, "/agente-ia");
    await app.getByTestId("paso-proveedor-0").getByRole("button", { name: "Probar" }).click();
    await expect(app.getByTestId("resultado-prueba-0")).toContainText("Responde");
    await expect(app.getByTestId("resultado-prueba-0")).toContainText("412");
    await app.getByTestId("paso-proveedor-1").getByRole("button", { name: "Probar" }).click();
    await expect(app.getByTestId("resultado-prueba-1")).toContainText("Llave inválida");
  });
});

test.describe("Proveedores de IA (gerente)", () => {
  test.use({ rol: "gerente" });

  test("el gerente no ve la tarjeta de proveedores ni sus llaves", async ({ app }) => {
    await abrir(app, "/agente-ia");
    await expect(app.getByRole("heading", { name: "Agente de IA" })).toBeVisible();
    await expect(app.getByTestId("proveedores")).toHaveCount(0);
  });
});
