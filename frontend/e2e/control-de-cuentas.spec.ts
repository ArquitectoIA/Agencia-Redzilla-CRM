import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * A6 · Control de cuentas y pagos en «Empresas»: estado de cada cuenta (en prueba, activa, vencida, suspendida), días que le quedan,
 * historial de pagos y las tres acciones del equipo (extender la prueba, activar hasta una fecha, suspender), todas con motivo.
 * Usa la API real: cada prueba crea su propia empresa y actúa solo sobre ella. Se prueba en celular (375 px) y en computador (1366 px).
 */
const API = (process.env.E2E_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const esCelular = (p: Page) => (p.viewportSize()?.width ?? 0) < 768;
const tokenDe = (rol: "operador" | "gerente") => JSON.parse(sesionDe(rol)).accessToken as string;
const alto = async (loc: Locator) => (await loc.boundingBox())?.height ?? 0;
const dia = (desdeHoy: number) => new Date(Date.now() + desdeHoy * 86_400_000).toISOString().slice(0, 10);

async function llamar(request: APIRequestContext, metodo: "GET" | "POST" | "PATCH", ruta: string, data?: unknown, rol: "operador" | "gerente" = "operador") {
  return request.fetch(`${API}${ruta}`, { method: metodo, data, headers: { authorization: `Bearer ${tokenDe(rol)}` } });
}

/** Una empresa nueva y solo de esta prueba, con el plan y la fecha de renovación que pide cada caso. */
async function crearEmpresa(request: APIRequestContext, plan: "Demo" | "Básico", vence: string | null) {
  const sello = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const nombre = `A6 prueba ${sello}`;
  const agencias = (await (await llamar(request, "GET", "/admin/agencies")).json()) as { id: string }[];
  const creada = await llamar(request, "POST", "/admin/accounts", { agencyId: agencias[0]!.id, name: nombre, slug: `a6-${sello}`, ownerEmail: `a6-${sello}@prueba.test`, ownerName: "Dueña de prueba", ownerPassword: "Redzy2026!Prueba" });
  expect(creada.ok()).toBe(true);
  const id = ((await creada.json()) as { account: { id: string } }).account.id;
  await llamar(request, "PATCH", `/admin/accounts/${id}/plan`, { plan });
  await llamar(request, "PATCH", `/admin/accounts/${id}/plan-vence`, { vence });
  return { id, nombre };
}

/** La tarjeta (celular) o la fila de la tabla (computador) de una empresa. */
const contenedor = (p: Page, nombre: string) => (esCelular(p) ? p.getByTestId("tarjeta-empresa").filter({ hasText: nombre }) : p.getByRole("row").filter({ hasText: nombre }));

test.describe("Control de cuentas y pagos (A6)", () => {
  test.use({ rol: "operador" });

  test("cada empresa muestra su estado, los días que le quedan y la fecha, sin desplazar de lado", async ({ app, request }, info) => {
    const enPrueba = await crearEmpresa(request, "Demo", dia(3));
    const vencida = await crearEmpresa(request, "Básico", dia(-2));
    await abrir(app, "/admin/empresas");

    const prueba = contenedor(app, enPrueba.nombre);
    await expect(prueba.getByTestId("estado-cuenta")).toHaveText("En prueba");
    await expect(prueba.getByTestId("dias-de-cuenta")).toContainText(/Quedan [2-4] días/);
    await expect(prueba).toContainText("La prueba termina el");

    const venc = contenedor(app, vencida.nombre);
    await expect(venc.getByTestId("estado-cuenta")).toHaveText("Vencida");
    await expect(venc.getByTestId("dias-de-cuenta")).toContainText("Venció el");

    // Los tres botones se ven enteros (el texto no se corta ni se sale de su caja) y dentro de la pantalla, en celular y en computador.
    for (const nombre of [`Extender prueba de ${enPrueba.nombre}`, `Activar ${enPrueba.nombre}`, `Suspender ${enPrueba.nombre}`]) {
      const boton = app.getByRole("button", { name: nombre });
      await boton.scrollIntoViewIfNeeded();
      await expect(boton).toBeInViewport({ ratio: 1 });
      expect(await boton.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `texto cortado en «${nombre}»`).toBe(true);
    }
    if (esCelular(app)) {
      // Cada empresa es una tarjeta con su estado y sus tres botones: ninguna tabla ancha.
      await expect(app.locator("table:visible")).toHaveCount(0);
      for (const nombre of [`Extender prueba de ${enPrueba.nombre}`, `Activar ${enPrueba.nombre}`, `Suspender ${enPrueba.nombre}`, `Ver pagos de ${enPrueba.nombre}`]) {
        expect(await alto(app.getByRole("button", { name: nombre }))).toBeGreaterThanOrEqual(44);
      }
    } else {
      await expect(app.locator("table:visible")).toHaveCount(1);
    }
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await prueba.scrollIntoViewIfNeeded();
    await app.screenshot({ path: `e2e/capturas/control-cuentas/${info.project.name}-empresas.png` });
  });

  test("extender la prueba pide los días y el motivo, suma los días y los muestra", async ({ app, request }, info) => {
    const { nombre } = await crearEmpresa(request, "Demo", dia(2));
    await abrir(app, "/admin/empresas");
    const fila = contenedor(app, nombre);
    await expect(fila.getByTestId("dias-de-cuenta")).toContainText(/Quedan [1-3] días/);

    await app.getByRole("button", { name: `Extender prueba de ${nombre}` }).click();
    const ventana = app.getByRole("dialog", { name: "Extender la prueba" });
    await expect(ventana).toBeVisible();
    // El campo de días abre el teclado numérico; el motivo es de texto.
    await expect(ventana.getByLabel("Días que se suman")).toHaveAttribute("inputmode", "numeric");
    const confirmar = ventana.getByRole("button", { name: "Extender prueba" });
    // La ventana entra con una animación corta: se mide cuando ya terminó.
    await expect.poll(() => alto(confirmar)).toBeGreaterThanOrEqual(44);
    // Sin motivo no se puede: el botón queda apagado.
    await expect(confirmar).toBeDisabled();
    await ventana.getByLabel("Días que se suman").fill("7");
    await ventana.getByLabel("Motivo").fill("ok");
    await expect(confirmar).toBeDisabled();
    await ventana.getByLabel("Motivo").fill("Pidió más tiempo para probar");
    await expect(confirmar).toBeEnabled();
    if (esCelular(app)) {
      // En celular la ventana sube desde abajo, pegada al borde inferior, y el botón principal queda visible.
      const alturaPantalla = app.viewportSize()?.height ?? 0;
      await expect.poll(async () => Math.abs(((await ventana.boundingBox())?.y ?? 0) + ((await ventana.boundingBox())?.height ?? 0) - alturaPantalla)).toBeLessThanOrEqual(2);
      await expect(confirmar).toBeInViewport();
    }
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/control-cuentas/${info.project.name}-extender.png` });
    await confirmar.click();
    await expect(ventana).toBeHidden();
    await expect(fila.getByTestId("dias-de-cuenta")).toContainText(/Quedan [8-9] días/);
    await expect(fila.getByTestId("estado-cuenta")).toHaveText("En prueba");
  });

  test("activar deja la cuenta activa hasta la fecha que se escribe, con motivo", async ({ app, request }, info) => {
    const { nombre } = await crearEmpresa(request, "Demo", dia(-3));
    await abrir(app, "/admin/empresas");
    const fila = contenedor(app, nombre);
    await expect(fila.getByTestId("estado-cuenta")).toHaveText("Vencida");

    await app.getByRole("button", { name: `Activar ${nombre}` }).click();
    const ventana = app.getByRole("dialog", { name: "Activar empresa" });
    await expect(ventana).toBeVisible();
    const fecha = ventana.getByLabel("Activa hasta");
    await expect(fecha).toHaveAttribute("type", "date");
    await fecha.fill(dia(40));
    const confirmar = ventana.getByRole("button", { name: "Activar", exact: true });
    await expect(confirmar).toBeDisabled();
    await ventana.getByLabel("Motivo").fill("Pagó por transferencia");
    await expect(confirmar).toBeEnabled();
    await app.screenshot({ path: `e2e/capturas/control-cuentas/${info.project.name}-activar.png` });
    await confirmar.click();
    await expect(ventana).toBeHidden();
    await expect(fila.getByTestId("estado-cuenta")).toHaveText("Activa");
    await expect(fila.getByTestId("dias-de-cuenta")).toContainText(/Quedan (39|40|41) días/);
  });

  test("suspender pide el motivo, cancelar no cambia nada y después se puede activar de nuevo", async ({ app, request }, info) => {
    const { nombre } = await crearEmpresa(request, "Básico", dia(20));
    await abrir(app, "/admin/empresas");
    const fila = contenedor(app, nombre);
    await expect(fila.getByTestId("estado-cuenta")).toHaveText("Activa");

    await app.getByRole("button", { name: `Suspender ${nombre}` }).click();
    let ventana = app.getByRole("dialog", { name: "Suspender empresa" });
    await expect(ventana).toBeVisible();
    await ventana.getByRole("button", { name: "Cancelar" }).click();
    await expect(ventana).toBeHidden();
    await expect(fila.getByTestId("estado-cuenta")).toHaveText("Activa");

    await app.getByRole("button", { name: `Suspender ${nombre}` }).click();
    ventana = app.getByRole("dialog", { name: "Suspender empresa" });
    const confirmar = ventana.getByRole("button", { name: "Suspender", exact: true });
    await expect(confirmar).toBeDisabled();
    await ventana.getByLabel("Motivo").fill("Contracargo del pago de enero");
    await app.screenshot({ path: `e2e/capturas/control-cuentas/${info.project.name}-suspender.png` });
    await confirmar.click();
    await expect(ventana).toBeHidden();
    await expect(fila.getByTestId("estado-cuenta")).toHaveText("Suspendida");
    await expect(app.getByRole("button", { name: `Suspender ${nombre}` })).toBeDisabled();

    // Activar la deja de nuevo al día.
    await app.getByRole("button", { name: `Activar ${nombre}` }).click();
    const activar = app.getByRole("dialog", { name: "Activar empresa" });
    await activar.getByLabel("Motivo").fill("Se resolvió el contracargo");
    await activar.getByRole("button", { name: "Activar", exact: true }).click();
    await expect(activar).toBeHidden();
    await expect(fila.getByTestId("estado-cuenta")).toHaveText("Activa");
  });

  test("el historial de pagos se ve como tarjetas con su estado, valor y periodo", async ({ app, request }, info) => {
    const { id, nombre } = await crearEmpresa(request, "Básico", dia(20));
    const hoy = new Date().toISOString();
    await app.route(`**/api/admin/accounts/${id}/pagos`, (route) =>
      route.fulfill({
        json: {
          items: [
            { id: "p2", status: "REJECTED", amountCop: 80000, months: 1, reference: `rz-${id}-bb`, boldPaymentId: "bp-2", periodStart: null, periodEnd: null, paidAt: null, failureReason: "Fondos insuficientes", createdAt: hoy },
            { id: "p1", status: "APPROVED", amountCop: 240000, months: 3, reference: `rz-${id}-aa`, boldPaymentId: "bp-1", periodStart: hoy, periodEnd: hoy, paidAt: hoy, failureReason: null, createdAt: hoy },
          ],
        },
      }),
    );
    await abrir(app, "/admin/empresas");
    await app.getByRole("button", { name: `Ver pagos de ${nombre}` }).click();
    const ventana = app.getByRole("dialog", { name: "Pagos" });
    await expect(ventana).toBeVisible();
    await expect(ventana.getByTestId("pago-de-cuenta")).toHaveCount(2);
    await expect(ventana.getByText("Aprobado")).toBeVisible();
    await expect(ventana.getByText("Rechazado")).toBeVisible();
    await expect(ventana.getByText("Fondos insuficientes")).toBeVisible();
    await expect(ventana.getByText("3 meses")).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/control-cuentas/${info.project.name}-pagos.png` });
    expect(await alto(ventana.getByRole("button", { name: "Cerrar", exact: true }).last())).toBeGreaterThanOrEqual(44);
    await ventana.getByRole("button", { name: "Cerrar", exact: true }).last().click();
    await expect(ventana).toBeHidden();
  });

  test("una empresa sin pagos lo dice con claridad", async ({ app, request }) => {
    const { nombre } = await crearEmpresa(request, "Demo", dia(4));
    await abrir(app, "/admin/empresas");
    await app.getByRole("button", { name: `Ver pagos de ${nombre}` }).click();
    await expect(app.getByRole("dialog", { name: "Pagos" }).getByText("Esta empresa todavía no tiene pagos.")).toBeVisible();
  });

  test("el tope diario de IA se edita en «IA de la plataforma»: hay un enlace a esa pantalla", async ({ app }) => {
    await abrir(app, "/admin/empresas");
    const enlace = app.getByRole("link", { name: "Editar el tope de IA por plan" });
    await expect(enlace).toBeVisible();
    await enlace.click();
    await expect(app).toHaveURL(/\/admin\/ia-plataforma$/);
  });

  test("quien no es del equipo de la plataforma no puede ver pagos ni actuar sobre una empresa (403) y el servidor pide el motivo (400)", async ({ request }) => {
    const { id } = await crearEmpresa(request, "Demo", dia(4));
    for (const [metodo, ruta, cuerpo] of [
      ["GET", `/admin/accounts/${id}/pagos`, undefined],
      ["POST", `/admin/accounts/${id}/suspender`, { motivo: "Intento sin permiso" }],
      ["POST", `/admin/accounts/${id}/extender-prueba`, { dias: 3, motivo: "Intento sin permiso" }],
      ["POST", `/admin/accounts/${id}/activar`, { hasta: dia(30), motivo: "Intento sin permiso" }],
    ] as const) {
      expect((await llamar(request, metodo, ruta, cuerpo, "gerente")).status(), `${metodo} ${ruta}`).toBe(403);
    }
    // Sin motivo, el servidor no hace nada aunque el que llama sea del equipo.
    expect((await llamar(request, "POST", `/admin/accounts/${id}/suspender`, {})).status()).toBe(400);
    const lista = (await (await llamar(request, "GET", "/admin/accounts")).json()) as { id: string; estado: string }[];
    expect(lista.find((c) => c.id === id)?.estado).toBe("EN_PRUEBA");
  });
});
