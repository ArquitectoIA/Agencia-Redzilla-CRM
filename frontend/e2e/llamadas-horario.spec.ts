import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Horario de llamadas por número (plan llamadas-fase-1-entrantes, T020; AC13 y AC14). El servidor se finge en el navegador:
 * dos números, cada uno con su propio horario guardado. Que otra cuenta o un asesor no puedan tocarlo está en
 * backend/src/modules/channels/channels.llamadas.spec.ts y channels.controller.llamadas.spec.ts.
 */
const numero = (id: string, name: string) => ({ id, type: "WHATSAPP", name, externalId: id, displayIdentifier: "+57 300 000 0000", status: "CONNECTED", settings: { simulated: false }, lastMessageAt: null, hasCredentials: true, hasServiceWindow: true, wabaId: "1145969935083691" });
const A = numero("e2e_num_a", "Ventas");
const B = numero("e2e_num_b", "Soporte");

const inicial = { activo: false, zonaHoraria: "America/Bogota", dias: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"].map((dia) => ({ dia, abre: "0800", cierra: "1800" })) };

async function prepararCanales(page: Page) {
  const guardados: Record<string, typeof inicial> = { [A.id]: structuredClone(inicial), [B.id]: structuredClone(inicial) };
  const envios: { id: string; cuerpo: typeof inicial }[] = [];
  await page.route("**/api/channels", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: [A, B] });
  });
  await page.route("**/api/channels/*/llamadas", async (route) => {
    const id = route.request().url().split("/channels/")[1]!.split("/")[0]!;
    if (route.request().method() === "PUT") {
      const cuerpo = route.request().postDataJSON();
      envios.push({ id, cuerpo });
      guardados[id] = cuerpo;
      return route.fulfill({ json: cuerpo });
    }
    await route.fulfill({ json: guardados[id] });
  });
  await abrir(page, "/ajustes");
  await page.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
  return envios;
}

const abrirHorario = (page: Page, nombre: string) => page.getByRole("button", { name: `Llamadas de ${nombre}` }).click();
const ventana = (page: Page) => page.getByRole("dialog", { name: "Llamadas" });

test.describe("Horario de llamadas por número (gerente)", () => {
  test("cambia los días de un número, recarga y ve lo mismo; el otro número no cambia", async ({ app }) => {
    const envios = await prepararCanales(app);
    await abrirHorario(app, "Ventas");
    await expect(ventana(app).getByRole("switch", { name: "Recibir llamadas" })).not.toBeChecked();
    await expect(ventana(app).getByLabel("Lunes: abre")).toHaveValue("08:00");
    await expect(ventana(app).getByRole("switch", { name: "Sábado atiende" })).not.toBeChecked();

    await ventana(app).getByRole("switch", { name: "Recibir llamadas" }).click();
    await ventana(app).getByRole("switch", { name: "Sábado atiende" }).click();
    await ventana(app).getByLabel("Sábado: abre").fill("09:00");
    await ventana(app).getByLabel("Sábado: cierra").fill("13:00");
    await ventana(app).getByRole("switch", { name: "Viernes atiende" }).click();
    expect(await ventana(app).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await ventana(app).getByRole("button", { name: "Guardar horario" }).click();
    await expect(ventana(app)).toHaveCount(0);

    expect(envios).toHaveLength(1);
    expect(envios[0]!.id).toBe(A.id);
    expect(envios[0]!.cuerpo.activo).toBe(true);
    expect(envios[0]!.cuerpo.dias.map((d) => d.dia)).toEqual(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "SATURDAY"]);
    expect(envios[0]!.cuerpo.dias.at(-1)).toEqual({ dia: "SATURDAY", abre: "0900", cierra: "1300" });

    await app.reload();
    await app.getByRole("main").getByRole("button", { name: "Canales", exact: true }).click();
    await abrirHorario(app, "Ventas");
    await expect(ventana(app).getByRole("switch", { name: "Recibir llamadas" })).toBeChecked();
    await expect(ventana(app).getByLabel("Sábado: cierra")).toHaveValue("13:00");
    await expect(ventana(app).getByRole("switch", { name: "Viernes atiende" })).not.toBeChecked();
    await app.keyboard.press("Escape");

    await abrirHorario(app, "Soporte");
    await expect(ventana(app).getByRole("switch", { name: "Recibir llamadas" })).not.toBeChecked();
    await expect(ventana(app).getByRole("switch", { name: "Viernes atiende" })).toBeChecked();
    await expect(ventana(app).getByRole("switch", { name: "Sábado atiende" })).not.toBeChecked();
  });

  test("no deja guardar un día que cierra antes de abrir", async ({ app }) => {
    const envios = await prepararCanales(app);
    await abrirHorario(app, "Ventas");
    await ventana(app).getByLabel("Lunes: cierra").fill("07:00");
    await expect(ventana(app).getByRole("alert")).toContainText("Lunes");
    await expect(ventana(app).getByRole("button", { name: "Guardar horario" })).toBeDisabled();
    expect(envios).toHaveLength(0);
  });
});

test.describe("Horario de llamadas (asesor)", () => {
  test.use({ rol: "asesor" });
  test("el asesor no ve el botón de llamadas", async ({ app }) => {
    await prepararCanales(app);
    await expect(app.getByRole("button", { name: "Llamadas de Ventas" })).toHaveCount(0);
  });
});
