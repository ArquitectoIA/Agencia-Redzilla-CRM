import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * D2 · Registro y deshacer de Redzy. Cada acción queda anotada en «Lo que hizo Redzy» con quién la aprobó; tras hacerla sale un
 * aviso abajo con «Deshacer» unos segundos (en celular también), y la lista lo ofrece donde se puede. Se corre en los seis anchos
 * (375 y 1366 px incluidos): nada se sale de lado, todo lo táctil mide al menos 44 px y el aviso no tapa el botón principal.
 */
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;
const alto = (page: Page) => page.viewportSize()?.height ?? 800;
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
/** Una acción de Redzy ya hecha, por la API, a nombre de un rol: un seguimiento (siempre se puede crear y deshacer). */
async function hacerSeguimiento(page: Page, rol: Rol, titulo: string) {
  const res = await page.request.post("/api/redzy/ejecutar", { headers: cabeceras(rol), data: { action: { type: "CREATE_FOLLOWUP", title: titulo, dueAt: new Date(Date.now() + 86_400_000).toISOString() } } });
  expect(res.status()).toBe(200);
  return (await res.json()) as { actionId: string };
}
const unico = (t: string) => `${t} ${Date.now()}${Math.floor(Math.random() * 1000)}`;

test.describe("Redzy · el aviso «Deshacer» tras cada acción", () => {
  test("sale abajo con «Deshacer», cabe, no tapa el botón principal y deshace con un toque", async ({ app }) => {
    const frase = unico("Crea un seguimiento e2e aviso");
    await abrirRedzy(app);
    await pedir(app, frase);
    await panel(app).getByRole("button", { name: "Sí, hazlo" }).click();
    const aviso = panel(app).getByTestId("redzy-aviso-deshacer");
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText("Creó el seguimiento");

    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    const caja = (await aviso.boundingBox())!;
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(ancho(app));
    expect(caja.y + caja.height).toBeLessThanOrEqual(alto(app));
    // Abajo: en la mitad de abajo de la pantalla.
    expect(caja.y).toBeGreaterThan(alto(app) / 2 - 150);
    const deshacer = aviso.getByRole("button", { name: "Deshacer" });
    const tam = (await deshacer.boundingBox())!;
    expect(tam.height).toBeGreaterThanOrEqual(44);
    expect(tam.width).toBeGreaterThanOrEqual(44);
    // No tapa el botón principal ni lo deja fuera de la pantalla.
    const principal = (await panel(app).getByRole("button", { name: "Pedirle otra cosa" }).boundingBox())!;
    expect(principal.y + principal.height).toBeLessThanOrEqual(alto(app));
    expect(caja.y + caja.height).toBeLessThanOrEqual(principal.y + 1);

    await deshacer.click();
    await expect(app.getByText("Listo: lo deshice.")).toBeVisible();
    await expect(aviso).toBeHidden();
    // En la lista queda como deshecha.
    await panel(app).getByRole("tab", { name: "Lo que hizo Redzy" }).click();
    await expect(panel(app).locator('[data-testid="redzy-accion"][data-estado="UNDONE"]').first()).toContainText("Creó el seguimiento");
  });

  test("a los pocos segundos el aviso se va, pero la acción sigue en la lista con su botón", async ({ app }) => {
    await app.clock.install();
    const frase = unico("Crea un seguimiento e2e tiempo");
    await abrirRedzy(app);
    await pedir(app, frase);
    await panel(app).getByRole("button", { name: "Sí, hazlo" }).click();
    const aviso = panel(app).getByTestId("redzy-aviso-deshacer");
    await expect(aviso).toBeVisible();
    await app.clock.fastForward(11_000);
    await expect(aviso).toBeHidden();
    await panel(app).getByRole("button", { name: "Ver lo que hice" }).click();
    const fila = panel(app).getByTestId("redzy-accion").first();
    await expect(fila).toContainText("Creó el seguimiento");
    await expect(fila.getByRole("button", { name: "Deshacer" })).toBeVisible();
  });

  test("pasados los 10 s no reaparece al volver de pestaña, aunque no se haya deshecho nada", async ({ app }) => {
    await app.clock.install();
    await abrirRedzy(app);
    await pedir(app, unico("Crea un seguimiento e2e vuelta tarde"));
    await panel(app).getByRole("button", { name: "Sí, hazlo" }).click();
    await expect(panel(app).getByTestId("redzy-aviso-deshacer")).toBeVisible();
    await panel(app).getByRole("tab", { name: "Lo que hizo Redzy" }).click();
    await app.clock.fastForward(11_000);
    await panel(app).getByRole("tab", { name: "Pedirle algo" }).click();
    await expect(panel(app).getByRole("button", { name: "Pedirle otra cosa" })).toBeVisible();
    await expect(panel(app).getByTestId("redzy-aviso-deshacer")).toHaveCount(0);
  });

  test("lo que no se puede recoger se avisa antes del «sí»: un mensaje programado que sale si llega la hora", async ({ app }) => {
    await abrirRedzy(app);
    await pedir(app, "Programa un mensaje para María Fernanda: «Hola, ¿sigues interesada?»");
    const tarjeta = panel(app).getByTestId("redzy-item").first();
    await expect(tarjeta).toContainText("ya no se puede recoger");
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });
});

