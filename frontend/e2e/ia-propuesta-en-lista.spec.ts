import type { Page } from "@playwright/test";
import { abrir, expect, test } from "./fixtures";

/**
 * Con el entrenamiento encendido la IA deja respuestas esperando en varios chats: la lista de la bandeja marca cuáles,
 * para que quien atiende sepa adónde mirar sin abrirlos uno por uno. El servidor se simula; aquí se prueba lo que se ve.
 */
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés Pérez/;
const laura = /Laura Gómez/;

async function marcar(page: Page, estado: { ids: string[] }) {
  await page.route("**/api/ai/suggestions/pending", (r) => r.fulfill({ json: { conversationIds: estado.ids } }));
}

test("la fila de un chat con propuesta esperando lo dice, y las demás no", async ({ app }) => {
  const estado = { ids: [] as string[] };
  await marcar(app, estado);
  await abrir(app, "/bandeja?vista=todas");
  await expect(fila(app, carlos)).toBeVisible();
  await expect(app.getByTestId("fila-con-propuesta")).toHaveCount(0);

  const href = await fila(app, carlos).getAttribute("href");
  estado.ids = [href!.split("/").pop()!];
  await app.reload();
  await expect(fila(app, carlos).getByTestId("fila-con-propuesta")).toContainText("Propuesta lista");
  await expect(fila(app, laura).getByTestId("fila-con-propuesta")).toHaveCount(0);
});

test("el chat que está abierto no se marca: su propuesta ya se ve arriba del cuadro", async ({ app }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("movil"), "En el celular, con un chat abierto la lista queda escondida.");
  const estado = { ids: [] as string[] };
  await marcar(app, estado);
  await abrir(app, "/bandeja?vista=todas");
  const href = await fila(app, carlos).getAttribute("href");
  estado.ids = [href!.split("/").pop()!];
  await app.goto(href!);
  await expect(fila(app, laura)).toBeVisible();
  await expect(fila(app, carlos).getByTestId("fila-con-propuesta")).toHaveCount(0);
});
