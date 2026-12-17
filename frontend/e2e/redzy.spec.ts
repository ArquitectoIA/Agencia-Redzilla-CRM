import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * D1 · Asistente Redzy. Desde cualquier pantalla se le pide una tarea en una frase; muestra lo que hará y la ejecuta tras el «sí».
 * Se corre en los seis anchos: en celular Redzy está en la barra de abajo (puesto de Resumen) y su panel sube a pantalla completa.
 */
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;
const enCelular = (page: Page) => ancho(page) < 768;
const panel = (page: Page) => page.getByRole("dialog", { name: "Redzy" });
const botonDeRedzy = (page: Page) => (enCelular(page) ? page.getByTestId("redzy-en-barra") : page.getByRole("button", { name: "Redzy, tu asistente" }));

async function abrirRedzy(page: Page, ruta = "/inicio") {
  await abrir(page, ruta);
  await botonDeRedzy(page).click();
  await expect(panel(page)).toBeVisible();
}

async function pedir(page: Page, frase: string) {
  await panel(page).getByRole("textbox", { name: "Tarea para Redzy" }).fill(frase);
  await panel(page).getByRole("button", { name: "Enviar a Redzy" }).click();
}

const cabeceras = (rol: Rol) => {
  const sesion = JSON.parse(sesionDe(rol));
  return { authorization: `Bearer ${sesion.accessToken}`, "x-account-id": sesion.user.accounts[0].id, "content-type": "application/json" };
};

test.describe("Redzy · el botón y el panel", () => {
  test("se abre desde cualquier pantalla y se cierra", async ({ app }) => {
    for (const ruta of ["/inicio", "/contactos", "/pipeline"]) {
      await abrirRedzy(app, ruta);
      await expect(panel(app).getByText("¡Hola! Soy Redzy.")).toBeVisible();
      await app.keyboard.press("Escape");
      await expect(panel(app)).toBeHidden();
    }
  });

  test("el panel cabe: sin desplazarse de lado y con todo lo táctil de al menos 44 px", async ({ app }) => {
    await abrirRedzy(app);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    const caja = (await panel(app).boundingBox())!;
    if (enCelular(app)) {
      // Pantalla completa, subiendo desde abajo.
      expect(caja.x).toBeLessThanOrEqual(1);
      expect(caja.width).toBeGreaterThanOrEqual(ancho(app) - 2);
      expect(caja.height).toBeGreaterThanOrEqual(app.viewportSize()!.height - 2);
    } else {
      expect(caja.width).toBeLessThanOrEqual(430);
    }
    for (const b of [panel(app).getByRole("button", { name: "Cerrar" }), panel(app).getByRole("button", { name: "Enviar a Redzy" })]) {
      const c = (await b.boundingBox())!;
      expect(c.width).toBeGreaterThanOrEqual(44);
      expect(c.height).toBeGreaterThanOrEqual(44);
    }
    // Lo que se escribe queda a la vista (el botón de enviar visible aunque el teclado estuviera abierto: va en el pie fijo).
    const enviar = (await panel(app).getByRole("button", { name: "Enviar a Redzy" }).boundingBox())!;
    expect(enviar.y + enviar.height).toBeLessThanOrEqual(app.viewportSize()!.height);
    for (const ejemplo of await panel(app).getByRole("button", { name: /^(Resúmeme|Etiqueta|Prepara)/ }).all()) {
      const c = (await ejemplo.boundingBox())!;
      expect(c.height).toBeGreaterThanOrEqual(44);
      expect(c.x + c.width).toBeLessThanOrEqual(ancho(app));
    }
  });

  test("dictar: el micrófono se ofrece solo si el navegador lo sabe hacer, y no rompe nada si no", async ({ app }) => {
    await abrirRedzy(app);
    const mic = panel(app).getByRole("button", { name: "Dictar por voz" });
    if (await mic.count()) {
      const c = (await mic.boundingBox())!;
      expect(c.width).toBeGreaterThanOrEqual(44);
      expect(c.height).toBeGreaterThanOrEqual(44);
    } else {
      await expect(panel(app).getByText("Para dictar, usa el micrófono de tu teclado.")).toBeVisible();
    }
  });

  test("con voz simulada, lo dictado llega a la caja", async ({ app }) => {
    await app.addInitScript(() => {
      class Falso {
        lang = "";
        interimResults = false;
        continuous = false;
        onresult: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        start() {
          setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "Resúmeme el día" }], { isFinal: true })] }), 50);
          setTimeout(() => this.onend?.(), 120);
        }
        stop() {
          this.onend?.();
        }
      }
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = Falso;
    });
    await abrirRedzy(app);
    await panel(app).getByRole("button", { name: "Dictar por voz" }).click();
    await expect(panel(app).getByRole("textbox", { name: "Tarea para Redzy" })).toHaveValue("Resúmeme el día");
  });
});

