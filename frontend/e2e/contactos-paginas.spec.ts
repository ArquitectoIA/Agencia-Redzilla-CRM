import { abrir, expect, test } from "./fixtures";

/**
 * La lista de Contactos se ve de a 50 y se pasa de página con «Siguiente» / «Anterior» (no se alarga hacia abajo).
 * La respuesta de la lista se simula: 120 contactos en tres páginas.
 */
const contacto = (n: number) => ({
  id: `c${n}`,
  name: `Contacto ${String(n).padStart(3, "0")}`,
  ownerId: null,
  assigneeIds: [],
  status: "NEW",
  followUp: false,
  lineId: null,
  source: null,
  city: null,
  score: null,
  createdAt: "2026-12-01T15:00:00.000Z",
  updatedAt: "2026-12-01T15:00:00.000Z",
  identifiers: [{ type: "PHONE", value: `5731099${String(10000 + n)}` }],
  tags: [],
});

test("Contactos se pagina de a 50: Siguiente y Anterior", async ({ app }) => {
  await app.route(/\/api\/contacts\?/, async (route) => {
    const url = new URL(route.request().url());
    const cursor = url.searchParams.get("cursor");
    const desde = cursor ? Number(cursor.replace("p", "")) : 0;
    const items = Array.from({ length: Math.min(50, 120 - desde) }, (_, i) => contacto(desde + i + 1));
    const siguiente = desde + 50 < 120 ? `p${desde + 50}` : null;
    await route.fulfill({ json: { items, nextCursor: siguiente, total: 120 } });
  });
  await abrir(app, "/contactos");
  await expect(app.locator("tbody tr")).toHaveCount(50);
  await expect(app.getByText("Mostrando 1 - 50 de 120")).toBeVisible();
  await expect(app.getByRole("button", { name: "Página anterior" })).toBeDisabled();

  await app.getByRole("button", { name: "Página siguiente" }).click();
  await expect(app.getByText("Mostrando 51 - 100 de 120")).toBeVisible();
  await expect(app.locator("tbody tr")).toHaveCount(50);
  await expect(app.locator("tbody tr").first()).toContainText("Contacto 051");

  await app.getByRole("button", { name: "Página siguiente" }).click();
  await expect(app.getByText("Mostrando 101 - 120 de 120")).toBeVisible();
  await expect(app.locator("tbody tr")).toHaveCount(20);
  await expect(app.getByRole("button", { name: "Página siguiente" })).toBeDisabled();

  await app.getByRole("button", { name: "Página anterior" }).click();
  await expect(app.getByText("Mostrando 51 - 100 de 120")).toBeVisible();
});
