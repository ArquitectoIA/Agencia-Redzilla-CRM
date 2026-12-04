import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * P2-4 (vistas guardadas): guardar la combinación de filtros actual con un nombre, volver a ella con un toque y
 * borrarla. El servidor se simula para no dejar vistas en la demo; lo que se comprueba es qué se le pide y qué se ve.
 */
type Vista = { id: string; name: string; query: string; createdAt: string };

async function simularVistas(page: Page, inicial: Vista[] = []) {
  const vistas = [...inicial];
  const creadas: { name: string; query: string }[] = [];
  const borradas: string[] = [];
  await page.route(/\/api\/saved-views(\/[a-z0-9-]+)?$/, async (route) => {
    const req = route.request();
    const id = new URL(req.url()).pathname.split("/").pop()!;
    if (req.method() === "GET") return route.fulfill({ json: vistas });
    if (req.method() === "POST") {
      const cuerpo = req.postDataJSON() as { name: string; query: string };
      creadas.push(cuerpo);
      const nueva = { id: `v${vistas.length + 1}`, createdAt: new Date().toISOString(), ...cuerpo };
      vistas.push(nueva);
      return route.fulfill({ status: 201, json: nueva });
    }
    borradas.push(id);
    vistas.splice(0, vistas.length, ...vistas.filter((v) => v.id !== id));
    return route.fulfill({ status: 204, body: "" });
  });
  return { creadas, borradas };
}

const boton = (page: Page) => page.getByRole("button", { name: "Vistas guardadas" });
const panel = (page: Page) => page.getByRole("dialog", { name: "Vistas guardadas" });

test.describe("Vistas guardadas", () => {
  test("sin vistas, el panel invita a guardar la actual", async ({ app }) => {
    await simularVistas(app);
    await abrir(app, "/bandeja?vista=vencidas");
    await boton(app).click();
    await expect(panel(app).getByText("Aún no guardaste ninguna vista")).toBeVisible();
  });

  test("guarda los filtros de ahora con el nombre que se escribe y queda marcada como la actual", async ({ app }) => {
    const { creadas } = await simularVistas(app);
    await abrir(app, "/bandeja?vista=vencidas&orden=sla");
    await boton(app).click();
    await panel(app).getByLabel("Nombre de la vista").fill("Urgentes");
    await panel(app).getByRole("button", { name: "Guardar vista actual" }).click();
    await expect(panel(app).getByRole("button", { name: "Urgentes", exact: true })).toHaveAttribute("aria-current", "true");
    expect(creadas).toEqual([{ name: "Urgentes", query: "vista=vencidas&orden=sla" }]);
  });

  test("tocar una vista guardada reemplaza todos los filtros por los suyos", async ({ app }) => {
    await simularVistas(app, [
      { id: "v1", name: "Sin asignar", query: "vista=sin-asignar", createdAt: new Date().toISOString() },
      { id: "v2", name: "Vencidas", query: "vista=vencidas", createdAt: new Date().toISOString() },
    ]);
    await abrir(app, "/bandeja?vista=todas&etiqueta=t1&orden=sla");
    await boton(app).click();
    await panel(app).getByRole("button", { name: "Sin asignar", exact: true }).click();
    await expect.poll(() => new URL(app.url()).search).toBe("?vista=sin-asignar");
    // Solo la vista que coincide con lo que se mira queda marcada; las demás no.
    await boton(app).click();
    await expect(panel(app).getByRole("button", { name: "Sin asignar", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(panel(app).getByRole("button", { name: "Vencidas", exact: true })).toHaveAttribute("aria-current", "false");
  });

  test("se puede borrar una vista", async ({ app }) => {
    const { borradas } = await simularVistas(app, [{ id: "v1", name: "Urgentes", query: "vista=vencidas", createdAt: new Date().toISOString() }]);
    await abrir(app, "/bandeja?vista=todas");
    await boton(app).click();
    await panel(app).getByRole("button", { name: "Borrar la vista Urgentes" }).click();
    await expect(panel(app).getByText("Aún no guardaste ninguna vista")).toBeVisible();
    expect(borradas).toEqual(["v1"]);
  });

  test("sin nombre no se puede guardar", async ({ app }) => {
    await simularVistas(app);
    await abrir(app, "/bandeja?vista=todas");
    await boton(app).click();
    await expect(panel(app).getByRole("button", { name: "Guardar vista actual" })).toBeDisabled();
  });
});

test.describe("Quien solo mira también tiene sus vistas", () => {
  test.use({ rol: "observador" });
  test("el observador puede abrir el panel (son preferencias personales)", async ({ app }) => {
    await simularVistas(app);
    await abrir(app, "/bandeja?vista=todas");
    await boton(app).click();
    await expect(panel(app)).toBeVisible();
  });
});