test.describe("Redzy · pedir y aprobar", () => {
  test("el resumen del día solo informa: no pide «sí»", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "Resúmeme el día");
    await expect(panel(app).getByTestId("redzy-item")).toContainText("Resumen del día");
    await expect(panel(app).getByText(/seguimientos vencidos/)).toBeVisible();
    await expect(panel(app).getByRole("button", { name: "Sí, hazlo" })).toHaveCount(0);
    await expect(panel(app).getByRole("button", { name: "Cancelar" })).toBeVisible();
  });

  test("etiquetar: muestra a cuántos afecta y ejemplos, y solo ejecuta tras «Sí, hazlo»", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "Etiqueta como interesados a los que preguntaron por precio");
    const tarjeta = panel(app).getByTestId("redzy-item");
    await expect(tarjeta).toContainText("Etiquetar con «Interesado»");
    await expect(tarjeta).not.toContainText("No encontré");
    await expect(tarjeta).toContainText(/Afecta a \d+ contactos?/);
    await panel(app).getByRole("button", { name: "Sí, hazlo" }).click();
    await expect(panel(app).getByText(/Listo: etiqueté a \d+ contactos/)).toBeVisible();
    await expect(panel(app).getByRole("button", { name: "Pedirle otra cosa" })).toBeVisible();
  });

  test("«Cancelar» no hace nada y vuelve a empezar", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "Etiqueta como interesados a los que preguntaron por precio");
    await expect(panel(app).getByTestId("redzy-item")).toBeVisible();
    await panel(app).getByRole("button", { name: "Cancelar" }).click();
    await expect(panel(app).getByText("¡Hola! Soy Redzy.")).toBeVisible();
    await expect(panel(app).getByTestId("redzy-item")).toHaveCount(0);
  });

  test("si no entiende, pregunta y no propone nada", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "blablá");
    await expect(panel(app).getByText(/No te entendí bien/)).toBeVisible();
    await expect(panel(app).getByTestId("redzy-item")).toHaveCount(0);
    await expect(panel(app).getByRole("button", { name: "Sí, hazlo" })).toHaveCount(0);
  });

  test("preparar una difusión abre el asistente con el nombre ya puesto y no envía nada", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "Prepara una difusión de promo");
    await expect(panel(app).getByText(/tú eliges la plantilla/)).toBeVisible();
    await panel(app).getByRole("link", { name: /Abrir y revisar/ }).click();
    await expect(app).toHaveURL(/\/difusiones\/nueva\?nombre=/);
    await expect(panel(app)).toBeHidden();
  });
});

test.describe("Redzy · programar un mensaje y sugerir plantilla", () => {
  test("programa un mensaje para un chat con la ventana abierta, muestra el texto y la hora, y solo sale tras el «sí»", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "Programa un mensaje para María Fernanda: «Hola, ¿sigues interesada?»");
    const tarjeta = panel(app).getByTestId("redzy-item").first();
    await expect(tarjeta).toContainText("Programar un mensaje para María Fernanda");
    await expect(tarjeta).toContainText("Hola, ¿sigues interesada?");
    await expect(tarjeta).toContainText("Sale:");
    await panel(app).getByRole("button", { name: "Sí, hazlo" }).click();
    await expect(panel(app).getByText("Listo: dejé el mensaje programado.")).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("sin decir para quién, Redzy pregunta y no programa nada", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "Programa un mensaje");
    await expect(panel(app).getByText(/¿Para quién es el mensaje\?/)).toBeVisible();
    await expect(panel(app).getByRole("button", { name: "Sí, hazlo" })).toHaveCount(0);
  });

  test("sugerir plantilla muestra su texto y no pide «sí» porque no envía nada", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "¿Qué plantilla uso para María Fernanda?");
    const tarjeta = panel(app).getByTestId("redzy-item").first();
    await expect(tarjeta).toContainText("Plantilla sugerida");
    await expect(tarjeta).toContainText("ya estamos disponibles");
    await expect(panel(app).getByRole("button", { name: "Sí, hazlo" })).toHaveCount(0);
  });

  test("otra cuenta no puede programar en un chat de esta", async ({ app }) => {
    await abrir(app, "/inicio");
    const demo = cabeceras("gerente");
    const lista = (await (await app.request.get("/api/conversations", { headers: demo })).json()) as { items: { id: string }[] };
    const ajena = await app.request.post("/api/redzy/ejecutar", { headers: cabeceras("otraEmpresa"), data: { action: { type: "SCHEDULE_MESSAGE", conversationId: lista.items[0].id, body: "Hola", runAt: new Date(Date.now() + 3_600_000).toISOString() } } });
    expect(ajena.status()).toBe(404);
  });
});

