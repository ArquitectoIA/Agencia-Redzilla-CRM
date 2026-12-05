import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** P1-6 etapa 3 en pantalla: la biblioteca de archivos. El servidor de la biblioteca se simula; no se manda nada a WhatsApp. */

const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const botonBiblioteca = (page: Page) => page.getByRole("button", { name: "Biblioteca de archivos", exact: true });

const ARCHIVOS = [
  { id: "f-cat", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "catalogo.pdf", sizeBytes: 204800, createdAt: "2026-12-01T10:00:00.000Z" },
  { id: "f-hoja", kind: "DOCUMENT", mimeType: "application/vnd.ms-excel", fileName: "lista.xls", sizeBytes: 20480, createdAt: "2026-12-02T10:00:00.000Z" },
  { id: "f-doc", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "precios.pdf", sizeBytes: 1048576, createdAt: "2026-12-03T10:00:00.000Z" },
  { id: "f-foto", kind: "IMAGE", mimeType: "image/png", fileName: "fachada.png", sizeBytes: 51200, createdAt: "2026-12-04T10:00:00.000Z" },
  { id: "f-audio", kind: "AUDIO", mimeType: "audio/mpeg", fileName: "saludo.mp3", sizeBytes: 30720, createdAt: "2026-12-05T10:00:00.000Z" },
];

/** Los datos de demostración envejecen: la ventana de 24 h se simula abierta (ver `adjuntar-archivo.spec.ts`). */
async function permitirEscribir(page: Page) {
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: null, isOpen: true };
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró con una petición en vuelo (fin de la prueba).
    }
  });
}

async function abrirChat(page: Page, archivos: unknown[] = ARCHIVOS) {
  await permitirEscribir(page);
  await page.route(/\/api\/library$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: archivos }) : route.fallback()));
  await abrir(page, "/bandeja?vista=todas");
  await page.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
  await expect(caja(page)).toBeVisible();
}

function mensaje(tipo: string, nombre: string) {
  return {
    id: `m-${tipo}`,
    conversationId: "x",
    direction: "OUTBOUND",
    senderType: "USER",
    senderUserId: "u",
    type: tipo,
    body: null,
    mediaUrl: null,
    templateName: null,
    status: "SENT",
    error: null,
    aiModel: null,
    createdAt: new Date().toISOString(),
    attachment: { id: "att-1", kind: tipo, mimeType: "application/pdf", fileName: nombre },
  };
}