test.describe("Redzy · «Lo que hizo Redzy»", () => {
  test("si se deshace desde la lista y se vuelve a «Pedirle algo», el aviso no ofrece de nuevo lo ya deshecho ni reinicia su cuenta", async ({ app }) => {
    const frase = unico("Crea un seguimiento e2e ida y vuelta");
    await abrirRedzy(app);
    await pedir(app, frase);
    await panel(app).getByRole("button", { name: "Sí, hazlo" }).click();
    await expect(panel(app).getByTestId("redzy-aviso-deshacer")).toBeVisible();
    await panel(app).getByRole("tab", { name: "Lo que hizo Redzy" }).click();
    const fila = panel(app).getByTestId("redzy-accion").filter({ hasText: "Creó el seguimiento" }).first();
    await fila.getByRole("button", { name: "Deshacer" }).click();
    await expect(fila).toHaveAttribute("data-estado", "UNDONE");
    await panel(app).getByRole("tab", { name: "Pedirle algo" }).click();
    await expect(panel(app).getByRole("button", { name: "Pedirle otra cosa" })).toBeVisible();
    await expect(panel(app).getByTestId("redzy-aviso-deshacer")).toHaveCount(0);
  });

  test("lista lo hecho con quién lo aprobó y se deshace desde ahí, sin salirse de lado", async ({ app }) => {
    const titulo = unico("e2e lista deshacer");
    await abrir(app, "/inicio");
    await hacerSeguimiento(app, "gerente", titulo);
    await botonDeRedzy(app).click();
    await panel(app).getByRole("tab", { name: "Lo que hizo Redzy" }).click();
    const fila = panel(app).getByTestId("redzy-accion").filter({ hasText: titulo }).first();
    await expect(fila).toBeVisible();
    await expect(fila).toContainText("Aprobó");
    await expect(fila).toContainText(/Afectó a 1 seguimiento/);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    // Los textos no se cortan: ninguna fila ni su texto se sale de la tarjeta.
    const cajaFila = (await fila.boundingBox())!;
    expect(cajaFila.x + cajaFila.width).toBeLessThanOrEqual(ancho(app));
    expect(await fila.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    const boton = fila.getByRole("button", { name: "Deshacer" });
    const tam = (await boton.boundingBox())!;
    expect(tam.height).toBeGreaterThanOrEqual(44);
    await boton.click();
    await expect(fila).toHaveAttribute("data-estado", "UNDONE");
    await expect(fila).toContainText("Deshecha por");
    await expect(fila.getByRole("button", { name: "Deshacer" })).toHaveCount(0);
  });

  test("la pestaña y todo lo táctil miden al menos 44 px y la lista vacía o llena cabe", async ({ app }) => {
    await abrirRedzy(app);
    for (const nombre of ["Pedirle algo", "Lo que hizo Redzy"]) {
      const c = (await panel(app).getByRole("tab", { name: nombre }).boundingBox())!;
      expect(c.height).toBeGreaterThanOrEqual(44);
      expect(c.x + c.width).toBeLessThanOrEqual(ancho(app));
    }
    await panel(app).getByRole("tab", { name: "Lo que hizo Redzy" }).click();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    await panel(app).getByRole("tab", { name: "Pedirle algo" }).click();
    await expect(panel(app).getByRole("textbox", { name: "Tarea para Redzy" })).toBeVisible();
  });
});

test.describe("Redzy · quién puede deshacer y otra cuenta", () => {
  test("el asesor no ve ni deshace lo del gerente; el dueño sí; otra empresa no entra", async ({ app }) => {
    const titulo = unico("e2e permisos deshacer");
    await abrir(app, "/inicio");
    const { actionId } = await hacerSeguimiento(app, "gerente", titulo);
    const url = `/api/redzy/acciones/${actionId}/deshacer`;

    // El asesor no la ve en su lista y no la puede deshacer (403); otra empresa ni la encuentra (404); el observador no entra.
    const delAsesor = (await (await app.request.get("/api/redzy/acciones", { headers: cabeceras("asesor") })).json()) as { items: { id: string }[] };
    expect(delAsesor.items.some((i) => i.id === actionId)).toBe(false);
    expect((await app.request.post(url, { headers: cabeceras("asesor"), data: {} })).status()).toBe(404);
    expect((await app.request.post(url, { headers: cabeceras("otraEmpresa"), data: {} })).status()).toBe(404);
    const deOtra = (await (await app.request.get("/api/redzy/acciones", { headers: cabeceras("otraEmpresa") })).json()) as { items: { id: string }[] };
    expect(deOtra.items.some((i) => i.id === actionId)).toBe(false);
    expect((await app.request.get("/api/redzy/acciones", { headers: cabeceras("observador") })).status()).toBe(403);
    expect((await app.request.get("/api/redzy/acciones")).status()).toBe(401);

    // El dueño sí puede deshacer lo de otra persona.
    const dueno = await app.request.post(url, { headers: cabeceras("propietario"), data: {} });
    expect(dueno.status()).toBe(200);
    expect(await dueno.json()).toMatchObject({ ok: true, undone: 1 });
    expect((await app.request.post(url, { headers: cabeceras("propietario"), data: {} })).status()).toBe(409);
  });

  test.describe("asesor", () => {
    test.use({ rol: "asesor" });
    test("el asesor ve y deshace lo suyo desde el panel", async ({ app }) => {
      const titulo = unico("e2e asesor deshacer");
      await abrir(app, "/inicio");
      await hacerSeguimiento(app, "asesor", titulo);
      await botonDeRedzy(app).click();
      await panel(app).getByRole("tab", { name: "Lo que hizo Redzy" }).click();
      const fila = panel(app).getByTestId("redzy-accion").filter({ hasText: titulo }).first();
      await expect(fila.getByRole("button", { name: "Deshacer" })).toBeVisible();
      await fila.getByRole("button", { name: "Deshacer" }).click();
      await expect(fila).toHaveAttribute("data-estado", "UNDONE");
    });
  });
});
