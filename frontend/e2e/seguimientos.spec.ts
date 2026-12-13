import type { APIRequestContext } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * Seguimientos: la agenda de tareas. Se entra por «Hoy», se busca, se marca como hecha, se crea y se cambia una tarea,
 * y el asesor solo ve las suyas. Cada prueba usa títulos propios y descarta al final lo que dejó abierto.
 */
const marca = () => `e2e ${Date.now()}-${Math.floor(Math.random() * 1000)}`;
/** La API pide saber de qué empresa son los datos, además de quién pregunta. */
function cabecera(rol: Rol) {
  const { accessToken, user } = JSON.parse(sesionDe(rol)) as { accessToken: string; user: { accounts: { id: string }[] } };
  return { Authorization: `Bearer ${accessToken}`, "X-Account-Id": user.accounts[0]!.id };
}

/** Hoy a última hora: así la tarea siempre cae en la pestaña «Hoy», sin quedar atrasada mientras corre la prueba. */
const hoyTarde = () => {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
};

async function crear(request: APIRequestContext, rol: Rol, title: string) {
  const res = await request.post("/api/tasks", { headers: cabecera(rol), data: { title, dueAt: hoyTarde(), kind: "CONTACTAR", team: "VENTAS" } });
  expect(res.ok()).toBeTruthy();
}

/** Descarta las tareas abiertas cuyo título lleve la marca. */
async function limpiar(request: APIRequestContext, sello: string) {
  const headers = cabecera("gerente");
  const abiertas = (await (await request.get("/api/tasks?bucket=open", { headers })).json()) as { id: string; title: string }[];
  for (const t of abiertas.filter((x) => x.title.includes(sello))) await request.post(`/api/tasks/${t.id}/complete`, { headers, data: { status: "DISMISSED" } });
}

test.describe("Seguimientos", () => {
  let sello = "";
  test.beforeEach(() => {
    sello = marca();
  });
  test.afterEach(async ({ request }) => {
    await limpiar(request, sello);
  });

  test("se entra por «Hoy», se encuentra la tarea y al marcarla queda en «Cerradas hoy»", async ({ app, request }) => {
    await crear(request, "gerente", `Llamar ${sello}`);
    await abrir(app, "/seguimientos");
    await expect(app.getByRole("button", { name: /^Hoy/ })).toHaveAttribute("aria-pressed", "true");
    await app.getByRole("textbox", { name: "Buscar tarea o cliente" }).fill(sello);
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    await expect(app.getByRole("region", { name: "Cerradas hoy" }).getByText(`Llamar ${sello}`)).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("se crea una tarea desde «Nueva tarea» y se le cambia el nombre", async ({ app }) => {
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Nueva tarea" }).click();
    const nueva = app.getByRole("dialog", { name: "Nueva tarea" });
    await nueva.getByRole("textbox").first().fill(`Visita ${sello}`);
    await nueva.getByRole("button", { name: "Agendar" }).click();
    await expect(nueva).toBeHidden();
    // Nace para mañana a las 9: está en «Próximas».
    await app.getByRole("button", { name: /^Próximas/ }).click();
    await app.getByRole("textbox", { name: "Buscar tarea o cliente" }).fill(sello);
    await app.getByRole("button", { name: `Visita ${sello}` }).click();
    const editar = app.getByRole("dialog", { name: "Editar tarea" });
    await editar.getByRole("textbox").first().fill(`Reunión ${sello}`);
    await editar.getByRole("button", { name: "Guardar" }).click();
    await expect(app.getByRole("button", { name: `Reunión ${sello}` })).toBeVisible();
  });

  test("una tarea con nota, prioridad y repetición: al hacerla nace la siguiente", async ({ app }) => {
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Nueva tarea" }).click();
    const nueva = app.getByRole("dialog", { name: "Nueva tarea" });
    await nueva.getByRole("textbox").first().fill(`Renovación ${sello}`);
    await nueva.getByRole("textbox", { name: "Nota" }).fill("Pidió descuento");
    await nueva.getByRole("combobox", { name: "Prioridad" }).selectOption("ALTA");
    await nueva.getByRole("combobox", { name: "Se repite" }).selectOption("SEMANAL");
    await nueva.getByRole("button", { name: "Agendar" }).click();
    await expect(nueva).toBeHidden();
    await app.getByRole("button", { name: /^Próximas/ }).click();
    await app.getByRole("textbox", { name: "Buscar tarea o cliente" }).fill(sello);
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await expect(tarea).toContainText("Pidió descuento");
    await expect(tarea).toContainText("Alta");
    await expect(tarea).toContainText("Cada semana");
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    // La de mañana se cierra y en «Próximas» queda la de la semana siguiente.
    await expect(app.getByRole("button", { name: /^Cerradas/ })).toContainText("1");
    await expect(tarea).toHaveCount(1);
  });

  test("el gerente ve el cumplimiento por asesor y por equipo", async ({ app, request }) => {
    await crear(request, "gerente", `Informe ${sello}`);
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Cumplimiento" }).click();
    const informe = app.getByRole("dialog", { name: "Cumplimiento" });
    await expect(informe.getByRole("table", { name: "Asesor" })).toBeVisible();
    await expect(informe.getByRole("table", { name: "Equipo" })).toContainText("Ventas");
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test.describe("el asesor", () => {
    test.use({ rol: "asesor" });

    test("solo ve sus tareas", async ({ app, request }) => {
      await crear(request, "gerente", `Del gerente ${sello}`);
      await crear(request, "asesor", `Del asesor ${sello}`);
      await abrir(app, "/seguimientos");
      await expect(app.getByText("Solo ves tus tareas")).toBeVisible();
      await expect(app.getByRole("button", { name: "Cumplimiento" })).toHaveCount(0);
      await app.getByRole("textbox", { name: "Buscar tarea o cliente" }).fill(sello);
      await expect(app.getByRole("button", { name: `Del asesor ${sello}` })).toBeVisible();
      await expect(app.getByText(`Del gerente ${sello}`)).toHaveCount(0);
    });
  });
});
