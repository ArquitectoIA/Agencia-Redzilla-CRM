import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * G1 · Informes básicos: un solo tablero con chats atendidos, ventas, dónde se pierde la venta, quién atiende bien y
 * «Lo que hicieron la IA y Redzy». Periodo: hoy, 7 días, 30 días. Costos como porcentaje del plan, nunca en dólares.
 * Se prueba en celular (375 px) y en computador (1366 px), y con todos los anchos del proyecto.
 */
const esCelular = (ancho?: number) => (ancho ?? 0) < 768;
const respuestaDe = (periodo: string) => (r: { url(): string }) => r.url().includes("/analytics/overview") && r.url().includes(`period=${periodo}`);

test.describe("Informes · gerente", () => {
  test("un solo tablero: cuatro cifras, embudo, equipo, bloque de la IA y Redzy, sin tablas ni dólares", async ({ app }, info) => {
    await abrir(app, "/informes");
    await expect(app.getByRole("heading", { name: "Informes", level: 1 })).toBeVisible();

    const cifras = app.getByTestId("cifras");
    for (const nombre of ["Chats atendidos", "Ventas", "Tiempo de respuesta", "Resueltos por la IA"]) await expect(cifras.getByText(nombre, { exact: true })).toBeVisible();

    await expect(app.getByText("¿Dónde se pierde la venta?")).toBeVisible();
    await expect(app.getByText("¿Quién atiende bien?")).toBeVisible();
    await expect(app.getByTestId("tarjeta-asesor").first()).toBeVisible();

    const bloque = app.getByTestId("bloque-ia-redzy");
    await expect(bloque.getByText("Lo que hicieron la IA y Redzy")).toBeVisible();
    await expect(bloque.getByText("Chats resueltos sin humano")).toBeVisible();
    // D2 aún no existe: el bloque de Redzy avisa y no inventa una cifra.
    await expect(bloque.getByText("Tareas hechas por Redzy")).toBeVisible();
    await expect(app.getByTestId("tareas-redzy-pronto")).toBeVisible();
    await expect(app.getByTestId("uso-ia")).toContainText(/%|propia IA/);

    // Sin tablas anchas ni dólares ni tokens.
    await expect(app.locator("table:visible")).toHaveCount(0);
    const texto = await app.locator("main").innerText();
    expect(texto).not.toMatch(/US\$|USD|tokens/i);

    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/g1-informes/${info.project.name}-tablero.png`, fullPage: true });
  });

  test("las tarjetas van en una columna en celular y en rejilla en computador", async ({ app }) => {
    await abrir(app, "/informes");
    const cifras = app.getByTestId("cifras").locator("> *");
    await expect(cifras.first()).toBeVisible();
    const cajas = await cifras.evaluateAll((els) => els.map((e) => ({ x: Math.round(e.getBoundingClientRect().left), w: Math.round(e.getBoundingClientRect().width) })));
    const ancho = app.viewportSize()?.width ?? 0;
    if (esCelular(ancho)) {
      expect(new Set(cajas.map((c) => c.x)).size).toBe(1);
      for (const c of cajas) expect(c.w).toBeLessThanOrEqual(ancho);
    } else {
      expect(new Set(cajas.map((c) => c.x)).size).toBeGreaterThan(1);
    }
  });

  test("el selector de periodo tiene hoy, 7 y 30 días, botones de 44 px, y pide el periodo correcto al servidor", async ({ app }) => {
    await abrir(app, "/informes");
    const grupo = app.getByRole("group", { name: "Periodo" });
    for (const nombre of ["Hoy", "7 días", "30 días"]) {
      const boton = grupo.getByRole("button", { name: nombre, exact: true });
      await expect(boton).toBeVisible();
      expect((await boton.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await expect(grupo.getByRole("button", { name: "30 días", exact: true })).toHaveAttribute("aria-pressed", "true");

    const hoy = app.waitForResponse(respuestaDe("today"));
    const inicio = Date.now();
    await grupo.getByRole("button", { name: "Hoy", exact: true }).click();
    await expect(grupo.getByRole("button", { name: "Hoy", exact: true })).toHaveAttribute("aria-pressed", "true");
    // Respuesta visible en menos de 400 ms (regla 14): el botón cambia al instante, sin esperar al servidor.
    expect(Date.now() - inicio).toBeLessThan(400);
    expect((await hoy).ok()).toBe(true);

    const siete = app.waitForResponse(respuestaDe("7d"));
    await grupo.getByRole("button", { name: "7 días", exact: true }).click();
    expect((await siete).ok()).toBe(true);
    await expect(app.getByTestId("uso-ia")).toContainText(/7 días|propia IA/);
  });

  test("«Más detalle» trae el volumen diario y las fuentes, plegados debajo de lo básico", async ({ app }) => {
    await abrir(app, "/informes");
    const detalle = app.getByTestId("mas-detalle");
    await expect(detalle).toBeVisible();
    expect(await detalle.getAttribute("open")).toBeNull();
    await detalle.getByText("Más detalle: volumen diario y fuentes").click();
    await expect(detalle.getByRole("heading", { name: "Volumen diario" })).toBeVisible();
    await expect(detalle.getByRole("heading", { name: "¿Qué fuente trae conversaciones?" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("los botones táctiles miden al menos 44 px en celular", async ({ app }) => {
    test.skip(!esCelular(app.viewportSize()?.width), "Solo celular.");
    await abrir(app, "/informes");
    await expect(app.getByTestId("cifras")).toBeVisible();
    const resumen = app.getByTestId("mas-detalle").locator("summary");
    expect((await resumen.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    const csv = app.getByRole("button", { name: "CSV" });
    if (await csv.count()) expect((await csv.first().boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});

test.describe("Informes · asesor", () => {
  test.use({ rol: "asesor" });

  test("el asesor abre Informes y el servidor le da solo lo suyo: sin bloque de IA ni Redzy", async ({ app }) => {
    const respuesta = app.waitForResponse((r) => r.url().includes("/analytics/overview"));
    await abrir(app, "/informes");
    const o = await (await respuesta).json();
    expect(o.ai).toBeNull();
    expect(o.redzy).toBeNull();
    await expect(app.getByRole("heading", { name: "Informes", level: 1 })).toBeVisible();
    await expect(app.getByTestId("cifras")).toBeVisible();
    await expect(app.getByTestId("bloque-ia-redzy")).toHaveCount(0);
    // Solo se ve a sí mismo en «¿Quién atiende bien?».
    await expect(app.getByTestId("tarjeta-asesor")).toHaveCount(1);
  });
});

test.describe("Inicio sin dólares", () => {
  test("el bloque de Redzy del inicio muestra el porcentaje de la IA incluida, no dólares", async ({ app }) => {
    await abrir(app, "/inicio");
    await expect(app.getByText("IA incluida usada")).toBeVisible();
    const texto = await app.locator("main").innerText();
    expect(texto).not.toMatch(/US\$|USD/);
  });
});
