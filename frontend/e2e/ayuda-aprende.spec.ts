import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * C5 · «Aprende» dentro de la ventana «Ayuda»: videos por tema que se ven sin salir de la app, se marcan como vistos
 * y, sin videos, muestran el tutorial de conexión. La lista de videos (A7) y los reproductores se simulan; «visto» es real.
 */
const VIDEOS = [
  { id: "e2e-c5-uno", titulo: "Conecta tu WhatsApp", tema: "Primeros pasos", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
  { id: "e2e-c5-dos", titulo: "Usa la bandeja", tema: "Primeros pasos", url: "https://vimeo.com/76979871" },
  { id: "e2e-c5-tres", titulo: "Crea tu primera difusión con un título bastante largo para comprobar que baja de línea y no se corta", tema: "Difusiones", url: "https://youtu.be/dQw4w9WgXcQ" },
];
const IDS = VIDEOS.map((v) => v.id);

const celular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const abrirAyuda = async (page: Page) => {
  await page.getByRole("button", { name: "Ayuda", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Ayuda" });
  await expect(panel).toBeVisible();
  // Espera a que termine la animación de apertura: antes de eso la ventana todavía mide menos.
  await expect.poll(async () => Math.round((await panel.boundingBox())!.width * 10) / 10, { intervals: [50, 100, 200] }).toBe(await panel.evaluate((e) => (e as HTMLElement).offsetWidth));
  return panel;
};

/** Los reproductores de afuera no se cargan: se les contesta una página vacía. */
async function sinInternet(page: Page) {
  await page.route(/youtube-nocookie\.com|player\.vimeo\.com/, (route) => route.fulfill({ contentType: "text/html", body: "<html><body style='margin:0;background:#000'></body></html>" }));
}
const conVideos = async (page: Page, items: unknown[] = VIDEOS) => {
  await sinInternet(page);
  await page.route("**/api/ayuda/videos", (route) => route.fulfill({ json: { items } }));
};

/** Borra las marcas de estas pruebas de la base, para que cada una parta de cero. */
async function limpiar(page: Page) {
  const sesion = JSON.parse(sesionDe("gerente"));
  const base = new URL(process.env.E2E_API_URL ?? "http://localhost:4000/api").toString().replace(/\/$/, "");
  for (const id of IDS) {
    await page.request.delete(`${base}/ayuda/videos-vistos/${id}`, { headers: { authorization: `Bearer ${sesion.accessToken}`, "x-account-id": sesion.user.accounts[0].id } });
  }
}

test.describe("Aprende", () => {
  test.beforeEach(async ({ app }) => limpiar(app));
  test.afterEach(async ({ app }) => limpiar(app));

  test("sin videos muestra el tutorial de conexión, paso a paso, sin desbordar", async ({ app }) => {
    await app.route("**/api/ayuda/videos", (route) => route.fulfill({ status: 404, json: { message: "Not Found" } }));
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    await expect(panel.getByRole("heading", { name: "Aprende" })).toBeVisible();
    await expect(panel.getByText("Aún no hay videos")).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Cómo conectar tu WhatsApp" })).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveCount(5);
    await expect(panel.getByRole("link", { name: "Escribir por WhatsApp" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    const caja = (await panel.boundingBox())!;
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(app.viewportSize()!.width);
  });

  test("lista los videos por tema, con el avance", async ({ app }) => {
    await conVideos(app);
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    await expect(panel.getByRole("group", { name: "Primeros pasos" }).getByRole("button")).toHaveCount(2);
    await expect(panel.getByRole("group", { name: "Difusiones" }).getByRole("button")).toHaveCount(1);
    await expect(panel.getByText("0 de 3 vistos")).toBeVisible();
    await expect(panel.locator("iframe")).toHaveCount(0);
  });

  test("el video se reproduce dentro de la app, a todo el ancho, y se cierra con otro toque", async ({ app }) => {
    await conVideos(app);
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    await panel.getByRole("button", { name: /Conecta tu WhatsApp/ }).click();
    const marco = panel.locator("iframe");
    await expect(marco).toHaveCount(1);
    await expect(marco).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    await expect(marco).toHaveAttribute("title", "Video: Conecta tu WhatsApp");
    const m = (await marco.boundingBox())!;
    const p = (await panel.boundingBox())!;
    // Ocupa el ancho de la ventana menos su margen interior (24 px por lado), y se ve en 16:9.
    expect(m.width).toBeGreaterThanOrEqual(p.width - 52);
    expect(Math.abs(m.width / m.height - 16 / 9)).toBeLessThan(0.05);
    expect(m.x + m.width).toBeLessThanOrEqual(app.viewportSize()!.width);
    expect(app.url()).toContain("/bandeja");
    // Abrir otro cierra el anterior.
    await panel.getByRole("button", { name: /Usa la bandeja/ }).click();
    await expect(marco).toHaveCount(1);
    await expect(marco).toHaveAttribute("src", /^https:\/\/player\.vimeo\.com\/video\/76979871/);
    await panel.getByRole("button", { name: /Usa la bandeja/ }).click();
    await expect(marco).toHaveCount(0);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("marcar como visto se ve al instante (menos de 400 ms) y se conserva al volver a abrir", async ({ app }) => {
    await conVideos(app);
    await abrir(app, "/bandeja");
    let panel = await abrirAyuda(app);
    await panel.getByRole("button", { name: /Conecta tu WhatsApp/ }).click();
    // El servidor tarda 1,2 s: si la marca se ve antes de 400 ms es porque la interfaz no espera la respuesta.
    await app.route("**/api/ayuda/videos-vistos/*", async (route) => {
      if (route.request().method() === "PUT") await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });
    const guardado = app.waitForResponse((r) => r.request().method() === "PUT" && r.url().includes("/ayuda/videos-vistos/"));
    await panel.getByRole("button", { name: "Marcar como visto" }).click();
    const antes = Date.now();
    await expect(panel.getByText("1 de 3 vistos")).toBeVisible({ timeout: 400 });
    expect(Date.now() - antes).toBeLessThan(400);
    await expect(panel.getByRole("button", { name: /quitar la marca/ })).toHaveAttribute("aria-pressed", "true");
    // Cuando el servidor responde, la marca ya está guardada.
    expect((await guardado).ok()).toBe(true);
    await app.unroute("**/api/ayuda/videos-vistos/*");
    // Recarga la página: lo guardó el servidor.
    await app.reload();
    panel = await abrirAyuda(app);
    await expect(panel.getByText("1 de 3 vistos")).toBeVisible();
    await panel.getByRole("button", { name: /Conecta tu WhatsApp/ }).click();
    await panel.getByRole("button", { name: /quitar la marca/ }).click();
    await expect(panel.getByText("0 de 3 vistos")).toBeVisible();
  });

  test("un enlace que no es de YouTube ni Vimeo no se incrusta: se ofrece abrirlo", async ({ app }) => {
    await conVideos(app, [{ id: "e2e-c5-uno", titulo: "Video raro", tema: "Otros", url: "https://ejemplo.com/video" }]);
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    await panel.getByRole("button", { name: /Video raro/ }).click();
    await expect(panel.locator("iframe")).toHaveCount(0);
    const enlace = panel.getByRole("link", { name: /Abrir el video en otra pestaña/ });
    await expect(enlace).toHaveAttribute("rel", /noopener/);
    await expect(enlace).toHaveAttribute("target", "_blank");
  });

  test("un enlace que no es https (javascript:, http:) nunca se vuelve enlace ni video", async ({ app }) => {
    await conVideos(app, [
      { id: "e2e-c5-uno", titulo: "Video con script", tema: "Otros", url: "javascript:alert(1)" },
      { id: "e2e-c5-dos", titulo: "Video sin cifrar", tema: "Otros", url: "http://ejemplo.com/video" },
    ]);
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    for (const nombre of [/Video con script/, /Video sin cifrar/]) {
      await panel.getByRole("button", { name: nombre }).click();
      await expect(panel.getByText("Este video no se puede reproducir ahora.")).toBeVisible();
      await expect(panel.locator("iframe")).toHaveCount(0);
      await expect(panel.getByRole("link", { name: /Abrir el video/ })).toHaveCount(0);
    }
  });

  test("si el servidor falla al marcar, la marca se deshace y avisa", async ({ app }) => {
    await conVideos(app);
    await app.route("**/api/ayuda/videos-vistos/*", (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { message: "No se pudo guardar" } }) : route.continue()));
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    await panel.getByRole("button", { name: /Conecta tu WhatsApp/ }).click();
    await panel.getByRole("button", { name: "Marcar como visto" }).click();
    await expect(app.getByText("No se pudo guardar")).toBeVisible();
    await expect(panel.getByText("0 de 3 vistos")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Marcar como visto" })).toHaveAttribute("aria-pressed", "false");
  });

  test("con una lista vacía o un error del servidor se ve el aviso que corresponde", async ({ app }) => {
    await app.route("**/api/ayuda/videos", (route) => route.fulfill({ json: { items: [] } }));
    await abrir(app, "/bandeja");
    let panel = await abrirAyuda(app);
    await expect(panel.getByText("Aún no hay videos")).toBeVisible();
    await app.unroute("**/api/ayuda/videos");
    await app.route("**/api/ayuda/videos", (route) => route.fulfill({ status: 500, json: { message: "falló" } }));
    await app.reload();
    panel = await abrirAyuda(app);
    await expect(panel.getByRole("alert")).toContainText("No se pudieron cargar los videos");
  });

  test("con la cuenta bloqueada por falta de pago «Aprende» sigue a la vista y reproduce", async ({ app }) => {
    const sesion = JSON.parse(sesionDe("gerente"));
    sesion.user.isPlatformAdmin = false;
    sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, plan: "Básico", planVenceEl: new Date(Date.now() - 5 * 86_400_000).toISOString() }));
    await app.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
    await conVideos(app);
    await abrir(app, "/bandeja");
    await expect(app.getByTestId("pantalla-bloqueada")).toBeVisible();
    const panel = await abrirAyuda(app);
    await expect(panel.getByRole("heading", { name: "Aprende" })).toBeVisible();
    await expect(panel.getByText("0 de 3 vistos")).toBeVisible();
    await panel.getByRole("button", { name: /Conecta tu WhatsApp/ }).click();
    await expect(panel.locator("iframe")).toHaveCount(1);
  });

  test("todo toque mide al menos 44 px, el texto largo baja de línea y nada se desplaza de lado", async ({ app }) => {
    await conVideos(app);
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    await panel.getByRole("button", { name: /Crea tu primera difusión/ }).click();
    for (const boton of await panel.getByRole("button").all()) {
      const caja = await boton.boundingBox();
      if (caja) expect(caja.height, (await boton.textContent()) ?? "").toBeGreaterThanOrEqual(celular(app) ? 44 : 40);
    }
    const fila = (await panel.getByRole("button", { name: /Crea tu primera difusión/ }).boundingBox())!;
    expect(fila.height).toBeGreaterThan(44);
    const sobra = await panel.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(sobra).toBeLessThanOrEqual(0);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("en el celular la ventana sube desde abajo y se cierra con un botón claro", async ({ app }) => {
    test.skip(!celular(app), "Solo en celular");
    await conVideos(app);
    await abrir(app, "/bandeja");
    const panel = await abrirAyuda(app);
    const caja = (await panel.boundingBox())!;
    const { width, height } = app.viewportSize()!;
    expect(Math.round(caja.width)).toBe(width);
    expect(Math.round(caja.y + caja.height)).toBe(height);
    const cerrar = panel.getByRole("button", { name: "Cerrar" });
    expect((await cerrar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await cerrar.click();
    await expect(panel).toBeHidden();
  });

  test("una cuenta sin sesión no ve videos vistos ajenos: la API rechaza sin credenciales", async ({ app }) => {
    const base = (process.env.E2E_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
    const r = await app.request.get(`${base}/ayuda/videos-vistos`);
    expect(r.status()).toBe(401);
  });
});
