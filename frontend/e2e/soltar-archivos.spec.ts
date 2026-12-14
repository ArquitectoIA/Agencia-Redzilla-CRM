import type { Locator, Page } from "@playwright/test";
import { abrir, expect, modoNota, test, simularVentana } from "./fixtures";

/**
 * Soltar archivos sobre el chat para adjuntarlos. Un formato que WhatsApp no admite (por ejemplo un video MOV) se rechaza con
 * un aviso que dice qué formatos sí se pueden enviar de esa clase. El servidor se simula: no se manda nada a WhatsApp.
 */
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const tarjeta = (page: Page) => page.getByTestId("adjunto-pendiente");
const avisos = (page: Page) => page.locator("[data-sonner-toast]");

async function permitirEscribir(page: Page, abierta = true) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send && abierta) {
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: null, isOpen: true };
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró con una petición en vuelo (fin de la prueba).
    }
  });
}

async function abrirChat(page: Page, abierta = true) {
  await permitirEscribir(page, abierta);
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(page.getByRole("button", { name: /^(Nota interna|Más para responder)$/ })).toBeVisible();
}

type Soltable = { name: string; type: string; contenido?: string };
/** Suelta archivos sobre el chat como lo hace el navegador: primero «dragover» y luego «drop». */
async function soltar(page: Page, objetivo: Locator, archivos: Soltable[], { soloArrastrar = false } = {}) {
  const dataTransfer = await page.evaluateHandle((lista) => {
    const dt = new DataTransfer();
    for (const a of lista) dt.items.add(new File([a.contenido ?? "x"], a.name, { type: a.type }));
    return dt;
  }, archivos);
  await objetivo.dispatchEvent("dragover", { dataTransfer });
  if (!soloArrastrar) await objetivo.dispatchEvent("drop", { dataTransfer });
}
const zonaDelChat = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);

test.describe("Soltar archivos sobre el chat", () => {
  const casos: { nombre: string; archivo: Soltable; texto: RegExp }[] = [
    { nombre: "un video MOV", archivo: { name: "grabacion.mov", type: "video/quicktime" }, texto: /«grabacion\.mov» no se puede enviar por WhatsApp\. Videos permitidos: MP4 y 3GP \(hasta 16 MB\)/ },
    { nombre: "una foto GIF", archivo: { name: "animacion.gif", type: "image/gif" }, texto: /«animacion\.gif» no se puede enviar por WhatsApp\. Fotos permitidas: JPG y PNG \(hasta 5 MB\)/ },
    { nombre: "un audio WAV", archivo: { name: "voz.wav", type: "audio/wav" }, texto: /«voz\.wav» no se puede enviar por WhatsApp\. Audios permitidos: MP3, M4A, AAC, AMR y OGG/ },
    { nombre: "un ZIP", archivo: { name: "todo.zip", type: "application/zip" }, texto: /«todo\.zip» no se puede enviar por WhatsApp\. Documentos permitidos: PDF, Word, Excel, PowerPoint, TXT y CSV/ },
    { nombre: "un video sin tipo (MKV)", archivo: { name: "peli.mkv", type: "" }, texto: /«peli\.mkv» no se puede enviar por WhatsApp\. Videos permitidos/ },
  ];
  for (const c of casos) {
    test(`${c.nombre} se rechaza y el aviso dice qué formatos sí se pueden`, async ({ app }) => {
      await abrirChat(app);
      await soltar(app, zonaDelChat(app), [c.archivo]);
      await expect(avisos(app).filter({ hasText: c.texto })).toBeVisible();
      await expect(tarjeta(app)).toHaveCount(0);
    });
  }

  test("un documento permitido queda adjunto, listo para enviar", async ({ app }) => {
    await abrirChat(app);
    await soltar(app, zonaDelChat(app), [{ name: "catalogo.pdf", type: "application/pdf", contenido: "%PDF-1.7\n" }]);
    await expect(tarjeta(app).getByText("catalogo.pdf")).toBeVisible();
  });

  test("mientras se arrastra un archivo sobre el chat se ve dónde soltarlo, y se quita al soltar", async ({ app }) => {
    await abrirChat(app);
    await soltar(app, zonaDelChat(app), [{ name: "a.pdf", type: "application/pdf", contenido: "%PDF-1.7\n" }], { soloArrastrar: true });
    await expect(app.getByText("Suelta el archivo para adjuntarlo")).toBeVisible();
    await soltar(app, zonaDelChat(app), [{ name: "a.pdf", type: "application/pdf", contenido: "%PDF-1.7\n" }]);
    await expect(app.getByText("Suelta el archivo para adjuntarlo")).toHaveCount(0);
  });

  test("si se sueltan varios se adjunta el primero y se avisa", async ({ app }) => {
    await abrirChat(app);
    await soltar(app, zonaDelChat(app), [
      { name: "uno.pdf", type: "application/pdf", contenido: "%PDF-1.7\n" },
      { name: "dos.pdf", type: "application/pdf", contenido: "%PDF-1.7\n" },
    ]);
    await expect(tarjeta(app).getByText("uno.pdf")).toBeVisible();
    await expect(avisos(app).filter({ hasText: "Solo se adjunta un archivo a la vez" })).toBeVisible();
  });

  test("en una nota interna no se adjunta y se explica por qué", async ({ app }) => {
    await abrirChat(app);
    await modoNota(app);
    await soltar(app, zonaDelChat(app), [{ name: "a.pdf", type: "application/pdf", contenido: "%PDF-1.7\n" }]);
    await expect(avisos(app).filter({ hasText: "Las notas internas no llevan archivos" })).toBeVisible();
    await expect(tarjeta(app)).toHaveCount(0);
  });

  test("con la ventana de 24 h cerrada no se adjunta y se avisa; un formato inválido igual se explica", async ({ app }) => {
    await simularVentana(app, false);
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    const aviso = app.getByText("La ventana de 24 horas está cerrada");
    await expect(aviso).toBeVisible();
    await soltar(app, aviso, [{ name: "a.pdf", type: "application/pdf", contenido: "%PDF-1.7\n" }]);
    await expect(avisos(app).filter({ hasText: "La ventana de 24 h cerró" })).toBeVisible();
    await soltar(app, aviso, [{ name: "grabacion.mov", type: "video/quicktime" }]);
    await expect(avisos(app).filter({ hasText: "Videos permitidos: MP4 y 3GP" })).toBeVisible();
  });
});
