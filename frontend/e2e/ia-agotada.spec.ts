import { abrir, expect, test } from "./fixtures";

/** D5 · IA de arranque: al agotarse el tope diario el chat queda con una persona y se ofrece «Conectar mi propia IA». */
test.describe("Aviso de IA agotada", () => {
  async function conChatSinIa(app: import("@playwright/test").Page, conNota: boolean, frase = "Redzy agotó su tope de hoy") {
    await abrir(app, "/bandeja?vista=todas");
    await app.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      await route.fulfill({ response: res, json: { ...json, aiState: "HANDED_OFF" } });
    });
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const res = await route.fetch();
      const json = (await res.json()) as unknown[];
      const nota = {
        id: "nota-ia-agotada",
        conversationId: "x",
        direction: "OUTBOUND",
        senderType: "AI",
        senderUserId: null,
        type: "NOTE",
        body: `🤝 Paso a asesor · Motivo: ${frase}`,
        mediaUrl: null,
        templateName: null,
        status: "SENT",
        error: null,
        aiModel: null,
        createdAt: new Date().toISOString(),
      };
      await route.fulfill({ response: res, json: conNota ? [...json, nota] : json });
    });
    await app.locator('a[href^="/bandeja/"]').first().click();
  }

  test("muestra el aviso con «Conectar mi propia IA» y lleva a la pantalla de la IA", async ({ app }, testInfo) => {
    await conChatSinIa(app, true);
    const aviso = app.getByTestId("aviso-ia-agotada");
    await expect(aviso).toBeVisible();
    await app.screenshot({ path: testInfo.outputPath("aviso-ia-agotada.png") });
    await expect(aviso).toContainText("agotó su tope de hoy");
    const boton = aviso.getByRole("link", { name: "Conectar mi propia IA" });
    const caja = await boton.boundingBox();
    expect(caja!.height).toBeGreaterThanOrEqual(44);
    // Nada se desplaza de lado y el aviso no se sale de la pantalla.
    const ancho = app.viewportSize()!.width;
    const aviso_caja = await aviso.boundingBox();
    expect(aviso_caja!.x + aviso_caja!.width).toBeLessThanOrEqual(ancho + 1);
    expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // La barra de escribir sigue a la vista debajo del aviso.
    await expect(app.getByPlaceholder(/Escribe un mensaje/)).toBeVisible();
    await boton.click();
    await expect(app).toHaveURL(/\/agente-ia/);
  });

  test("una nota guardada con la frase de antes sigue mostrando el aviso", async ({ app }) => {
    await conChatSinIa(app, true, "La IA de arranque agotó su tope de hoy");
    await expect(app.getByTestId("aviso-ia-agotada")).toContainText("Redzy agotó su tope de hoy");
  });

  test("sin la nota de tope agotado no aparece, aunque el chat esté con una persona", async ({ app }) => {
    await conChatSinIa(app, false);
    await expect(app.getByPlaceholder(/Escribe un mensaje/)).toBeVisible();
    await expect(app.getByTestId("aviso-ia-agotada")).toHaveCount(0);
  });
});
