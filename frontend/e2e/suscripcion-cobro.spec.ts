import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * A3 · Cobro con Bold: la pantalla «Suscripción» con el precio real, «Pagar», la vuelta de Bold y los comprobantes.
 * Corre en todos los anchos del proyecto, con el celular (375 px) y el computador (1366 px) como los que se revisan para el PR.
 * Bold no se llama de verdad: la API de cobro se simula en el navegador.
 */
const PAGO = {
  id: "pago-1",
  amountCop: 80_000,
  months: 1,
  periodStart: "2027-03-10T00:00:00.000Z",
  periodEnd: "2027-04-10T00:00:00.000Z",
  paidAt: "2027-03-10T15:00:00.000Z",
  createdAt: "2027-03-10T14:55:00.000Z",
  failureReason: null,
};

/** La web recibe una cuenta en prueba (o con el plan que se pida) sin tocar la base. */
async function conCuenta(page: Page, parche: Record<string, unknown>) {
  const sesion = JSON.parse(sesionDe("propietario"));
  sesion.user.isPlatformAdmin = false;
  sesion.user.accounts = sesion.user.accounts.map((c: object) => ({ ...c, ...parche }));
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
}

const enUnaSemana = () => new Date(Date.now() + 2 * 86_400_000).toISOString();
const resumen = (pagos: object[] = []) => ({ precioMensualCop: 80_000, meses: 1, pagos });
const boton = (page: Page) => page.getByRole("button", { name: /^Pagar/ });

test.describe("Suscripción: cobro con Bold", () => {
  test.use({ rol: "propietario" });

  test("muestra el precio real de 80.000 pesos al mes y el botón «Pagar» alcanza el toque (44 px)", async ({ app }) => {
    await conCuenta(app, { plan: "Demo", planVenceEl: enUnaSemana() });
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: resumen() }));
    await abrir(app, "/suscripcion");
    await expect(app.getByTestId("precio-mensual")).toContainText("80.000");
    await expect(boton(app)).toBeVisible();
    await expect(boton(app)).toContainText("80.000");
    const caja = (await boton(app).boundingBox())!;
    expect(caja.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    await expect(app.getByText("Precio por definir")).toHaveCount(0);
  });

  test("«Pagar» pide el pago y lleva a la página de Bold", async ({ app }) => {
    await conCuenta(app, { plan: "Demo", planVenceEl: enUnaSemana() });
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: resumen() }));
    let pedido = 0;
    await app.route("**/api/billing/checkout", (r) => {
      pedido++;
      return r.fulfill({ status: 201, json: { id: "pago-1", url: "https://checkout.bold.co/payment/LNK_prueba" } });
    });
    await app.route("https://checkout.bold.co/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>Bold simulado</h1>" }));
    await abrir(app, "/suscripcion");
    await boton(app).click();
    await expect(app).toHaveURL("https://checkout.bold.co/payment/LNK_prueba");
    expect(pedido).toBe(1);
  });

  test("si Bold no abre, avisa con palabras claras y deja reintentar", async ({ app }) => {
    await conCuenta(app, { plan: "Demo", planVenceEl: enUnaSemana() });
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: resumen() }));
    await app.route("**/api/billing/checkout", (r) => r.fulfill({ status: 503, json: { message: "El pago en línea todavía no está disponible. Inténtalo más tarde." } }));
    await abrir(app, "/suscripcion");
    await boton(app).click();
    await expect(app.getByRole("alert").filter({ hasText: "todavía no está disponible" })).toBeVisible();
    await expect(boton(app)).toBeEnabled();
  });

  test("al volver de Bold espera la confirmación y entonces muestra «Pago recibido» con su comprobante", async ({ app }) => {
    await conCuenta(app, { plan: "Demo", planVenceEl: enUnaSemana() });
    let consultas = 0;
    await app.route("**/api/billing/payments/pago-1", (r) => {
      consultas++;
      return r.fulfill({ json: { ...PAGO, status: consultas < 2 ? "PENDING" : "APPROVED" } });
    });
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: resumen(consultas < 2 ? [] : [{ ...PAGO, status: "APPROVED" }]) }));
    await abrir(app, "/suscripcion?pago=pago-1");
    await expect(app.getByText("Confirmando tu pago con Bold")).toBeVisible();
    await expect(app.getByText("Pago recibido")).toBeVisible({ timeout: 15_000 });
    await expect(app.getByTestId("comprobante").first()).toContainText("80.000");
    await expect(app.getByTestId("comprobante").first()).toContainText("Pagado");
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("volver de Bold NO marca el pago como recibido mientras el aviso firmado no llegue", async ({ app }) => {
    await conCuenta(app, { plan: "Demo", planVenceEl: enUnaSemana() });
    await app.route("**/api/billing/payments/pago-1", (r) => r.fulfill({ json: { ...PAGO, status: "PENDING", paidAt: null, periodEnd: null } }));
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: resumen() }));
    await abrir(app, "/suscripcion?pago=pago-1&bold-tx-status=approved");
    await expect(app.getByText("Confirmando tu pago con Bold")).toBeVisible();
    await expect(app.getByText("Pago recibido")).toHaveCount(0);
  });

  test("si Bold rechaza el cobro lo dice y deja pagar de nuevo", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: enUnaSemana() });
    await app.route("**/api/billing/payments/pago-1", (r) => r.fulfill({ json: { ...PAGO, status: "REJECTED", paidAt: null, periodEnd: null, failureReason: "Bold no pudo cobrar el pago" } }));
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: resumen([{ ...PAGO, status: "REJECTED", paidAt: null, periodEnd: null, failureReason: "Bold no pudo cobrar el pago" }]) }));
    await abrir(app, "/suscripcion?pago=pago-1");
    await expect(app.getByRole("alert").first()).toContainText("Bold no pudo cobrar");
    await expect(boton(app)).toBeEnabled();
  });

  test("los comprobantes son tarjetas: nada se desplaza de lado ni se corta", async ({ app }) => {
    await conCuenta(app, { plan: "Básico", planVenceEl: enUnaSemana() });
    const pagos = Array.from({ length: 4 }, (_, i) => ({ ...PAGO, id: `p${i}`, status: "APPROVED" }));
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: resumen(pagos) }));
    await abrir(app, "/suscripcion");
    await expect(app.getByTestId("comprobante")).toHaveCount(4);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });
});