const dialogo = (page: Page) => page.getByRole("dialog", { name: "Biblioteca de archivos" });
const elegir = (page: Page, nombre: string) => dialogo(page).getByRole("checkbox", { name: `Elegir ${nombre}` });
const botonEnviar = (page: Page) => dialogo(page).getByRole("button", { name: /^Enviar/ });
const esRuta = (fin: string) => (u: URL) => u.pathname.endsWith(fin);
const rutaDeEnvio = (u: URL) => /library-messages$/.test(u.pathname);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test.describe("Biblioteca de archivos", () => {
  test.beforeEach(async ({ app }) => {
    // La miniatura de la foto de ejemplo: un puntito de color.
    await app.route(esRuta("/library/f-foto/file"), (route) => route.fulfill({ status: 200, contentType: "image/png", body: PIXEL }));
  });

  test("lista fotos, audios y documentos con nombre, tipo y tamaño", async ({ app }) => {
    await abrirChat(app);
    await botonBiblioteca(app).click();
    const lista = app.getByTestId("biblioteca-lista");
    await expect(lista.getByText("catalogo.pdf")).toBeVisible();
    await expect(lista.getByText("lista.xls")).toBeVisible();
    await expect(lista.getByText("precios.pdf")).toBeVisible();
    await expect(lista.getByText("fachada.png")).toBeVisible();
    await expect(lista.getByText("saludo.mp3")).toBeVisible();
    await expect(lista.getByText(/Documento · 1(\.0)? MB/)).toBeVisible();
    await expect(lista.getByText(/Imagen/)).toBeVisible();
    // La foto muestra su miniatura.
    await expect(lista.locator("img")).toHaveCount(1);
  });

  test("sin archivos guardados lo dice con claridad", async ({ app }) => {
    await abrirChat(app, []);
    await botonBiblioteca(app).click();
    await expect(app.getByTestId("biblioteca-vacia")).toBeVisible();
  });

  test("el botón Enviar espera a que se elija algo; elegir uno lo manda por su identificador con el texto de la caja como pie", async ({ app }) => {
    const pedidos: Request[] = [];
    await app.route(rutaDeEnvio, (route) => {
      pedidos.push(route.request());
      return route.fulfill({ status: 201, json: mensaje("DOCUMENT", "precios.pdf") });
    });
    await abrirChat(app);
    await caja(app).fill("Aquí van los precios");
    await botonBiblioteca(app).click();
    await expect(botonEnviar(app)).toBeDisabled();
    await elegir(app, "precios.pdf").click();
    await expect(elegir(app, "precios.pdf")).toHaveAttribute("aria-checked", "true");
    await expect(botonEnviar(app)).toBeEnabled();
    await botonEnviar(app).click();
    await expect(app.getByTestId("biblioteca-lista")).toHaveCount(0);
    expect(pedidos).toHaveLength(1);
    const cuerpo = pedidos[0]!.postDataJSON();
    expect(cuerpo.fileId).toBe("f-doc");
    expect(cuerpo.caption).toBe("Aquí van los precios");
    expect(cuerpo.clientId.length).toBeGreaterThanOrEqual(8);
    // El texto viajó con el archivo: la caja queda vacía.
    await expect(caja(app)).toHaveValue("");
  });

  test("se pueden elegir varios y se envían juntos en el orden de la lista; el texto va con el primero que lo admite", async ({ app }) => {
    const cuerpos: { fileId: string; caption?: string }[] = [];
    await app.route(rutaDeEnvio, (route) => {
      cuerpos.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: mensaje("DOCUMENT", "x") });
    });
    await abrirChat(app);
    await caja(app).fill("Mira esto");
    await botonBiblioteca(app).click();
    // Se eligen en otro orden: el envío sigue el orden de la lista.
    await elegir(app, "saludo.mp3").click();
    await elegir(app, "fachada.png").click();
    await elegir(app, "catalogo.pdf").click();
    await expect(botonEnviar(app)).toHaveText(/Enviar \(3\)/);
    await expect(dialogo(app).getByText("3 elegidos")).toBeVisible();
    await botonEnviar(app).click();
    await expect(app.getByTestId("biblioteca-lista")).toHaveCount(0);
    expect(cuerpos.map((c) => c.fileId)).toEqual(["f-cat", "f-foto", "f-audio"]);
    expect(cuerpos.filter((c) => c.caption).map((c) => [c.fileId, c.caption])).toEqual([["f-cat", "Mira esto"]]);
    await expect(caja(app)).toHaveValue("");
  });

  test("si lo elegido es solo un audio, el texto se queda en la caja", async ({ app }) => {
    const cuerpos: { caption?: string }[] = [];
    await app.route(rutaDeEnvio, (route) => {
      cuerpos.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: mensaje("AUDIO", "saludo.mp3") });
    });
    await abrirChat(app);
    await caja(app).fill("No se pierde");
    await botonBiblioteca(app).click();
    await elegir(app, "saludo.mp3").click();
    await botonEnviar(app).click();
    await expect(app.getByTestId("biblioteca-lista")).toHaveCount(0);
    expect(cuerpos[0]!.caption).toBeUndefined();
    await expect(caja(app)).toHaveValue("No se pierde");
  });

  test("buscar por nombre (sin importar mayúsculas) y filtrar por tipo", async ({ app }) => {
    await abrirChat(app);
    await botonBiblioteca(app).click();
    const lista = app.getByTestId("biblioteca-lista");
    await dialogo(app).getByPlaceholder("Buscar por nombre").fill("LISTA");
    await expect(lista.getByText("lista.xls")).toBeVisible();
    await expect(lista.getByText("catalogo.pdf")).toHaveCount(0);
    await dialogo(app).getByPlaceholder("Buscar por nombre").fill("zzz");
    await expect(app.getByTestId("biblioteca-sin-resultados")).toBeVisible();
    await dialogo(app).getByPlaceholder("Buscar por nombre").fill("");
    await dialogo(app).getByRole("button", { name: "Fotos", exact: true }).click();
    await expect(lista.getByText("fachada.png")).toBeVisible();
    await expect(lista.getByText("precios.pdf")).toHaveCount(0);
    await dialogo(app).getByRole("button", { name: "Documentos", exact: true }).click();
    await expect(lista.getByText("precios.pdf")).toBeVisible();
    await expect(lista.getByText("fachada.png")).toHaveCount(0);
  });

  test("una foto también se guarda en la biblioteca", async ({ app }) => {
    const subidas: Request[] = [];
    await app.route(esRuta("/api/library"), (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subidas.push(route.request());
      return route.fulfill({ status: 201, json: { id: "f-foto", kind: "IMAGE", mimeType: "image/png", fileName: "foto.png", sizeBytes: 10, createdAt: new Date().toISOString() } });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await app.getByLabel("Elegir archivos para guardar").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
    await expect(app.getByText("Archivo guardado en la biblioteca")).toBeVisible();
    expect(subidas).toHaveLength(1);
    expect(decodeURIComponent(subidas[0]!.headers()["x-file-name"]!)).toBe("foto.png");
  });

  test("se pueden elegir varios archivos para guardar de una vez, sin enviarlos a nadie", async ({ app }) => {
    const subidas: string[] = [];
    let envios = 0;
    await app.route(esRuta("/api/library"), (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subidas.push(decodeURIComponent(route.request().headers()["x-file-name"]!));
      return route.fulfill({ status: 201, json: { id: `n-${subidas.length}`, kind: "DOCUMENT", mimeType: "application/pdf", fileName: "n.pdf", sizeBytes: 9, createdAt: new Date().toISOString() } });
    });
    await app.route(rutaDeEnvio, (route) => {
      envios += 1;
      return route.fulfill({ status: 201, json: mensaje("DOCUMENT", "x") });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await app.getByLabel("Elegir archivos para guardar").setInputFiles([
      { name: "uno.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") },
      { name: "dos.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") },
    ]);
    await expect(app.getByText("2 archivos guardados en la biblioteca")).toBeVisible();
    expect(subidas).toEqual(["uno.pdf", "dos.pdf"]);
    expect(envios).toBe(0);
  });

  test("arrastrar archivos sobre la ventana los guarda", async ({ app }) => {
    const subidas: string[] = [];
    await app.route(esRuta("/api/library"), (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subidas.push(decodeURIComponent(route.request().headers()["x-file-name"]!));
      return route.fulfill({ status: 201, json: { id: "n-1", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "arrastrado.pdf", sizeBytes: 9, createdAt: new Date().toISOString() } });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    const zona = app.getByTestId("biblioteca-zona");
    const dataTransfer = await app.evaluateHandle(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["%PDF-1.7\n"], "arrastrado.pdf", { type: "application/pdf" }));
      return dt;
    });
    await zona.dispatchEvent("dragover", { dataTransfer });
    await expect(zona).toContainText("Suéltalos aquí");
    await zona.dispatchEvent("drop", { dataTransfer });
    await expect(app.getByText("Archivo guardado en la biblioteca")).toBeVisible();
    expect(subidas).toEqual(["arrastrado.pdf"]);
  });

  test("un archivo que WhatsApp no admite se avisa y no se sube", async ({ app }) => {
    let subidas = 0;
    await app.route(esRuta("/api/library"), (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subidas += 1;
      return route.fulfill({ status: 201, json: ARCHIVOS[0] });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await app.getByLabel("Elegir archivos para guardar").setInputFiles({ name: "programa.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") });
    await expect(app.locator("[data-sonner-toast]").first()).toBeVisible();
    expect(subidas).toBe(0);
  });

  test("si falla un envío avisa, deja elegido lo que falta y el reintento usa el mismo identificador", async ({ app }) => {
    const ids: string[] = [];
    await app.route(rutaDeEnvio, (route) => {
      ids.push(route.request().postDataJSON().clientId);
      if (ids.length === 1) return route.fulfill({ status: 404, json: { message: "Ese archivo ya no está en la biblioteca" } });
      return route.fulfill({ status: 201, json: mensaje("DOCUMENT", "catalogo.pdf") });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await elegir(app, "catalogo.pdf").click();
    await botonEnviar(app).click();
    await expect(app.getByText(/Ese archivo ya no está en la biblioteca/)).toBeVisible();
    await expect(app.getByTestId("biblioteca-lista")).toBeVisible();
    await expect(elegir(app, "catalogo.pdf")).toHaveAttribute("aria-checked", "true");
    await botonEnviar(app).click();
    await expect(app.getByTestId("biblioteca-lista")).toHaveCount(0);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  test("la persona del equipo con permiso borra un archivo de la biblioteca", async ({ app }) => {
    let borrado: string | undefined;
    await app.route(/\/api\/library\/[a-z-]+$/, (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      borrado = route.request().url();
      return route.fulfill({ json: { ok: true } });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await app.getByRole("button", { name: "Borrar precios.pdf de la biblioteca" }).click();
    await expect.poll(() => borrado).toMatch(/\/api\/library\/f-doc$/);
  });

  test("en una nota interna no hay botón de biblioteca", async ({ app }) => {
    await abrirChat(app);
    await app.getByRole("button", { name: "Nota interna" }).click();
    await expect(botonBiblioteca(app)).toHaveCount(0);
  });
});

test.describe("Quien solo mira no usa la biblioteca", () => {
  test.use({ rol: "observador" });
  test("no ve el botón", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.locator('a[href^="/bandeja/"]').filter({ hasText: /Carlos Andrés Pérez/ }).click();
    await expect(app.getByText("Tienes acceso de solo lectura.")).toBeVisible();
    await expect(botonBiblioteca(app)).toHaveCount(0);
  });
});
