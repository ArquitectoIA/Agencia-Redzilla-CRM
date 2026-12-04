import type { Page, Request } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/** P1-6 etapa 3 en pantalla: la biblioteca de archivos. El servidor de la biblioteca se simula; no se manda nada a WhatsApp. */

const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const botonBiblioteca = (page: Page) => page.getByRole("button", { name: "Biblioteca de archivos", exact: true });

const ARCHIVOS = [
  { id: "f-cat", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "catalogo.pdf", sizeBytes: 204800, createdAt: "2026-12-01T10:00:00.000Z" },
  { id: "f-hoja", kind: "DOCUMENT", mimeType: "application/vnd.ms-excel", fileName: "lista.xls", sizeBytes: 20480, createdAt: "2026-12-02T10:00:00.000Z" },
  { id: "f-doc", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "precios.pdf", sizeBytes: 1048576, createdAt: "2026-12-03T10:00:00.000Z" },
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

test.describe("Biblioteca de archivos", () => {
  test("lista los documentos guardados con nombre, tipo y tamaño", async ({ app }) => {
    await abrirChat(app);
    await botonBiblioteca(app).click();
    const lista = app.getByTestId("biblioteca-lista");
    await expect(lista.getByText("catalogo.pdf")).toBeVisible();
    await expect(lista.getByText("lista.xls")).toBeVisible();
    await expect(lista.getByText("precios.pdf")).toBeVisible();
    await expect(lista.getByText(/Documento · 1(\.0)? MB/)).toBeVisible();
  });

  test("sin documentos guardados lo dice con claridad", async ({ app }) => {
    await abrirChat(app, []);
    await botonBiblioteca(app).click();
    await expect(app.getByTestId("biblioteca-vacia")).toBeVisible();
  });

  test("enviar un archivo lo manda por su identificador, con el texto de la caja como pie, sin volver a subirlo", async ({ app }) => {
    let pedido: Request | undefined;
    await app.route(/\/api\/conversations\/[a-z0-9]+\/library-messages$/, (route) => {
      pedido = route.request();
      return route.fulfill({ status: 201, json: mensaje("DOCUMENT", "precios.pdf") });
    });
    await abrirChat(app);
    await caja(app).fill("Aquí van los precios");
    await botonBiblioteca(app).click();
    await app.getByRole("button", { name: "Enviar precios.pdf" }).click();
    await expect(app.getByTestId("biblioteca-lista")).toHaveCount(0);
    expect(pedido).toBeTruthy();
    const cuerpo = pedido!.postDataJSON();
    expect(cuerpo.fileId).toBe("f-doc");
    expect(cuerpo.caption).toBe("Aquí van los precios");
    expect(cuerpo.clientId.length).toBeGreaterThanOrEqual(8);
    // El texto viajó con el archivo: la caja queda vacía.
    await expect(caja(app)).toHaveValue("");
  });

  test("la biblioteca es solo de documentos: una foto no se guarda y se explica por qué", async ({ app }) => {
    let subidas = 0;
    await app.route(/\/api\/library$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subidas += 1;
      return route.fulfill({ status: 201, json: ARCHIVOS[0] });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await app.getByLabel("Elegir un archivo para guardar").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]) });
    await expect(app.getByText(/La biblioteca es solo para documentos/)).toBeVisible();
    expect(subidas).toBe(0);
  });

  test("si falla el envío avisa, y el reintento usa el mismo identificador", async ({ app }) => {
    const ids: string[] = [];
    await app.route(/\/api\/conversations\/[a-z0-9]+\/library-messages$/, (route) => {
      ids.push(route.request().postDataJSON().clientId);
      if (ids.length === 1) return route.fulfill({ status: 404, json: { message: "Ese archivo ya no está en la biblioteca" } });
      return route.fulfill({ status: 201, json: mensaje("DOCUMENT", "catalogo.pdf") });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await app.getByRole("button", { name: "Enviar catalogo.pdf" }).click();
    await expect(app.getByText("Ese archivo ya no está en la biblioteca")).toBeVisible();
    await expect(app.getByTestId("biblioteca-lista")).toBeVisible();
    await app.getByRole("button", { name: "Enviar catalogo.pdf" }).click();
    await expect(app.getByTestId("biblioteca-lista")).toHaveCount(0);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  test("guardar un archivo nuevo lo sube a la biblioteca sin enviarlo a nadie", async ({ app }) => {
    let subida: Request | undefined;
    let envios = 0;
    await app.route(/\/api\/library$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      subida = route.request();
      return route.fulfill({ status: 201, json: { id: "f-nuevo", kind: "DOCUMENT", mimeType: "application/pdf", fileName: "nuevo.pdf", sizeBytes: 9, createdAt: new Date().toISOString() } });
    });
    await app.route(/\/api\/conversations\/[a-z0-9]+\/(library-messages|attachments)$/, (route) => {
      envios += 1;
      return route.fulfill({ status: 201, json: mensaje("DOCUMENT", "nuevo.pdf") });
    });
    await abrirChat(app);
    await botonBiblioteca(app).click();
    await app.getByLabel("Elegir un archivo para guardar").setInputFiles({ name: "nuevo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") });
    await expect(app.getByText("Archivo guardado en la biblioteca")).toBeVisible();
    expect(subida).toBeTruthy();
    expect(decodeURIComponent(subida!.headers()["x-file-name"])).toBe("nuevo.pdf");
    expect(envios).toBe(0);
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
