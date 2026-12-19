import type { APIRequestContext, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * A7 · Soporte dedicado en el administrador: pendientes de grupo, número de asistencia y videos de «Aprende».
 * Se prueba en celular (375 px) y en computador (1366 px), entre otros. Número y videos usan la API real; los grupos pendientes
 * se simulan porque solo nacen con un pago real de Bold (el servidor lo prueba en `soporte.e2e-spec.ts`).
 */
const API = (process.env.E2E_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const TEMA = "prueba-a7";
const esCelular = (p: Page) => (p.viewportSize()?.width ?? 0) < 768;
const tokenDe = (rol: "operador" | "gerente") => JSON.parse(sesionDe(rol)).accessToken as string;
const alto = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())?.height ?? 0;

async function api(request: APIRequestContext, metodo: "get" | "put" | "post" | "delete", ruta: string, data?: unknown) {
  return request.fetch(`${API}${ruta}`, { method: metodo.toUpperCase(), data, headers: { authorization: `Bearer ${tokenDe("operador")}` } });
}
async function limpiar(request: APIRequestContext) {
  const r = await api(request, "get", "/admin/soporte/videos");
  for (const v of ((await r.json()).items ?? []) as { id: string; tema: string }[]) if (v.tema.startsWith(TEMA)) await api(request, "delete", `/admin/soporte/videos/${v.id}`);
  await api(request, "put", "/admin/soporte/asistencia", { numero: "" });
}

test.describe("Soporte del administrador", () => {
  test.use({ rol: "operador" });
  test.afterEach(async ({ request }) => limpiar(request));

  test("«Soporte» está en el menú del administrador y lleva a su pantalla", async ({ app }, info) => {
    await abrir(app, "/admin/empresas");
    if (esCelular(app)) {
      await app.getByRole("button", { name: "Más secciones y perfil" }).click();
      const entrada = app.getByRole("menuitem", { name: "Soporte" });
      await expect(entrada).toBeVisible();
      expect(await alto(entrada)).toBeGreaterThanOrEqual(44);
      await entrada.click();
    } else {
      await app.getByRole("link", { name: "Soporte" }).click();
    }
    await expect(app).toHaveURL(/\/admin\/soporte$/);
    await expect(app.getByRole("heading", { name: "Soporte", level: 1 })).toBeVisible();
    for (const t of ["Grupos de soporte", "Número de WhatsApp de asistencia", "Videos de capacitación"]) await expect(app.getByText(t, { exact: true })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/soporte/${info.project.name}-pantalla.png`, fullPage: true });
  });

  test.describe("grupos pendientes", () => {
    type Grupo = { accountId: string; cuenta: string; plan: string; estado: "PENDING" | "CREATED"; url: string | null; pendienteDesde: string; creadoEl: string | null };
    const ahora = new Date().toISOString();
    const grupos = (): Grupo[] => [
      { accountId: "c-uno", cuenta: "Clínica Sonrisa", plan: "Básico", estado: "PENDING", url: null, pendienteDesde: ahora, creadoEl: null },
      { accountId: "c-dos", cuenta: "Tienda Verde con un nombre bastante largo para probar que baja de línea", plan: "Básico", estado: "PENDING", url: null, pendienteDesde: ahora, creadoEl: null },
      { accountId: "c-tres", cuenta: "Café Andino", plan: "Básico", estado: "CREATED", url: "https://chat.whatsapp.com/Andino01", pendienteDesde: ahora, creadoEl: ahora },
    ];

    test("pegar el enlace marca el grupo como creado: campo de enlaces, botón de 44 px y sin desplazar de lado", async ({ app }, info) => {
      const estado = grupos();
      const envios: unknown[] = [];
      await app.route("**/api/admin/soporte/grupos**", async (route) => {
        const peticion = route.request();
        if (peticion.method() === "PUT") {
          const cuerpo = peticion.postDataJSON() as { url: string };
          envios.push({ id: peticion.url().split("/").pop(), ...cuerpo });
          const g = estado.find((x) => peticion.url().endsWith(x.accountId))!;
          Object.assign(g, { estado: "CREATED", url: cuerpo.url, creadoEl: ahora });
          return route.fulfill({ json: { accountId: g.accountId, estado: "CREATED", url: cuerpo.url } });
        }
        return route.fulfill({ json: estado });
      });
      await abrir(app, "/admin/soporte");
      await expect(app.getByTestId("grupo-pendiente")).toHaveCount(2);
      await expect(app.getByTestId("grupo-creado")).toHaveCount(1);
      expect(await desplazamientoHorizontal(app)).toBe(0);

      const tarjeta = app.getByTestId("grupo-pendiente").first();
      const campo = tarjeta.getByRole("textbox", { name: /Enlace del grupo de Clínica Sonrisa/ });
      await expect(campo).toHaveAttribute("type", "url");
      await expect(campo).toHaveAttribute("inputmode", "url");
      const guardar = tarjeta.getByRole("button", { name: /Guardar enlace de Clínica Sonrisa/ });
      expect(await alto(guardar)).toBeGreaterThanOrEqual(44);
      expect(await alto(campo)).toBeGreaterThanOrEqual(44);
      await expect(guardar).toBeDisabled();

      await campo.fill("https://otro-sitio.com/grupo");
      await expect(tarjeta.getByText("Debe empezar por https://chat.whatsapp.com/")).toBeVisible();
      await expect(guardar).toBeDisabled();
      await app.screenshot({ path: `e2e/capturas/soporte/${info.project.name}-grupos.png`, fullPage: true });

      await campo.fill("https://chat.whatsapp.com/ClinicaSonrisa77");
      await expect(guardar).toBeEnabled();
      await guardar.click();
      await expect.poll(() => envios.length).toBe(1);
      expect(envios[0]).toEqual({ id: "c-uno", url: "https://chat.whatsapp.com/ClinicaSonrisa77" });
      await expect(app.getByTestId("grupo-pendiente")).toHaveCount(1);
      await expect(app.getByTestId("grupo-creado")).toHaveCount(2);
      expect(await desplazamientoHorizontal(app)).toBe(0);
    });

    test("un grupo ya creado se abre y su enlace se puede cambiar", async ({ app }) => {
      await app.route("**/api/admin/soporte/grupos**", (route) => route.fulfill({ json: grupos() }));
      await abrir(app, "/admin/soporte");
      const creado = app.getByTestId("grupo-creado");
      const abrirGrupo = creado.getByRole("link", { name: "Abrir el grupo de Café Andino" });
      await expect(abrirGrupo).toHaveAttribute("href", "https://chat.whatsapp.com/Andino01");
      await expect(abrirGrupo).toHaveAttribute("rel", /noopener/);
      expect(await alto(abrirGrupo)).toBeGreaterThanOrEqual(44);
      await creado.getByRole("button", { name: "Cambiar el enlace de Café Andino" }).click();
      await expect(creado.getByRole("textbox", { name: /Enlace del grupo de Café Andino/ })).toHaveValue("https://chat.whatsapp.com/Andino01");
    });

    test("sin pendientes lo dice con claridad", async ({ app }) => {
      await app.route("**/api/admin/soporte/grupos**", (route) => route.fulfill({ json: [] }));
      await abrir(app, "/admin/soporte");
      await expect(app.getByText("No hay grupos por crear")).toBeVisible();
    });
  });

  test("número de asistencia: valida, se guarda y los clientes lo usan en «Ayuda»", async ({ app, request }) => {
    await abrir(app, "/admin/soporte");
    const campo = app.getByRole("textbox", { name: /Número con indicativo/ });
    await expect(campo).toHaveAttribute("inputmode", "tel");
    const guardar = app.getByRole("button", { name: "Guardar número" });
    expect(await alto(guardar)).toBeGreaterThanOrEqual(44);
    await campo.fill("123");
    await expect(app.getByText("de 8 a 15 dígitos")).toBeVisible();
    await expect(guardar).toBeDisabled();
    await campo.fill("+57 300 998 8877");
    await guardar.click();
    await expect(app.getByText("Número de asistencia guardado")).toBeVisible();
    expect(await (await request.get(`${API}/soporte/asistencia`)).json()).toEqual({ numero: "573009988877" });
  });

  test.describe("videos", () => {
    test("agregar, ordenar, editar y borrar; la hoja sube desde abajo en el celular y el botón queda a la vista", async ({ app }, info) => {
      await abrir(app, "/admin/soporte");
      await app.getByRole("button", { name: "Agregar video" }).click();
      const hoja = app.getByRole("dialog", { name: "Agregar video" });
      await expect(hoja).toBeVisible();
      const guardar = hoja.getByRole("button", { name: "Guardar video" });
      await expect(guardar).toBeDisabled();
      await hoja.getByLabel("Título").fill("Conectar tu WhatsApp");
      await hoja.getByLabel("Tema").fill(`${TEMA} Primeros pasos`);
      const enlace = hoja.getByLabel("Enlace del video");
      await expect(enlace).toHaveAttribute("inputmode", "url");
      await enlace.fill("http://inseguro.co/v");
      await expect(hoja.getByText("Debe empezar por https://")).toBeVisible();
      await expect(guardar).toBeDisabled();
      await enlace.fill("https://youtu.be/dQw4w9WgXcQ");
      await expect(hoja.getByText("Se verá dentro de la app.")).toBeVisible();
      if (esCelular(app)) {
        const caja = (await hoja.boundingBox())!;
        expect(Math.round(caja.y + caja.height)).toBeGreaterThanOrEqual((app.viewportSize()?.height ?? 0) - 2);
        expect(Math.round(caja.width)).toBeLessThanOrEqual(app.viewportSize()!.width);
      }
      const b = (await guardar.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.y + b.height).toBeLessThanOrEqual(app.viewportSize()!.height);
      await app.screenshot({ path: `e2e/capturas/soporte/${info.project.name}-video-hoja.png` });
      await guardar.click();
      await expect(hoja).toBeHidden();

      const primero = app.getByTestId("video-de-capacitacion").filter({ hasText: "Conectar tu WhatsApp" });
      await expect(primero).toBeVisible();
      await expect(primero).toContainText(`${TEMA} Primeros pasos`);

      // Un segundo video y el orden.
      await app.getByRole("button", { name: "Agregar video" }).click();
      const hoja2 = app.getByRole("dialog", { name: "Agregar video" });
      await hoja2.getByLabel("Título").fill("El embudo");
      await hoja2.getByLabel("Tema").fill(`${TEMA} Ventas`);
      await hoja2.getByLabel("Enlace del video").fill("https://example.com/embudo");
      await expect(hoja2.getByText("No es de YouTube ni Vimeo")).toBeVisible();
      await hoja2.getByRole("button", { name: "Guardar video" }).click();
      await expect(hoja2).toBeHidden();
      const mios = app.getByTestId("video-de-capacitacion").filter({ hasText: TEMA });
      await expect(mios).toHaveCount(2);
      await app.getByRole("button", { name: "Subir El embudo" }).click();
      await expect(mios.first()).toContainText("El embudo");
      for (const nombre of ["Subir El embudo", "Bajar El embudo", "Editar El embudo", "Borrar El embudo"]) expect(await alto(app.getByRole("button", { name: nombre }))).toBeGreaterThanOrEqual(44);
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await app.screenshot({ path: `e2e/capturas/soporte/${info.project.name}-videos.png`, fullPage: true });

      // Editar.
      await app.getByRole("button", { name: "Editar El embudo" }).click();
      const edicion = app.getByRole("dialog", { name: "Editar video" });
      await expect(edicion.getByLabel("Título")).toHaveValue("El embudo");
      await edicion.getByLabel("Título").fill("El embudo de ventas");
      await edicion.getByRole("button", { name: "Guardar video" }).click();
      await expect(app.getByTestId("video-de-capacitacion").filter({ hasText: "El embudo de ventas" })).toBeVisible();

      // Borrar: pide confirmar y cancelar no borra.
      await app.getByRole("button", { name: "Borrar El embudo de ventas" }).click();
      const confirmar = app.getByRole("dialog", { name: "Borrar video" });
      await expect(confirmar).toBeVisible();
      if (esCelular(app)) {
        const alturaPantalla = app.viewportSize()!.height;
        await expect.poll(async () => Math.abs(Math.round((await confirmar.boundingBox())!.y + (await confirmar.boundingBox())!.height) - alturaPantalla)).toBeLessThanOrEqual(2);
      }
      await confirmar.getByRole("button", { name: "Cancelar" }).click();
      await expect(confirmar).toBeHidden();
      await expect(mios).toHaveCount(2);
      await app.getByRole("button", { name: "Borrar El embudo de ventas" }).click();
      await app.getByRole("dialog", { name: "Borrar video" }).getByRole("button", { name: "Borrar", exact: true }).click();
      await expect(mios).toHaveCount(1);
    });
  });
});

test.describe("lo que ve el cliente", () => {
  test.use({ rol: "gerente" });
  test.afterEach(async ({ request }) => limpiar(request));

  test("los videos del administrador salen en «Aprende» y el número del panel llega al botón de WhatsApp", async ({ app, request }) => {
    await api(request, "put", "/admin/soporte/asistencia", { numero: "573001234567" });
    await api(request, "post", "/admin/soporte/videos", { titulo: "Video de prueba A7", tema: `${TEMA} Tema`, url: "https://youtu.be/dQw4w9WgXcQ" });
    await abrir(app, "/contactos");
    // «Ayuda» es una página (C1): el botón de la barra es un enlace y lo que antes era la ventana es el contenido principal.
    await app.getByRole("link", { name: "Ayuda", exact: true }).click();
    await expect(app).toHaveURL(/\/ayuda$/);
    const panel = app.getByRole("main");
    await expect(panel.getByRole("link", { name: "Escribir por WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/573001234567\?text=/);
    await expect(panel.getByRole("group", { name: `${TEMA} Tema` })).toBeVisible();
    await expect(panel.getByRole("button", { name: /Video de prueba A7/ })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });
});

/** El número que el equipo guarda en el panel manda en TODOS los enlaces de asistencia (ingreso, Perfil, Pagar), no solo en «Ayuda». */
test.describe("el número del panel llega a todos los enlaces de asistencia", () => {
  const NUMERO_PANEL = "573005550000";
  const simularNumero = async (page: Page) => {
    await page.route("**/api/soporte/asistencia", (route) => route.fulfill({ json: { numero: NUMERO_PANEL } }));
  };
  const usaElDelPanel = (href: string | null) => expect(href?.startsWith(`https://wa.me/${NUMERO_PANEL}?text=`)).toBe(true);

  test("pantalla de ingreso", async ({ page }) => {
    await simularNumero(page);
    await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 401, json: { message: "sin sesión" } }));
    await page.goto("/login");
    const enlace = page.getByRole("link", { name: /Necesitas ayuda/ });
    await expect(enlace).toBeVisible();
    await expect.poll(() => enlace.getAttribute("href")).toContain(NUMERO_PANEL);
    usaElDelPanel(await enlace.getAttribute("href"));
  });

  test.describe("con sesión de gerente", () => {
    test.use({ rol: "gerente" });

    test("pantalla de pago (cuenta bloqueada)", async ({ app }) => {
      await simularNumero(app);
      const sesion = JSON.parse(sesionDe("gerente"));
      sesion.user.isPlatformAdmin = false;
      sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, plan: "DEMO", planVenceEl: "2020-01-01T00:00:00.000Z" }));
      await app.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
      await abrir(app, "/bandeja");
      const enlace = app.getByTestId("pantalla-bloqueada").getByRole("link", { name: "Escribir a asistencia" });
      await expect(enlace).toBeVisible();
      await expect.poll(() => enlace.getAttribute("href")).toContain(NUMERO_PANEL);
      usaElDelPanel(await enlace.getAttribute("href"));
    });

    test("menú de Perfil → Soporte", async ({ app, context }) => {
      test.skip(esCelular(app), "El menú «Menú de mi perfil» es de la barra lateral del computador.");
      await simularNumero(app);
      await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "ok" }));
      await abrir(app, "/bandeja");
      await expect.poll(async () => (await app.evaluate(() => document.title)) !== "").toBe(true);
      await app.getByRole("button", { name: "Menú de mi perfil" }).click();
      const [nueva] = await Promise.all([context.waitForEvent("page"), app.getByRole("menuitem", { name: "Soporte" }).click()]);
      await nueva.waitForURL(/wa\.me/);
      usaElDelPanel(nueva.url());
    });
  });
});