test.describe("Redzy · permisos y aislamiento", () => {
  test.describe("asesor", () => {
    test.use({ rol: "asesor" });
    test("lo que el asesor no puede hacer a mano, Redzy tampoco: etiquetar en masa queda bloqueado", async ({ app }) => {
      await abrirRedzy(app);
      await pedir(app, "Etiqueta como interesados a los que preguntaron por precio");
      await expect(panel(app).getByText("Tu rol no puede hacer esto")).toBeVisible();
      await expect(panel(app).getByRole("button", { name: "Sí, hazlo" })).toHaveCount(0);
    });
  });

  test.describe("observador", () => {
    test.use({ rol: "observador" });
    test("no ve a Redzy (ni el botón de arriba ni el de la barra del celular)", async ({ app }) => {
      await abrir(app, "/inicio");
      await expect(app.getByRole("button", { name: "Redzy, tu asistente" })).toHaveCount(0);
      if (enCelular(app)) await expect(app.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Resumen" })).toBeVisible();
    });
  });

  test("otra cuenta no entra: sin sesión no pasa y con la sesión de otra empresa no toca nada de esta", async ({ app }) => {
    await abrir(app, "/inicio");
    const sin = await app.request.post("/api/redzy/pedir", { data: { text: "Resúmeme el día" } });
    expect(sin.status()).toBe(401);
    // Una etapa y una etiqueta de la cuenta Demo, usadas desde la sesión de otra empresa: el servidor las rechaza.
    const demo = cabeceras("gerente");
    const etapas = (await (await app.request.get("/api/pipeline", { headers: demo })).json()) as { stages: { id: string }[] }[];
    const etiquetas = (await (await app.request.get("/api/tags", { headers: demo })).json()) as { id: string }[];
    const ajena = cabeceras("otraEmpresa");
    const mover = await app.request.post("/api/redzy/ejecutar", { headers: ajena, data: { action: { type: "MOVE_STAGE", fromStageId: etapas[0].stages[0].id, toStageId: etapas[0].stages[1].id } } });
    expect(mover.status()).toBe(404);
    const etiquetar = await app.request.post("/api/redzy/ejecutar", { headers: ajena, data: { action: { type: "TAG_CONTACTS", tagId: etiquetas[0].id, filter: {} } } });
    // La etiqueta es de la cuenta Demo: esta otra empresa no tiene contactos con ella ni puede tocar los de Demo.
    expect(etiquetar.status()).toBe(200);
    expect(((await etiquetar.json()) as { changed: number }).changed).toBe(0);
  });
});

test.describe("Redzy · en el celular", () => {
  test("ocupa el puesto de Resumen; Resumen se abre desde «Perfil» y «Ayuda» sigue donde estaba", async ({ app }) => {
    test.skip(!enCelular(app), "Solo aplica a la barra de abajo del celular");
    await abrir(app, "/inicio");
    const barra = app.getByRole("navigation", { name: "Navegación principal" });
    await expect(barra.getByTestId("redzy-en-barra")).toBeVisible();
    await expect(barra.getByRole("link", { name: "Resumen" })).toHaveCount(0);
    const nombres = (await barra.locator("a, button").allInnerTexts()).map((t) => t.trim()).filter((t) => t && !/^\d+\+?$/.test(t));
    expect(nombres).toEqual(["Perfil", "Redzy", "Contactos", "Ayuda"]);
    const celda = (await barra.getByTestId("redzy-en-barra").boundingBox())!;
    expect(celda.height).toBeGreaterThanOrEqual(44);
    await barra.getByRole("button", { name: "Perfil y más secciones" }).click();
    await expect(app.getByRole("menu").getByRole("menuitem", { name: /Resumen/ })).toBeVisible();
  });

  test("dentro de un chat (sin barra de abajo) Redzy se abre con su botón redondo de la cabecera", async ({ app }) => {
    test.skip(!enCelular(app), "Solo aplica al celular");
    await abrir(app, "/bandeja");
    await app.locator('a[href^="/bandeja/"]').first().click();
    const boton = app.getByTestId("redzy-en-chat");
    await expect(boton).toBeVisible();
    const c = (await boton.boundingBox())!;
    expect(c.width).toBeGreaterThanOrEqual(44);
    expect(c.height).toBeGreaterThanOrEqual(44);
    expect(c.x + c.width).toBeLessThanOrEqual(ancho(app));
    await boton.click();
    await expect(panel(app)).toBeVisible();
    // El panel cubre todo: nada del chat ni de su barra de escribir queda por encima.
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});
