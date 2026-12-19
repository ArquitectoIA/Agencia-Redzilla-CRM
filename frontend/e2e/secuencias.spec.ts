import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * E1 · Secuencias de seguimiento (módulo M8). La secuencia es una lista vertical de pasos; cada paso se edita en una hoja
 * inferior (en celular sube desde abajo, a todo el ancho). Se prueba en celular y en computador con la API simulada: lo que
 * se envía de verdad lo prueba el backend.
 */
type Paso = { waitDays: number; text: string; templateName: string; templateLanguage?: string };
const PASOS: Paso[] = [
  { waitDays: 0, text: "Hola, te escribo para saber si pudiste revisar la propuesta que te enviamos con todos los detalles del servicio", templateName: "seguimiento", templateLanguage: "es" },
  { waitDays: 3, text: "¿Quedó alguna duda?", templateName: "seguimiento", templateLanguage: "es" },
];
const secuencia = { id: "seq1", name: "Seguimiento a cotizaciones", isActive: true, tagId: null, channelId: null, activatedAt: null, steps: PASOS };
const plantilla = { id: "t1", name: "seguimiento", language: "es", category: "MARKETING", body: "Hola {{1}}", status: "APPROVED", wabaId: "w", structure: { slots: [{ key: "body.1" }], needsMedia: false, unsupported: false } };
const inscripcion = (o: object) => ({ id: "n1", personId: "p1", personName: "Ana Pérez", status: "ACTIVE", source: "MANUAL", stepIndex: 0, nextRunAt: new Date(Date.now() + 86_400_000).toISOString(), stopReason: null, lastError: null, startedAt: new Date().toISOString(), ...o });

const esCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

async function simular(page: Page) {
  const guardados: { steps: Paso[]; name: string }[] = [];
  const inscritos: { personIds: string[] }[] = [];
  const sacados: string[] = [];
  await page.route("**/api/templates", (r) => r.fulfill({ json: [plantilla] }));
  await page.route("**/api/sequences**", (r) => {
    const url = new URL(r.request().url());
    const metodo = r.request().method();
    const ruta = url.pathname.replace(/^\/api\/sequences/, "");
    if (ruta === "" && metodo === "GET") return r.fulfill({ json: [{ ...secuencia, steps: undefined, stepCount: 2, activeCount: 1 }, { ...secuencia, id: "seq2", name: "Reactivar clientes que dejaron de escribirnos hace mucho tiempo", isActive: false, steps: undefined, stepCount: 4, activeCount: 0 }] });
    if (ruta === "/seq1" && metodo === "GET") return r.fulfill({ json: secuencia });
    if (ruta === "/seq1" && metodo === "PATCH") {
      const cuerpo = r.request().postDataJSON();
      if (cuerpo.steps) guardados.push(cuerpo);
      return r.fulfill({ json: { ...secuencia, ...cuerpo } });
    }
    if (ruta === "/seq1/enrollments") return r.fulfill({ json: [inscripcion({}), inscripcion({ id: "n2", personName: "Luis", status: "STOPPED", stopReason: "REPLIED" })] });
    if (ruta === "/seq1/enroll") {
      inscritos.push(r.request().postDataJSON());
      return r.fulfill({ json: { enrolled: 1, skipped: { notFound: 0, optedOut: 0, blocked: 0, alreadyIn: 0 } } });
    }
    if (ruta === "/seq1/enrollments/n1/stop") {
      sacados.push("n1");
      return r.fulfill({ status: 204, body: "" });
    }
    return r.fulfill({ json: [] });
  });
  return { guardados, inscritos, sacados };
}

async function medidas(page: Page, ambito = page.getByRole("main")) {
  for (const control of await ambito.locator("button, a[href], select, input:not([type=hidden])").all()) {
    if (!(await control.isVisible())) continue;
    const caja = await control.boundingBox();
    const quien = (await control.innerText().catch(() => "")) || (await control.getAttribute("aria-label")) || (await control.getAttribute("type"));
    expect(caja?.height ?? 0, `«${quien}» mide ${caja?.height}`).toBeGreaterThanOrEqual(44);
  }
}

