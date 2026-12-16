import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * A5 · Límites del plan: las barras de uso de «Suscripción», el aviso al llegar al 80 % y el mensaje al llegar al tope.
 * Corre en todos los anchos del proyecto, con el celular (375 px) y el computador (1366 px) como los que se revisan para el PR.
 */
const limite = (key: string, used: number, max: number) => {
  const percent = Math.min(100, Math.round((used * 100) / max));
  return { key, used, max, percent, level: used >= max ? "full" : percent >= 80 ? "warning" : "ok" };
};
const uso = (canales: number, personas: number, contactos: number) => ({
  plan: "Básico",
  limits: [limite("channels", canales, 1), limite("users", personas, 3), limite("contacts", contactos, 5000)],
});
const RESUMEN = { precioMensualCop: 80_000, meses: 1, pagos: [] };

async function conUso(page: Page, cuerpo: object) {
  await page.route("**/api/billing/subscription", (r) => r.fulfill({ json: RESUMEN }));
  await page.route("**/api/billing/limits", (r) => r.fulfill({ json: cuerpo }));
}

test.describe("Suscripción: uso del plan", () => {
  test.use({ rol: "propietario" });

  test("tres barras apiladas, legibles, sin avisos cuando hay espacio y sin desplazarse de lado", async ({ app }) => {
    await conUso(app, uso(0, 1, 120));
    await abrir(app, "/suscripcion");
    const seccion = app.getByTestId("uso-del-plan");
    await expect(seccion).toBeVisible();
    for (const k of ["channels", "users", "contacts"]) await expect(app.getByTestId(`uso-${k}`)).toHaveAttribute("data-nivel", "ok");
    await expect(app.getByTestId("uso-contacts")).toContainText("120 de 5.000");
    await expect(app.getByTestId("uso-users")).toContainText("1 de 3");
    await expect(app.getByTestId("aviso-80")).toHaveCount(0);
    await expect(app.getByTestId("aviso-tope")).toHaveCount(0);
    // Apiladas: cada barra queda debajo de la anterior y dentro de la pantalla.
    const cajas = await Promise.all(["channels", "users", "contacts"].map(async (k) => (await app.getByTestId(`uso-${k}`).boundingBox())!));
    const ancho = app.viewportSize()!.width;
    cajas.forEach((c, i) => {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(ancho);
      if (i) expect(c.y).toBeGreaterThan(cajas[i - 1].y + cajas[i - 1].height - 1);
    });
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    // Los textos no se cortan: ninguno es más ancho que su caja.
    const cortados = await seccion.evaluate((el) => [...el.querySelectorAll<HTMLElement>("p, span")].filter((t) => t.scrollWidth > t.clientWidth + 1).length);
    expect(cortados).toBe(0);
  });

  test("al llegar al 80 % avisa con palabras y muestra la barra en alerta", async ({ app }) => {
    await conUso(app, uso(0, 1, 4000));
    await abrir(app, "/suscripcion");
    await expect(app.getByTestId("aviso-80")).toContainText("80 %");
    await expect(app.getByTestId("aviso-80")).toContainText("contactos activos");
    await expect(app.getByTestId("uso-contacts")).toHaveAttribute("data-nivel", "warning");
    await expect(app.getByTestId("uso-contacts")).toContainText("Casi lleno");
    const boton = app.getByRole("link", { name: /Escribir a asistencia/ });
    await expect(boton).toBeVisible();
    expect((await boton.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("al llegar al tope dice qué se alcanzó y cómo seguir, y nada se pierde", async ({ app }) => {
    await conUso(app, uso(1, 3, 5000));
    await abrir(app, "/suscripcion");
    const aviso = app.getByTestId("aviso-tope");
    await expect(aviso).toContainText("Llegaste al tope");
    await expect(aviso).toContainText("números de WhatsApp");
    await expect(aviso).toContainText("personas del equipo");
    await expect(aviso).toContainText("contactos activos");
    await expect(aviso).toContainText("No se pierde nada");
    await expect(aviso).toContainText("asistencia");
    for (const k of ["channels", "users", "contacts"]) {
      await expect(app.getByTestId(`uso-${k}`)).toHaveAttribute("data-nivel", "full");
      await expect(app.getByTestId(`uso-${k}`)).toContainText("Tope alcanzado");
    }
    const barra = app.getByRole("progressbar", { name: /Contactos activos: 5\.000 de 5\.000/ });
    await expect(barra).toHaveAttribute("aria-valuenow", "5000");
    const boton = app.getByRole("link", { name: /Escribir a asistencia/ });
    expect((await boton.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("con la API real muestra las tres barras de la cuenta", async ({ app }) => {
    await abrir(app, "/suscripcion");
    await expect(app.getByTestId("uso-del-plan")).toBeVisible();
    await expect(app.getByRole("progressbar")).toHaveCount(3);
  });

  test("si falla la consulta de uso, la pantalla de pago sigue entera", async ({ app }) => {
    await app.route("**/api/billing/subscription", (r) => r.fulfill({ json: RESUMEN }));
    await app.route("**/api/billing/limits", (r) => r.fulfill({ status: 500, json: { message: "error" } }));
    await abrir(app, "/suscripcion");
    await expect(app.getByRole("button", { name: /^Pagar/ })).toBeVisible();
    await expect(app.getByTestId("uso-del-plan")).toHaveCount(0);
  });
});
