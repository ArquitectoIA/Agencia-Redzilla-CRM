import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * U6 · Pantalla de IA en lenguaje simple. Con «IA incluida» el consumo es un porcentaje del día; con «Mi propia IA» no hay
 * tope de Redzy; los dólares, los tokens, los modelos y los proveedores quedan en «Avanzado», que se pliega y se abre
 * en la misma pantalla (también a 375 px). El servidor se simula; el porcentaje real se prueba en el backend.
 */
const catalogo = [
  { provider: "groq", label: "Groq", free: true, mayUseData: false, models: ["llama-3.3-70b-versatile"] },
  { provider: "gemini", label: "Google Gemini", free: true, mayUseData: true, models: ["gemini-2.0-flash"] },
];
const paso = (i: number, provider: string, model: string, extra: Record<string, unknown> = {}) => ({ id: null, position: i, provider, model, hasOwnKey: false, keyMask: null, free: true, mayUseData: false, ...extra });
const vista = (chain: ReturnType<typeof paso>[]) => ({ role: "ATENCION", usesAttentionChain: false, isDefault: chain.every((c) => c.id === null), usingTestAi: false, noAiAvailable: false, chain, catalog: catalogo });
const incluida = () => vista([paso(0, "groq", "llama-3.3-70b-versatile")]);
const propia = () => vista([paso(0, "gemini", "gemini-2.0-flash", { id: "k1", hasOwnKey: true, keyMask: "••••abcd" })]);
const uso = { totals: { costUsd: 1.23, calls: 40, inputTokens: 90000, outputTokens: 12000, cachedTokens: 0, fallbackCalls: 2, failedCalls: 0 }, byModel: [{ provider: "groq", model: "llama-3.3-70b-versatile", costUsd: 0, calls: 40, inputTokens: 90000, outputTokens: 12000 }], byTask: [{ task: "REPLY", costUsd: 1.23, calls: 40 }], byAccount: [], byConversation: [], daily: [] };

async function simular(app: Page, { motor, percent, tope = null }: { motor: "incluida" | "propia"; percent: number; tope?: number | null }) {
  await app.route(/\/api\/ai\/providers(\?.*)?$/, (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get("role") === "INTERNO" ? { ...vista([]), role: "INTERNO", usesAttentionChain: true } : motor === "propia" ? propia() : incluida() }));
  await app.route("**/api/ai/daily-use", (r) => r.fulfill({ json: { callsToday: Math.round(percent * 3), dailyCap: 300, percent, ownKeys: motor === "propia" } }));
  await app.route(/\/api\/ai\/usage(\?.*)?$/, (r) => r.fulfill({ json: uso }));
  await app.route(/\/api\/ai\/config$/, async (r) => {
    if (r.request().method() !== "GET") return r.fallback();
    const res = await r.fetch();
    return r.fulfill({ response: res, json: { ...(await res.json()), monthlyBudgetUsd: tope, monthSpendUsd: tope ? 3.5 : 0 } });
  });
}

/** Lo técnico que no debe verse a la primera: dólares, tokens, proveedores y modelos. */
async function sinTecnicismos(app: Page) {
  const texto = (await app.locator("main").innerText()).replace(/\s+/g, " ");
  for (const t of ["USD", "Tokens", "tokens", "llama-3.3", "Tope mensual"]) expect(texto, `«${t}» visible sin abrir «Avanzado»`).not.toContain(t);
  expect(texto).not.toMatch(/\$\s?\d/);
}

