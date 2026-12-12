import { abrir, expect, test } from "./fixtures";

/**
 * La sección «Agente de IA» ordenada en pestañas, con los dos roles claros: la IA que atiende al cliente (chatbot) y la que
 * trabaja por dentro. Cada pestaña muestra una sola cosa. El servidor es el de pruebas; aquí se mira la organización.
 */
const PESTANAS = ["Resumen", "Atención al cliente", "Trabajo interno y aprendizaje", "Proveedores", "Consumo y límites"];

test.describe("Agente de IA en pestañas (dueño)", () => {
  test.use({ rol: "propietario" });

  test("muestra las cinco pestañas en orden y abre en «Resumen»", async ({ app }) => {
    await abrir(app, "/agente-ia");
    const pestanas = app.getByRole("tablist", { name: "Secciones del agente de IA" }).getByRole("tab");
    await expect(pestanas).toHaveText(PESTANAS);
    await expect(app.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
  });

  test("el resumen explica los dos roles con una línea cada uno", async ({ app }) => {
    await abrir(app, "/agente-ia");
    const atencion = app.getByTestId("rol-atencion");
    const interno = app.getByTestId("rol-interno");
    await expect(atencion).toContainText("Atención al cliente");
    await expect(atencion).toContainText("habla con tus clientes");
    await expect(interno).toContainText("Trabajo interno");
    await expect(interno).toContainText("nunca habla con clientes");
    await expect(interno).toContainText("aprende");
  });

  test("cada pestaña muestra lo suyo y no lo de las demás", async ({ app }) => {
    await abrir(app, "/agente-ia");
    await app.getByRole("tab", { name: "Atención al cliente" }).click();
    await expect(app.getByRole("heading", { name: "Instrucciones y conocimiento" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Precalificación" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Probar el agente" })).toBeVisible();
    await expect(app.getByTestId("proveedores-atencion")).toHaveCount(0);
    await expect(app.getByTestId("entrenamiento")).toHaveCount(0);

    await app.getByRole("tab", { name: "Trabajo interno y aprendizaje" }).click();
    await expect(app.getByTestId("entrenamiento")).toBeVisible();
    await expect(app.getByTestId("aprendizaje-interno")).toContainText("lee todas las conversaciones");
    await expect(app.getByRole("heading", { name: "Instrucciones y conocimiento" })).toHaveCount(0);

    await app.getByRole("tab", { name: "Consumo y límites" }).click();
    await expect(app.getByRole("heading", { name: "Control de gasto" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Consumo del mes" })).toBeVisible();
    await expect(app.getByTestId("entrenamiento")).toHaveCount(0);
  });

  test("la pestaña queda en la dirección y abrir esa dirección la muestra directamente", async ({ app }) => {
    await abrir(app, "/agente-ia");
    await app.getByRole("tab", { name: "Consumo y límites" }).click();
    await expect(app).toHaveURL(/pestana=consumo/);
    await abrir(app, "/agente-ia?pestana=atencion");
    await expect(app.getByRole("tab", { name: "Atención al cliente" })).toHaveAttribute("aria-selected", "true");
    await expect(app.getByRole("heading", { name: "Instrucciones y conocimiento" })).toBeVisible();
  });

  test("una pestaña desconocida cae en «Resumen»", async ({ app }) => {
    await abrir(app, "/agente-ia?pestana=inventada");
    await expect(app.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
  });

  test("«Guardar cambios» sigue en el encabezado y se activa al editar en cualquier pestaña", async ({ app }) => {
    await abrir(app, "/agente-ia?pestana=atencion");
    const guardar = app.getByRole("button", { name: "Guardar cambios" });
    await expect(guardar).toBeDisabled();
    await app.getByPlaceholder("Cercano, profesional, tutea…").fill("Cercano y claro");
    await expect(guardar).toBeEnabled();
    await app.getByRole("tab", { name: "Consumo y límites" }).click();
    await expect(guardar).toBeEnabled();
  });
});

test.describe("Agente de IA en pestañas (gerente y asesor)", () => {
  test.describe("gerente", () => {
    test.use({ rol: "gerente" });

    test("ve las pestañas menos «Proveedores»", async ({ app }) => {
      await abrir(app, "/agente-ia");
      await expect(app.getByRole("tablist", { name: "Secciones del agente de IA" }).getByRole("tab")).toHaveText(PESTANAS.filter((p) => p !== "Proveedores"));
    });
  });

  test.describe("asesor", () => {
    test.use({ rol: "asesor" });

    test("ve solo el entrenamiento, sin pestañas", async ({ app }) => {
      await abrir(app, "/agente-ia");
      await expect(app.getByTestId("entrenamiento")).toBeVisible();
      await expect(app.getByRole("tablist", { name: "Secciones del agente de IA" })).toHaveCount(0);
    });
  });
});
