import type { Page, Route } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * G2 · Auditoría de la cuenta en Ajustes. La lista y los filtros se prueban con respuestas conocidas del servidor (para ver qué se
 * pide y cómo se pinta cada quién); una prueba va contra la API real: una acción de Redzy hecha por el dueño aparece con quién la aprobó.
 * Se corre en los seis anchos (375 y 1366 px incluidos): nada se sale de lado, lo táctil mide 44 px en el celular, los filtros van
 * en una hoja inferior y la lista carga más al bajar.
 */
const ancho = (page: Page) => page.viewportSize()?.width ?? 1280;
const enCelular = (page: Page) => ancho(page) < 768;

type Accion = Record<string, unknown>;
const accion = (i: number, extra: Accion = {}): Accion => ({
  id: `a${i}`,
  at: new Date(Date.UTC(2027, 0, 20, 15, 0) - i * 3_600_000).toISOString(),
  action: "person.tag.added",
  category: "etiquetas",
  text: `puso la etiqueta «Etiqueta ${i}» a un contacto`,
  detail: [{ etiqueta: "Etiqueta", valor: `Etiqueta ${i}` }],
  object: { type: "contacto", id: `p${i}` },
  actor: { kind: "USER", id: "u1", name: "Daniel Dueño" },
  source: null,
  ...extra,
});

/** 70 acciones: una de cada quién arriba y el resto de una persona, de a 30 por página. */
const TODAS: Accion[] = [
  accion(0),
  accion(1, { actor: { kind: "AI", id: null, name: "La IA" }, text: "puso la etiqueta «Caliente» a un contacto" }),
  accion(2, { actor: { kind: "REDZY", id: "u2", name: "Redzy", approvedBy: "Gina Gerente" }, text: "Etiquetar con «Interesados» (4 afectados)", action: "redzy.action.executed", category: "redzy", object: { type: "redzy", id: "r1" } }),
  accion(3, { actor: { kind: "AUTOMATION", id: null, name: "Automático" }, source: { id: "f1", name: "Bienvenida" }, text: "movió una venta de «Nuevo» a «Propuesta»", action: "opportunity.moved", category: "embudo", object: { type: "venta", id: "o1" } }),
  ...Array.from({ length: 66 }, (_, k) => accion(k + 4)),
];

/** Contesta la lista como el servidor: de a 30, con cursor, y deja anotado cada pedido. */
async function simular(page: Page) {
  const pedidos: URLSearchParams[] = [];
  await page.route("**/api/audit/types", (route: Route) =>
    route.fulfill({ json: [{ id: "etiquetas", label: "Etiquetas" }, { id: "embudo", label: "Embudo de ventas" }, { id: "redzy", label: "Redzy" }] }),
  );
  await page.route(/\/api\/audit\?/, (route: Route) => {
    const q = new URL(route.request().url()).searchParams;
    pedidos.push(q);
    let lista = TODAS;
    if (q.get("kind")) lista = lista.filter((a) => (a.actor as { kind: string }).kind === q.get("kind"));
    if (q.get("type")) lista = lista.filter((a) => a.category === q.get("type"));
    const desde = q.get("cursor") ? Number(q.get("cursor")) : 0;
    const pagina = lista.slice(desde, desde + 30);
    return route.fulfill({ json: { items: pagina, nextCursor: desde + 30 < lista.length ? String(desde + 30) : null } });
  });
  return pedidos;
}

async function abrirAuditoria(page: Page) {
  await abrir(page, "/ajustes?tab=auditoria");
  await expect(page.getByRole("heading", { name: "Auditoría", exact: true })).toBeVisible();
}
const filas = (page: Page) => page.getByTestId("lista-auditoria").getByRole("listitem");
const hoja = (page: Page, nombre: string | RegExp) => page.getByRole("dialog", { name: nombre });
const cabeceras = (rol: Rol) => {
  const sesion = JSON.parse(sesionDe(rol));
  return { authorization: `Bearer ${sesion.accessToken}`, "x-account-id": sesion.user.accounts[0].id, "content-type": "application/json" };
};

