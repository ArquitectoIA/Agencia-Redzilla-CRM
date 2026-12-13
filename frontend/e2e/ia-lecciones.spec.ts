import { abrir, expect, test } from "./fixtures";

/**
 * Tarjeta «Lecciones» del agente de IA (pestaña «Trabajo interno y aprendizaje») y la línea de mejora del
 * entrenamiento. El servidor se simula; el cálculo y los permisos reales se prueban en el backend.
 */
const leccion = (id: string, text: string, origin: "AUTO" | "CORRECTION" = "AUTO") => ({ id, text, origin, status: "PENDING", createdAt: "2026-12-12T10:00:00Z", activatedAt: null });
const base = () => ({
  pending: [leccion("p1", "Tutea siempre al cliente"), leccion("p2", "No prometas descuentos", "CORRECTION")],
  active: [{ ...leccion("a1", "Responde en una o dos frases"), status: "ACTIVE", activatedAt: "2026-12-10T10:00:00Z" }],
  disabled: [],
  capacity: { used: 1, max: 20, chars: 28, maxChars: 2000 },
});
const stats = (improvement?: unknown) => ({
  resolved: 40, hits: 30, accuracy: 0.75, ready: false, windowSize: 50,
  counts: { PENDING: 0, SENT_AS_IS: 30, EDITED: 0, UNUSED: 10, SUPERSEDED: 0 },
  trainingMode: false, enabled: true, autoReply: true, improvement,
});
const sinMejora = { before: null, after: null, needed: 20, activatedAt: null };

async function preparar(app: import("@playwright/test").Page, leccionesRes: ReturnType<typeof base>, mejora: unknown = sinMejora) {
  const llamadas: { metodo: string; url: string; cuerpo: unknown }[] = [];
  await app.route("**/api/ai/training", (r) => r.fulfill({ json: stats(mejora) }));
  await app.route(/\/api\/ai\/lessons(\/[a-z0-9]+|\/propose)?$/, async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fulfill({ json: leccionesRes });
    llamadas.push({ metodo: req.method(), url: req.url(), cuerpo: req.postDataJSON() });
    if (req.url().endsWith("/propose")) return route.fulfill({ json: { created: 2 } });
    return route.fulfill({ json: { ...leccion("p1", "x"), status: "ACTIVE" } });
  });
  return llamadas;
}

test.describe("Lecciones (dueño)", () => {
  test.use({ rol: "propietario" });

  test("muestra las lecciones por aprobar y las activas, con cuánto del tope se usa", async ({ app }) => {
    await preparar(app, base());
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    const tarjeta = app.getByTestId("lecciones");
    await expect(tarjeta.getByRole("heading", { name: "Lecciones" })).toBeVisible();
    await expect(tarjeta.getByTestId("leccion-pendiente")).toHaveCount(2);
    await expect(tarjeta.getByTestId("leccion-pendiente").first()).toContainText("Tutea siempre al cliente");
    await expect(tarjeta.getByTestId("leccion-pendiente").nth(1)).toContainText("corrección del equipo");
    await expect(tarjeta.getByTestId("leccion-activa")).toHaveCount(1);
    await expect(tarjeta).toContainText("1 de 20");
  });

  test("«Aprobar» envía la acción; «Editar» deja cambiar el texto antes de aprobar", async ({ app }) => {
    const llamadas = await preparar(app, base());
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    const primera = app.getByTestId("lecciones").getByTestId("leccion-pendiente").first();
    await primera.getByRole("button", { name: "Aprobar" }).click();
    await expect.poll(() => llamadas.length).toBe(1);
    expect(llamadas[0]).toMatchObject({ metodo: "PATCH", cuerpo: { action: "approve" } });
    expect(llamadas[0]!.url).toMatch(/\/ai\/lessons\/p1$/);

    const segunda = app.getByTestId("lecciones").getByTestId("leccion-pendiente").nth(1);
    await segunda.getByRole("button", { name: "Editar" }).click();
    await segunda.getByRole("textbox").fill("No prometas descuentos que no estén en la lista");
    await segunda.getByRole("button", { name: "Aprobar" }).click();
    await expect.poll(() => llamadas.length).toBe(2);
    expect(llamadas[1]).toMatchObject({ metodo: "PATCH", cuerpo: { action: "approve", text: "No prometas descuentos que no estén en la lista" } });
  });

  test("«Descartar» y «Desactivar» envían su acción", async ({ app }) => {
    const llamadas = await preparar(app, base());
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await app.getByTestId("lecciones").getByTestId("leccion-pendiente").first().getByRole("button", { name: "Descartar" }).click();
    await app.getByTestId("lecciones").getByTestId("leccion-activa").first().getByRole("button", { name: "Desactivar" }).click();
    await expect.poll(() => llamadas.length).toBe(2);
    expect(llamadas.map((l) => (l.cuerpo as { action: string }).action)).toEqual(["discard", "disable"]);
  });

  test("«Proponer lecciones ahora» pide a la IA y avisa cuántas salieron", async ({ app }) => {
    const llamadas = await preparar(app, base());
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await app.getByRole("button", { name: "Proponer lecciones ahora" }).click();
    await expect.poll(() => llamadas.length).toBe(1);
    expect(llamadas[0]).toMatchObject({ metodo: "POST" });
    expect(llamadas[0]!.url).toMatch(/\/propose$/);
    await expect(app.getByText(/2 lecciones nuevas/)).toBeVisible();
  });

  test("sin lecciones explica cómo se generan", async ({ app }) => {
    await preparar(app, { pending: [], active: [], disabled: [], capacity: { used: 0, max: 20, chars: 0, maxChars: 2000 } });
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("lecciones")).toContainText("Todavía no hay lecciones");
  });

  test("la mejora muestra el acierto de antes y de después, o dice que faltan datos", async ({ app }) => {
    await preparar(app, base(), { before: { resolved: 20, hits: 10, accuracy: 0.5 }, after: { resolved: 22, hits: 20, accuracy: 20 / 22 }, needed: 20, activatedAt: "2026-12-10T10:00:00Z" });
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("mejora")).toContainText("50 %");
    await expect(app.getByTestId("mejora")).toContainText("91 %");
  });

  test("sin datos suficientes la mejora lo dice", async ({ app }) => {
    await preparar(app, base());
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("mejora")).toContainText("todavía no hay datos suficientes");
  });
});

test.describe("Lecciones (gerente)", () => {
  test.use({ rol: "gerente" });

  test("ve las lecciones pero no puede aprobar, descartar ni proponer", async ({ app }) => {
    await preparar(app, base());
    await abrir(app, "/agente-ia?pestana=aprendizaje");
    await expect(app.getByTestId("lecciones").getByTestId("leccion-pendiente")).toHaveCount(2);
    await expect(app.getByRole("button", { name: "Aprobar" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Descartar" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Desactivar" })).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Proponer lecciones ahora" })).toHaveCount(0);
  });
});

test.describe("Lecciones (asesor)", () => {
  test.use({ rol: "asesor" });

  test("no ve la tarjeta de lecciones, solo el entrenamiento", async ({ app }) => {
    await preparar(app, base());
    await abrir(app, "/agente-ia");
    await expect(app.getByTestId("entrenamiento")).toBeVisible();
    await expect(app.getByTestId("lecciones")).toHaveCount(0);
  });
});
