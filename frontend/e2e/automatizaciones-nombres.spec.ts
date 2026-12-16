import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * U12 · Nombres sin repetir en automatizaciones (módulo M8). Al usar una plantilla se pide el nombre en una hoja que sube
 * desde abajo; ya viene con uno libre («… (2)») y, si se escribe uno usado, el servidor le agrega el número.
 * La primera prueba usa datos de mentira para medir la hoja; la segunda corre contra la API real y limpia lo que crea.
 */
const PLANTILLA = "Palabra clave «precio» → etiqueta y nota";
const esCelular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

const existente = (id: string, name: string) => ({
  id, name, isActive: false, trigger: { type: "MESSAGE_RECEIVED", keywords: [] }, graph: { nodes: [{ id: "t", position: { x: 0, y: 0 }, data: { kind: "trigger" } }], edges: [] },
  runCount: 0, lastRunAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});

test.describe("Nombres de automatizaciones (U12)", () => {
  test("la hoja propone un nombre libre, se mide y crea con el nombre elegido", async ({ app }) => {
    const creados: { name: string }[] = [];
    await app.route("**/api/automations", (route) => {
      if (route.request().method() === "POST") {
        creados.push(route.request().postDataJSON());
        return route.fulfill({ json: existente("e2e-nuevo", creados.at(-1)!.name) });
      }
      return route.fulfill({ json: [existente("e2e-1", PLANTILLA), existente("e2e-2", `${PLANTILLA} (2)`)] });
    });
    await app.route("**/api/automations/e2e-nuevo", (route) => route.fulfill({ json: { ...existente("e2e-nuevo", "x"), runs: [] } }));
    await abrir(app, "/automatizaciones");

    const botonPlantilla = app.getByRole("button", { name: "Usar plantilla" }).first();
    await expect(botonPlantilla).toBeVisible();
    expect((await botonPlantilla.boundingBox())!.height).toBeGreaterThanOrEqual(esCelular(app) ? 44 : 28);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await botonPlantilla.click();

    const hoja = app.getByRole("dialog", { name: "Nombre de la automatización" });
    await expect(hoja).toBeVisible();
    const nombre = hoja.getByRole("textbox");
    await expect(nombre).toHaveValue(`${PLANTILLA} (3)`);
    await expect(nombre).toHaveAttribute("inputmode", "text");

    // Sube desde abajo y el botón principal queda a la vista, con altura de dedo.
    const caja = (await hoja.boundingBox())!;
    const alto = app.viewportSize()!.height;
    expect(Math.round(caja.y + caja.height)).toBeGreaterThanOrEqual(alto - 1);
    const crear = hoja.getByRole("button", { name: "Crear automatización" });
    await expect(crear).toBeInViewport();
    expect((await crear.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await expect(hoja.getByRole("button", { name: "Cerrar" })).toBeVisible();

    // Un nombre de una sola letra no se puede crear.
    await nombre.fill("a");
    await expect(crear).toBeDisabled();
    await nombre.fill("Mi flujo de precios");
    await crear.click();
    await expect.poll(() => creados.length).toBe(1);
    expect(creados[0].name).toBe("Mi flujo de precios");
  });

  test("cerrar la hoja no crea nada", async ({ app }) => {
    let posts = 0;
    await app.route("**/api/automations", (route) => {
      if (route.request().method() === "POST") posts++;
      return route.fulfill({ json: [] });
    });
    await abrir(app, "/automatizaciones");
    await app.getByRole("button", { name: "Usar plantilla" }).first().click();
    const hoja = app.getByRole("dialog", { name: "Nombre de la automatización" });
    await expect(hoja.getByRole("textbox")).toHaveValue(PLANTILLA);
    await hoja.getByRole("button", { name: "Cerrar" }).click();
    await expect(hoja).toHaveCount(0);
    expect(posts).toBe(0);
  });

  test("con la API real: la plantilla no repite nombre aunque se escriba uno usado", async ({ app }) => {
    const nombreEnEditor = async () => {
      await expect(app).toHaveURL(/\/automatizaciones\/(?!nueva)[\w-]+$/);
      const campo = app.locator("main input").first();
      await expect(campo).not.toHaveValue("");
      return campo.inputValue();
    };
    const eliminarActual = async () => {
      await app.getByRole("button", { name: "Eliminar" }).click();
      await expect(app).toHaveURL(/\/automatizaciones$/);
    };
    const usarPlantilla = async (escribir?: string) => {
      await app.getByRole("button", { name: "Usar plantilla" }).first().click();
      const hoja = app.getByRole("dialog", { name: "Nombre de la automatización" });
      const propuesto = await hoja.getByRole("textbox").inputValue();
      if (escribir) await hoja.getByRole("textbox").fill(escribir);
      await hoja.getByRole("button", { name: "Crear automatización" }).click();
      return propuesto;
    };

    await abrir(app, "/automatizaciones");
    const primero = await usarPlantilla();
    expect(await nombreEnEditor()).toBe(primero);

    await abrir(app, "/automatizaciones");
    const segundoPropuesto = await usarPlantilla();
    expect(segundoPropuesto).not.toBe(primero);
    expect(segundoPropuesto).toMatch(/ \(\d+\)$/);
    const segundo = await nombreEnEditor();
    expect(segundo).toBe(segundoPropuesto);
    await eliminarActual();

    // Escribir a mano el nombre del primero: el servidor lo numera.
    await usarPlantilla(primero);
    const tercero = await nombreEnEditor();
    expect(tercero).not.toBe(primero);
    expect(tercero.startsWith(primero)).toBe(true);
    expect(tercero.length).toBeLessThanOrEqual(80);
    await eliminarActual();

    // Limpieza del primero.
    await abrir(app, "/automatizaciones");
    await app.getByRole("link", { name: new RegExp(`^${primero.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
    await nombreEnEditor();
    await eliminarActual();
  });
});
