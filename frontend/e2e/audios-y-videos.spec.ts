import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Los audios y videos que llegan por WhatsApp se pueden reproducir en la burbuja. Nada se pide hasta que alguien toca
 * reproducir. La API se simula para controlar los archivos; el audio y el video son reales (se generan aquí) para
 * comprobar que el navegador los reproduce de verdad.
 */
function mensaje(n: number, extra: Record<string, unknown>) {
  return {
    id: `v${n}`,
    conversationId: "x",
    direction: "INBOUND",
    senderType: "CONTACT",
    senderUserId: null,
    type: "TEXT",
    body: null,
    mediaUrl: null,
    payload: null,
    templateName: null,
    status: "RECEIVED",
    error: null,
    aiModel: null,
    createdAt: new Date(Date.UTC(2026, 10, 1, 8, n)).toISOString(),
    reactions: [],
    attachment: null,
    ...extra,
  };
}
const ADJUNTO = (id: string, kind: "AUDIO" | "VIDEO", mimeType: string) => ({ id, kind, mimeType, fileName: null });

const HISTORIAL = [
  mensaje(1, { body: "Les mando un audio y un video" }),
  mensaje(2, { type: "AUDIO", payload: { kind: "audio", voice: true }, attachment: ADJUNTO("a2", "AUDIO", "audio/wav") }),
  mensaje(3, { type: "VIDEO", body: "El local por dentro", attachment: ADJUNTO("a3", "VIDEO", "video/webm") }),
  mensaje(4, { type: "VIDEO", body: "Este ya caducó", attachment: ADJUNTO("a4", "VIDEO", "video/webm") }),
  mensaje(5, { type: "AUDIO" }),
];

/** Medio segundo de silencio en WAV (8 kHz, 8 bits, mono): válido y diminuto. */
function wavDeSilencio() {
  const muestras = 4000;
  const b = Buffer.alloc(44 + muestras, 0x80);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + muestras, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(muestras, 40);
  return b;
}

/** Un WebM real, grabado por el propio navegador a partir de un dibujo (medio segundo). */
async function webmReal(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const lienzo = document.createElement("canvas");
    lienzo.width = 64;
    lienzo.height = 48;
    const ctx = lienzo.getContext("2d")!;
    const grabador = new MediaRecorder(lienzo.captureStream(15), { mimeType: "video/webm" });
    const trozos: Blob[] = [];
    grabador.ondataavailable = (e) => trozos.push(e.data);
    const fin = new Promise<void>((ok) => (grabador.onstop = () => ok()));
    grabador.start();
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? "#e52228" : "#222";
      ctx.fillRect(0, 0, 64, 48);
      await new Promise((r) => setTimeout(r, 60));
    }
    grabador.stop();
    await fin;
    const bytes = new Uint8Array(await new Blob(trozos).arrayBuffer());
    let binario = "";
    for (const byte of bytes) binario += String.fromCharCode(byte);
    return btoa(binario);
  });
  return Buffer.from(base64, "base64");
}

async function abrirConMedios(page: Page, pedidos: string[]) {
  await abrir(page, "/bandeja?vista=todas");
  const video = await webmReal(page);
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: HISTORIAL });
  });
  await page.route(/\/api\/conversations\/[a-z0-9]+\/messages\/v\d+\/media$/, async (route) => {
    const id = route.request().url().match(/messages\/(v\d+)\/media/)![1];
    pedidos.push(id);
    if (id === "v4") return route.fulfill({ status: 404, json: { message: "El archivo ya no está disponible en WhatsApp" } });
    if (id === "v2") return route.fulfill({ status: 200, contentType: "audio/wav", body: wavDeSilencio() });
    await route.fulfill({ status: 200, contentType: "video/webm", body: video });
  });
  // En pantalla grande la Bandeja ya abrió sola el chat de arriba, antes de poner estos datos falsos: se recarga para que
  // lo pida con ellos. En el celular no se abre nada solo y se toca el primero.
  await page.reload();
  if (!/\/bandeja\/[a-z0-9]+/.test(page.url())) await page.locator('a[href^="/bandeja/"]').first().click();
  await expect(page.getByText("Les mando un audio y un video")).toBeVisible();
}