test.describe("Pantalla de IA en lenguaje simple (dueño)", () => {
  test.use({ rol: "propietario" });

  test("IA incluida: el consumo es un porcentaje del día, sin dólares ni tokens", async ({ app }) => {
    await simular(app, { motor: "incluida", percent: 40, tope: 50 });
    await abrir(app, "/agente-ia?pestana=consumo");
    await expect(app.getByTestId("consumo-porcentaje-texto")).toHaveText("Usaste 40 % de tu IA de hoy");
    await expect(app.getByRole("progressbar", { name: "Uso de la IA de hoy" })).toHaveAttribute("aria-valuenow", "40");
    await sinTecnicismos(app);
  });

  test("al llegar al 100 % se explica qué pasa y cómo seguir", async ({ app }) => {
    await simular(app, { motor: "incluida", percent: 100 });
    await abrir(app, "/agente-ia?pestana=consumo");
    await expect(app.getByTestId("consumo-ia")).toContainText("Llegaste al tope de hoy");
    await expect(app.getByTestId("consumo-ia")).toContainText("Conecta tu propia IA");
  });

  test("el Resumen también muestra el porcentaje y nada en dólares", async ({ app }) => {
    await simular(app, { motor: "incluida", percent: 25, tope: 50 });
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("consumo-porcentaje-texto")).toHaveText("Usaste 25 % de tu IA de hoy");
    await sinTecnicismos(app);
  });


  test("Mi propia IA: sin barra, dice que Redzy no pone tope", async ({ app }) => {
    await simular(app, { motor: "propia", percent: 0 });
    await abrir(app, "/agente-ia?pestana=consumo");
    await expect(app.getByTestId("consumo-sin-tope")).toContainText("Sin tope de Redzy");
    await expect(app.getByRole("progressbar")).toHaveCount(0);
    await expect(app.getByTestId("consumo-respaldo")).toHaveCount(0);
    await sinTecnicismos(app);
  });

  test("Mi propia IA: si la IA incluida respondió de respaldo, se avisa sin dólares", async ({ app }) => {
    await simular(app, { motor: "propia", percent: 10 });
    await abrir(app, "/agente-ia?pestana=consumo");
    await expect(app.getByTestId("consumo-respaldo")).toContainText("respondió 30 veces de respaldo");
  });

  test("«Avanzado» del consumo guarda el tope en dólares y los modelos; viene cerrado y se abre en la misma pantalla", async ({ app }) => {
    await simular(app, { motor: "incluida", percent: 40, tope: 50 });
    await abrir(app, "/agente-ia?pestana=consumo");
    const avanzado = app.getByTestId("avanzado-consumo");
    await expect(avanzado).not.toHaveJSProperty("open", true);
    await expect(app.getByPlaceholder("Sin tope")).toBeHidden();
    await avanzado.locator("summary").click();
    await expect(app).toHaveURL(/pestana=consumo/);
    await expect(app.getByPlaceholder("Sin tope")).toHaveValue("50");
    await expect(avanzado).toContainText("llama-3.3-70b-versatile");
    await expect(avanzado).toContainText("Tokens");
    await expect(avanzado).toContainText("Gasto del mes");
  });

  test("el tope mensual en dólares ya fijado se conserva al guardar otro cambio", async ({ app }) => {
    await simular(app, { motor: "incluida", percent: 5, tope: 50 });
    let enviado: Record<string, unknown> | null = null;
    await app.route(/\/api\/ai\/config$/, (r) => {
      if (r.request().method() !== "PUT") return r.fallback();
      enviado = r.request().postDataJSON();
      return r.fulfill({ json: { monthlyBudgetUsd: 50 } });
    });
    await abrir(app, "/agente-ia?pestana=atencion");
    await app.getByPlaceholder("Cercano, profesional, tutea…").fill("Cercano");
    await app.getByRole("button", { name: "Guardar cambios" }).click();
    await expect.poll(() => enviado).not.toBeNull();
    expect(enviado).not.toHaveProperty("monthlyBudgetUsd");
  });

  test("«Tu IA»: la guía sencilla va primero y los proveedores y modelos quedan en «Avanzado»", async ({ app }) => {
    await simular(app, { motor: "incluida", percent: 10 });
    await abrir(app, "/agente-ia?pestana=proveedores");
    await expect(app.getByTestId("motor-incluida")).toContainText("IA incluida");
    await expect(app.getByTestId("motor-propia")).toContainText("Mi propia IA");
    await expect(app.getByTestId("proveedores-atencion")).toBeHidden();
    await app.getByTestId("avanzado-proveedores").locator("summary").click();
    await expect(app.getByTestId("proveedores-atencion")).toBeVisible();
    await expect(app.getByTestId("proveedores-interno")).toBeVisible();
  });
});

test.describe("En celular (375 px y demás)", () => {
  test.use({ rol: "propietario" });

  test("no se desplaza de lado, «Avanzado» se despliega en la misma pantalla y se toca con 44 px", async ({ app }, info) => {
    test.skip(!info.project.name.startsWith("movil"), "solo en los proyectos de celular");
    await simular(app, { motor: "incluida", percent: 40, tope: 50 });
    for (const p of ["consumo", "proveedores", ""]) {
      await abrir(app, `/agente-ia${p ? `?pestana=${p}` : ""}`);
      const ancho = await app.evaluate(() => ({ doc: document.documentElement.scrollWidth, vista: window.innerWidth }));
      expect(ancho.doc, `la pestaña «${p || "resumen"}» se desplaza de lado`).toBeLessThanOrEqual(ancho.vista);
    }
    await abrir(app, "/agente-ia?pestana=consumo");
    const resumen = app.getByTestId("avanzado-consumo").locator("summary");
    expect((await resumen.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await resumen.click();
    await expect(app).toHaveURL(/pestana=consumo/);
    await expect(app.getByPlaceholder("Sin tope")).toBeVisible();
    const campo = await app.getByPlaceholder("Sin tope").evaluate((e) => (e as HTMLInputElement).inputMode);
    expect(campo).toBe("decimal");
    const ancho = await app.evaluate(() => ({ doc: document.documentElement.scrollWidth, vista: window.innerWidth }));
    expect(ancho.doc).toBeLessThanOrEqual(ancho.vista);
    await resumen.click();
    await expect(app.getByPlaceholder("Sin tope")).toBeHidden();
  });
});

test.describe("Gerente", () => {
  test.use({ rol: "gerente" });

  test("ve su consumo en porcentaje, pero no el apartado de proveedores", async ({ app }) => {
    await simular(app, { motor: "incluida", percent: 60 });
    await abrir(app, "/agente-ia?pestana=consumo");
    await expect(app.getByTestId("consumo-porcentaje-texto")).toHaveText("Usaste 60 % de tu IA de hoy");
    await expect(app.getByTestId("avanzado-proveedores")).toHaveCount(0);
  });
});