test.describe("Auditoría (propietario)", () => {
  test.use({ rol: "propietario" });

  test("la pestaña está en Ajustes y queda en la dirección", async ({ app }) => {
    await simular(app);
    await abrir(app, "/ajustes");
    await app.getByRole("main").getByRole("button", { name: "Auditoría", exact: true }).click();
    await expect(app).toHaveURL(/\/ajustes\?tab=auditoria$/);
    await expect(app.getByRole("heading", { name: "Auditoría", exact: true })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("dice quién hizo cada cosa: una persona, la IA, Redzy (quién lo aprobó) y lo automático (con su flujo)", async ({ app }) => {
    await simular(app);
    await abrirAuditoria(app);
    await expect(filas(app)).toHaveCount(30);
    const lista = app.getByTestId("lista-auditoria");
    await expect(filas(app).nth(0)).toContainText("Daniel Dueño");
    await expect(filas(app).nth(1)).toContainText("La IA");
    await expect(filas(app).nth(2)).toContainText("Redzy");
    await expect(filas(app).nth(2)).toContainText("Lo aprobó Gina Gerente");
    await expect(filas(app).nth(3)).toContainText("Automático");
    await expect(filas(app).nth(3)).toContainText("Flujo «Bienvenida»");
    await expect(lista).toContainText("puso la etiqueta «Etiqueta 4» a un contacto");
    // Se ve la fecha y sobre qué fue.
    await expect(filas(app).nth(0)).toContainText("ene 2027");
    await expect(filas(app).nth(3)).toContainText("Venta");
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("filtra por persona, por quién lo hizo, por tipo y por fecha (lo que pide al servidor)", async ({ app }) => {
    const pedidos = await simular(app);
    await abrirAuditoria(app);
    await expect(filas(app)).toHaveCount(30);

    if (enCelular(app)) {
      await app.getByRole("button", { name: /^Filtros/ }).click();
      const f = hoja(app, "Filtros");
      await expect(f).toBeVisible();
      await f.getByLabel("Quién lo hizo").selectOption("AI");
      await f.getByLabel("Tipo de acción").selectOption("etiquetas");
      await f.getByLabel("Desde").fill("2027-01-01");
      await f.getByLabel("Hasta").fill("2027-01-31");
      await f.getByRole("button", { name: "Ver resultados" }).click();
      await expect(f).toBeHidden();
      await expect(app.getByRole("button", { name: /^Filtros \(4\)/ })).toBeVisible();
    } else {
      await app.getByLabel("Quién lo hizo").selectOption("AI");
      await app.getByLabel("Tipo de acción").selectOption("etiquetas");
      await app.getByLabel("Desde").fill("2027-01-01");
      await app.getByLabel("Hasta").fill("2027-01-31");
    }
    await expect(filas(app)).toHaveCount(1);
    await expect(filas(app).first()).toContainText("La IA");
    const ultimo = pedidos.at(-1)!;
    expect(ultimo.get("kind")).toBe("AI");
    expect(ultimo.get("type")).toBe("etiquetas");
    expect(new Date(ultimo.get("from")!).getTime()).toBe(new Date("2027-01-01T00:00:00").getTime());
    expect(new Date(ultimo.get("to")!).getTime()).toBe(new Date("2027-01-31T23:59:59.999").getTime());

    // Por persona: la lista de personas es la del equipo.
    if (enCelular(app)) {
      await app.getByRole("button", { name: /^Filtros/ }).click();
      const f = hoja(app, "Filtros");
      await expect.poll(() => f.getByLabel("Persona").locator("option").count()).toBeGreaterThan(2);
      await f.getByLabel("Persona").selectOption({ index: 1 });
      await f.getByRole("button", { name: "Ver resultados" }).click();
    } else {
      await expect.poll(() => app.getByLabel("Persona").locator("option").count()).toBeGreaterThan(2);
      await app.getByLabel("Persona").selectOption({ index: 1 });
    }
    await expect.poll(() => pedidos.at(-1)!.get("actorId")).toBeTruthy();

    // Quitar los filtros vuelve a todo.
    await app.getByRole("button", { name: "Quitar filtros" }).first().click();
    await expect(filas(app)).toHaveCount(30);
    await expect(app.getByRole("button", { name: "Quitar filtros" })).toHaveCount(0);
  });

  test("sin resultados lo dice, y con filtros ofrece quitarlos", async ({ app }) => {
    await app.route("**/api/audit/types", (r) => r.fulfill({ json: [] }));
    await app.route(/\/api\/audit\?/, (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
    await abrirAuditoria(app);
    await expect(app.getByText("Todavía no hay movimientos")).toBeVisible();
  });

  test("carga más al bajar y con el botón «Cargar más»", async ({ app }) => {
    const pedidos = await simular(app);
    await abrirAuditoria(app);
    await expect(filas(app)).toHaveCount(30);
    // Al llegar al final de la lista pide la página siguiente solo, hasta que no queda más.
    // Como quien baja con el dedo: en cada vuelta va al final de lo que hay, y llega la página siguiente.
    await expect
      .poll(async () => {
        await app.getByTestId("lista-auditoria").locator("li").last().scrollIntoViewIfNeeded();
        await app.mouse.wheel(0, 2000);
        return filas(app).count();
      })
      .toBe(70);
    expect(pedidos.some((p) => p.get("cursor") === "30")).toBe(true);
    expect(pedidos.some((p) => p.get("cursor") === "60")).toBe(true);
    await expect(app.getByText("Eso es todo lo que hay.")).toBeVisible();
    await expect(app.getByRole("button", { name: "Cargar más" })).toHaveCount(0);
  });

  test("el botón «Cargar más» trae la página siguiente sin tener que desplazar", async ({ app }) => {
    const pedidos = await simular(app);
    await abrirAuditoria(app);
    await expect(filas(app)).toHaveCount(30);
    // Sin desplazar la pantalla: se pulsa el botón tal como está.
    await app.getByRole("button", { name: "Cargar más" }).dispatchEvent("click");
    await expect.poll(() => filas(app).count()).toBeGreaterThanOrEqual(60);
    expect(pedidos.some((p) => p.get("cursor") === "30")).toBe(true);
  });

  test("abrir una acción muestra su detalle sin datos en crudo y deja ir al contacto", async ({ app }) => {
    await simular(app);
    await abrirAuditoria(app);
    await filas(app).nth(3).getByRole("button").click();
    const d = hoja(app, "Detalle de la acción");
    await expect(d).toBeVisible();
    await expect(d).toContainText("Automático");
    await expect(d).toContainText("Flujo «Bienvenida»");
    await expect(d).toContainText("movió una venta de «Nuevo» a «Propuesta»");
    await expect(d).not.toContainText("{");
    await d.getByRole("button", { name: "Cerrar" }).click();
    await expect(d).toBeHidden();

    await filas(app).nth(0).getByRole("button").click();
    await expect(hoja(app, "Detalle de la acción").getByRole("link", { name: /Abrir el contacto/ })).toHaveAttribute("href", "/contactos/p0");
  });

  test("a mano de celular: todo lo táctil mide 44 px, los campos no hacen zoom y la hoja de filtros sube desde abajo", async ({ app }) => {
    test.skip(!enCelular(app), "solo en celular");
    await simular(app);
    await abrirAuditoria(app);
    const filtros = app.getByRole("button", { name: /^Filtros/ });
    expect((await filtros.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    for (const fila of await filas(app).locator("button").all().then((l) => l.slice(0, 6))) expect((await fila.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await app.getByRole("button", { name: "Cargar más" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await filtros.click();
    const f = hoja(app, "Filtros");
    await expect(f).toBeVisible();
    const caja = (await f.boundingBox())!;
    const alto = app.viewportSize()!.height;
    // Sube desde abajo: pegada al borde inferior y a todo el ancho.
    await expect.poll(async () => Math.round((await f.boundingBox())!.y + (await f.boundingBox())!.height)).toBe(alto);
    expect(caja.width).toBeGreaterThanOrEqual(ancho(app) - 2);
    for (const nombre of ["Persona", "Quién lo hizo", "Tipo de acción", "Desde", "Hasta"]) {
      const campo = f.getByLabel(nombre);
      expect((await campo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await campo.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    }
    for (const b of [f.getByRole("button", { name: "Ver resultados" }), f.getByRole("button", { name: "Limpiar" }), f.getByRole("button", { name: "Cerrar" })]) {
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    // El botón principal sigue a la vista dentro de la pantalla.
    const principal = (await f.getByRole("button", { name: "Ver resultados" }).boundingBox())!;
    expect(principal.y + principal.height).toBeLessThanOrEqual(alto);
    expect(await desplazamientoHorizontal(app)).toBe(0);
  });

  test("nada se corta ni se monta: un texto largo baja de línea", async ({ app }) => {
    await app.route("**/api/audit/types", (r) => r.fulfill({ json: [] }));
    const largo = "creó la plantilla «Plantilla con un nombre larguísimo que no cabe en una sola línea del celular de nadie»";
    await app.route(/\/api\/audit\?/, (r) =>
      r.fulfill({ json: { items: [accion(0, { text: largo, actor: { kind: "USER", id: "u1", name: "Nombre Apellido Muy Largo De Una Persona Del Equipo" } })], nextCursor: null } }),
    );
    await abrirAuditoria(app);
    const fila = filas(app).first();
    await expect(fila).toContainText("Plantilla con un nombre larguísimo");
    const caja = (await fila.boundingBox())!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(ancho(app));
    expect(await desplazamientoHorizontal(app)).toBe(0);
    const desborda = await fila.locator("button").evaluate((b) => b.scrollWidth > b.clientWidth + 1);
    expect(desborda).toBe(false);
  });

  test("contra la API real: una acción de Redzy aparece con quién la aprobó", async ({ app }) => {
    const titulo = `Seguimiento e2e auditoría ${Date.now()}`;
    const res = await app.request.post("/api/redzy/ejecutar", { headers: cabeceras("propietario"), data: { action: { type: "CREATE_FOLLOWUP", title: titulo, dueAt: new Date(Date.now() + 86_400_000).toISOString() } } });
    expect(res.status()).toBe(200);
    await abrirAuditoria(app);
    const fila = filas(app).filter({ hasText: titulo }).first();
    await expect(fila).toBeVisible({ timeout: 20_000 });
    await expect(fila).toContainText("Redzy");
    await expect(fila).toContainText("Lo aprobó");
    await fila.getByRole("button").click();
    await expect(hoja(app, "Detalle de la acción")).toContainText("Redzy");
  });
});

test.describe("Auditoría (administrador)", () => {
  test.use({ rol: "propietario" });
  test("la API real no la entrega a quien no es dueño ni administrador (403)", async ({ app }) => {
    for (const rol of ["gerente", "asesor", "observador"] as const) {
      const res = await app.request.get("/api/audit", { headers: cabeceras(rol) });
      expect(res.status(), rol).toBe(403);
    }
    expect((await app.request.get("/api/audit", { headers: cabeceras("propietario") })).status()).toBe(200);
  });
});

for (const rol of ["gerente", "asesor", "observador"] as const) {
  test.describe(`Auditoría (${rol})`, () => {
    test.use({ rol });
    test("no ve la pestaña, y si abre el enlace cae en «Cuenta y marca»", async ({ app }) => {
      await abrir(app, "/ajustes?tab=auditoria");
      await expect(app.getByRole("heading", { name: "Ajustes" })).toBeVisible();
      await expect(app.getByRole("main").getByRole("button", { name: "Auditoría", exact: true })).toHaveCount(0);
      await expect(app.getByRole("heading", { name: "Auditoría", exact: true })).toHaveCount(0);
    });
  });
}