test.describe("Secuencias (E1)", () => {
  test("la lista muestra cada secuencia con su estado, sin desbordar y con botones de 44 px", async ({ app }) => {
    await simular(app);
    await abrir(app, "/secuencias");
    const lista = app.getByRole("list", { name: "Secuencias" });
    await expect(lista.getByText("Seguimiento a cotizaciones")).toBeVisible();
    await expect(lista.getByText("2 pasos · 1 contacto en curso")).toBeVisible();
    await expect(lista.getByRole("button", { name: "Apagar" })).toBeVisible();
    await expect(lista.getByRole("button", { name: "Encender" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    if (esCelular(app)) await medidas(app, lista);
    // El nombre largo baja de línea y no se corta.
    const largo = lista.getByText(/Reactivar clientes/);
    expect(await largo.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  });

  test("encender una secuencia apagada manda el cambio", async ({ app }) => {
    await simular(app);
    const cambios: unknown[] = [];
    await app.route("**/api/sequences/seq2", (r) => {
      cambios.push(r.request().postDataJSON());
      return r.fulfill({ json: {} });
    });
    await abrir(app, "/secuencias");
    await app.getByRole("button", { name: "Encender" }).click();
    await expect.poll(() => cambios).toEqual([{ isActive: true }]);
  });

  test("la secuencia es una lista vertical de pasos con su espera y su plantilla de respaldo", async ({ app }) => {
    await simular(app);
    await abrir(app, "/secuencias/seq1");
    const pasos = app.getByRole("list", { name: "Pasos de la secuencia" }).getByRole("button");
    await expect(pasos).toHaveCount(2);
    await expect(pasos.nth(0)).toContainText("Paso 1");
    await expect(pasos.nth(0)).toContainText("Enseguida");
    await expect(pasos.nth(1)).toContainText("3 días después del paso anterior");
    await expect(pasos.nth(1)).toContainText("plantilla «seguimiento»");
    // Uno debajo de otro, nada de lado.
    const a = (await pasos.nth(0).boundingBox())!;
    const b = (await pasos.nth(1).boundingBox())!;
    expect(b.y).toBeGreaterThan(a.y + a.height - 1);
    expect(Math.abs(a.x - b.x)).toBeLessThan(2);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    for (const t of await pasos.locator("span.break-words").all()) expect(await t.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  });

  test("todo lo que se toca mide al menos 44 px de alto en celular", async ({ app }) => {
    test.skip(!esCelular(app), "Solo en celular");
    await simular(app);
    await abrir(app, "/secuencias/seq1");
    await expect(app.getByRole("list", { name: "Contactos en la secuencia" })).toBeVisible();
    await medidas(app);
  });

  test("el paso se edita en una hoja inferior y lo editado se guarda", async ({ app }) => {
    await simular(app).then(async (s) => {
      await abrir(app, "/secuencias/seq1");
      await app.getByRole("list", { name: "Pasos de la secuencia" }).getByRole("button").nth(1).click();
      const hoja = app.getByRole("dialog");
      await expect(hoja).toBeVisible();
      if (esCelular(app)) {
        // Sube desde abajo, a todo el ancho, con el botón principal a la vista.
        const caja = (await hoja.boundingBox())!;
        const { width, height } = app.viewportSize()!;
        expect(caja.x).toBeLessThanOrEqual(0.5);
        expect(caja.width).toBeGreaterThanOrEqual(width - 1);
        expect(caja.y + caja.height).toBeGreaterThanOrEqual(height - 1);
        await expect(hoja.getByRole("button", { name: "Listo" })).toBeInViewport();
      }
      // Los días piden teclado de números; el mensaje, de texto.
      const dias = hoja.getByRole("spinbutton");
      await expect(dias).toHaveAttribute("inputmode", "numeric");
      await dias.fill("7");
      await hoja.getByRole("textbox").fill("Última vez que te escribo por este tema");
      await hoja.getByRole("button", { name: "Listo" }).click();
      await expect(hoja).toHaveCount(0);
      await expect(app.getByText("7 días después del paso anterior")).toBeVisible();
      await app.getByRole("button", { name: "Guardar" }).click();
      await expect.poll(() => s.guardados.length).toBe(1);
      expect(s.guardados[0]!.steps[1]).toMatchObject({ waitDays: 7, text: "Última vez que te escribo por este tema", templateName: "seguimiento" });
      expect(s.guardados[0]!.steps).toHaveLength(2);
    });
  });

  test("agrega un paso al final y quita otro", async ({ app }) => {
    const s = await simular(app);
    await abrir(app, "/secuencias/seq1");
    await app.getByRole("button", { name: "Agregar paso" }).click();
    const hoja = app.getByRole("dialog");
    await expect(hoja.getByRole("heading", { name: "Paso 3" })).toBeVisible();
    await hoja.getByRole("textbox").fill("Paso nuevo");
    await hoja.getByRole("combobox").selectOption({ label: "seguimiento · es" });
    await hoja.getByRole("button", { name: "Listo" }).click();
    await app.getByRole("list", { name: "Pasos de la secuencia" }).getByRole("button").nth(0).click();
    await app.getByRole("dialog").getByRole("button", { name: "Quitar paso" }).click();
    await app.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(() => s.guardados.length).toBe(1);
    expect(s.guardados[0]!.steps.map((p) => p.text)).toEqual(["¿Quedó alguna duda?", "Paso nuevo"]);
  });

  test("un paso sin mensaje o sin plantilla avisa y no se guarda", async ({ app }) => {
    const s = await simular(app);
    await abrir(app, "/secuencias/seq1");
    await app.getByRole("button", { name: "Agregar paso" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Listo" }).click();
    await expect(app.getByText("Falta completar")).toBeVisible();
    await app.getByRole("button", { name: "Guardar" }).click();
    await expect(app.getByText("Cada paso necesita su mensaje y su plantilla de respaldo").first()).toBeVisible();
    expect(s.guardados).toHaveLength(0);
  });

  test("la hoja se cierra con el botón Cerrar", async ({ app }) => {
    await simular(app);
    await abrir(app, "/secuencias/seq1");
    await app.getByRole("list", { name: "Pasos de la secuencia" }).getByRole("button").first().click();
    const cerrar = app.getByRole("dialog").getByRole("button", { name: "Cerrar" });
    if (esCelular(app)) expect((await cerrar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await cerrar.click();
    await expect(app.getByRole("dialog")).toHaveCount(0);
  });

  test("muestra quién está dentro y por qué se detuvo; se puede sacar a mano a quien sigue en curso", async ({ app }) => {
    const s = await simular(app);
    await abrir(app, "/secuencias/seq1");
    const gente = app.getByRole("list", { name: "Contactos en la secuencia" });
    await expect(gente.getByText("Ana Pérez")).toBeVisible();
    await expect(gente.getByText("Respondió")).toBeVisible();
    await expect(gente.getByRole("button", { name: "Sacar" })).toHaveCount(1);
    await gente.getByRole("button", { name: "Sacar" }).click();
    await expect.poll(() => s.sacados).toEqual(["n1"]);
  });

  test("se inscriben contactos eligiéndolos en una hoja, con el botón principal siempre visible", async ({ app }) => {
    const s = await simular(app);
    await app.route("**/api/contacts?**", (r) =>
      r.fulfill({ json: { items: [{ id: "p9", name: "Marta Gómez", tags: [], identifiers: [{ type: "PHONE", value: "+573001112233" }], assigneeIds: [] }], nextCursor: null, total: 1 } }),
    );
    await abrir(app, "/secuencias/seq1");
    await app.getByRole("button", { name: "Inscribir contactos" }).click();
    const hoja = app.getByRole("dialog");
    await expect(hoja.getByRole("searchbox", { name: "Buscar contacto" })).toHaveAttribute("inputmode", "search");
    const principal = hoja.getByRole("button", { name: /^Inscribir/ });
    await expect(principal).toBeDisabled();
    await hoja.getByText("Marta Gómez").click();
    await expect(principal).toBeEnabled();
    await expect(principal).toBeInViewport();
    if (esCelular(app)) expect((await principal.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await principal.click();
    await expect.poll(() => s.inscritos).toEqual([{ personIds: ["p9"] }]);
    await expect(app.getByText("1 inscrito")).toBeVisible();
  });

  test("«Secuencias» está en el menú y el gerente puede entrar", async ({ app }) => {
    await simular(app);
    await abrir(app, "/inicio");
    if (esCelular(app)) await app.getByRole("button", { name: "Más secciones y perfil" }).click();
    await expect(app.getByRole(esCelular(app) ? "menuitem" : "link", { name: "Secuencias" }).first()).toBeVisible();
  });
});