test.describe("Audios y videos recibidos", () => {
  test("no se pide nada hasta tocar reproducir", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConMedios(app, pedidos);
    await expect(app.getByRole("button", { name: "Reproducir audio" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Reproducir video" })).toHaveCount(2);
    await app.waitForTimeout(500);
    expect(pedidos).toEqual([]);
  });

  test("el audio se descarga al tocarlo y el navegador lo reproduce", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConMedios(app, pedidos);
    await app.getByRole("button", { name: "Reproducir audio" }).click();
    const audio = app.locator("audio");
    await expect(audio).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.readyState >= 1 && el.duration > 0)).toBe(true);
    // La burbuja muestra los controles propios (play/pausa y tiempo), no los del navegador.
    await expect(app.getByRole("button", { name: /^(Pausar|Reproducir) audio$/ })).toBeVisible();
    await expect(app.getByText("0:00", { exact: true }).or(app.getByText("0:01", { exact: true }))).toBeVisible();
    await expect(audio).not.toHaveAttribute("controls");
    expect(pedidos).toEqual(["v2"]);
  });

  test("la nota de voz tiene ondas y el archivo de audio, barra y tiempos; los dos cambian la velocidad", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConMedios(app, pedidos);
    await app.getByRole("button", { name: "Reproducir audio" }).click();
    // Nota de voz (Meta la marca con voice): ondas que se tocan para saltar, sin barra deslizable.
    await expect(app.getByRole("button", { name: "Avanzar o retroceder el audio" })).toBeVisible();
    await expect(app.getByRole("slider", { name: "Avanzar o retroceder el audio" })).toHaveCount(0);
    const velocidad = app.getByRole("button", { name: /^Velocidad/ });
    await expect(velocidad).toHaveText("1×");
    await velocidad.click();
    await expect(velocidad).toHaveText("1,5×");
    await expect.poll(() => app.locator("audio").evaluate((el: HTMLAudioElement) => el.playbackRate)).toBe(1.5);
    await velocidad.click();
    await expect(velocidad).toHaveText("2×");
    await velocidad.click();
    await expect(velocidad).toHaveText("1×");
  });

  test("un archivo de audio (mp3…) se ve distinto: ícono de música, barra deslizable y los dos tiempos", async ({ app }) => {
    await abrir(app, "/bandeja?vista=todas");
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await route.fulfill({ json: [mensaje(1, { body: "Te paso la canción" }), mensaje(2, { type: "AUDIO", payload: { kind: "audio", voice: false }, attachment: ADJUNTO("a2", "AUDIO", "audio/wav") })] });
    });
    await app.route(/\/api\/conversations\/[a-z0-9]+\/messages\/v2\/media$/, (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: wavDeSilencio() }));
    await app.locator('a[href^="/bandeja/"]').first().click();
    await expect(app.getByText("Te paso la canción")).toBeVisible();
    await expect(app.getByText("Archivo de audio")).toBeVisible();
    await app.getByRole("button", { name: "Reproducir audio" }).click();
    await expect(app.getByRole("slider", { name: "Avanzar o retroceder el audio" })).toBeVisible();
    await expect(app.getByRole("button", { name: /^Velocidad/ })).toBeVisible();
  });

  test("el video se descarga al tocarlo, se ve con su texto y el navegador lo reproduce", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConMedios(app, pedidos);
    await app.getByRole("button", { name: "Reproducir video" }).first().click();
    const video = app.locator("video");
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.readyState >= 1 && el.videoWidth > 0)).toBe(true);
    await expect(app.getByText("El local por dentro")).toBeVisible();
    expect(pedidos).toEqual(["v3"]);
  });

  test("si WhatsApp ya no tiene el video, lo dice, conserva el texto y deja reintentar", async ({ app }) => {
    const pedidos: string[] = [];
    await abrirConMedios(app, pedidos);
    await app.getByRole("button", { name: "Reproducir video" }).nth(1).click();
    await expect(app.getByText("El archivo ya no está disponible en WhatsApp. Se ve en WhatsApp.")).toBeVisible();
    await expect(app.getByText("Este ya caducó")).toBeVisible();
    await app.getByRole("button", { name: "Reintentar" }).click();
    await expect.poll(() => pedidos.filter((p) => p === "v4").length).toBe(2);
  });

  test("un audio de antes de guardar el archivo conserva el aviso y no tiene reproductor", async ({ app }) => {
    await abrirConMedios(app, []);
    await expect(app.getByText("🎤 Audio · todavía no se muestra aquí")).toBeVisible();
  });
});
