import type { APIRequestContext, Locator, Page } from "@playwright/test";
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

/** Cómo se llama en la empresa quien tiene ese papel. */
async function nombreDe(request: APIRequestContext, rol: Rol) {
  const yo = (JSON.parse(sesionDe(rol)) as { user: { id: string } }).user.id;
  const { members } = (await (await request.get("/api/members", { headers: cabecera("gerente") })).json()) as { members: { userId: string; name: string }[] };
  return members.find((m) => m.userId === yo)!.name;
}

/** Cierra la ventana que pregunta por el resultado. */
async function omitirResultado(app: Page) {
  await app.getByRole("dialog", { name: "¿Cómo te fue?" }).getByRole("button", { name: "Omitir" }).click();
}

/** Elige el motivo y confirma el descarte. */
async function confirmarDescarte(app: Page, boton = "Descartar") {
  const dialogo = app.getByRole("dialog", { name: "¿Descartar esta tarea?" });
  await dialogo.getByRole("button", { name: "Duplicada" }).click();
  await dialogo.getByRole("button", { name: boton }).click();
}

/** Descarta las tareas abiertas cuyo título lleve la marca. */
async function limpiar(request: APIRequestContext, sello: string) {
  const headers = cabecera("gerente");
  const abiertas = (await (await request.get("/api/tasks?bucket=open", { headers })).json()) as { id: string; title: string }[];
  for (const t of abiertas.filter((x) => x.title.includes(sello))) await request.post(`/api/tasks/${t.id}/complete`, { headers, data: { status: "DISMISSED" } });
}

test.describe("Seguimientos", () => {
  let sello = "";
  test.beforeEach(async ({ app }) => {
    sello = marca();
    // El «Modo Compacto» viene encendido y pliega el panel derecho: las pruebas miran el panel, así que entran con él apagado.
    await app.addInitScript(() => {
      localStorage.setItem("redzy.barra", JSON.stringify({ state: { activas: { notificaciones: true, compacto: false } }, version: 1 }));
    });
  });
  test.afterEach(async ({ request }) => {
    await limpiar(request, sello);
  });

  test("se entra por «Hoy», se encuentra la tarea y al marcarla queda en «Finalizadas»", async ({ app, request }) => {
    await crear(request, "gerente", `Llamar ${sello}`);
    await abrir(app, "/seguimientos");
    await expect(app.getByRole("tab")).toHaveText([/^Hoy/, /^Pendientes/, /^Vencidas/, /^Finalizadas/, /^Descartadas/]);
    await expect(app.getByRole("tab", { name: /^Hoy/ })).toHaveAttribute("aria-selected", "true");
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    await omitirResultado(app);
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await expect(tarea).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("se crea una tarea desde «Nueva tarea» y se le cambia el nombre", async ({ app }) => {
    await abrir(app, "/seguimientos");
    await app.getByRole("tab", { name: /^Pendientes/ }).click();
    await app.getByRole("button", { name: "Nueva tarea" }).click();
    const nueva = app.getByRole("dialog", { name: "Nueva tarea" });
    await nueva.getByRole("textbox").first().fill(`Visita ${sello}`);
    await nueva.getByRole("button", { name: "Agendar" }).click();
    await expect(nueva).toBeHidden();
    // Nace para mañana a las 9: está en «Pendientes».
    await app.getByRole("tab", { name: /^Pendientes/ }).click();
    await app.getByRole("button", { name: `Visita ${sello}` }).click();
    const editar = app.getByRole("dialog", { name: "Editar tarea" });
    await editar.getByRole("textbox").first().fill(`Reunión ${sello}`);
    await editar.getByRole("button", { name: "Guardar" }).click();
    await expect(app.getByRole("button", { name: `Reunión ${sello}` })).toBeVisible();
  });

  test("una tarea con nota, prioridad y repetición: al hacerla nace la siguiente", async ({ app }) => {
    await abrir(app, "/seguimientos");
    await app.getByRole("tab", { name: /^Pendientes/ }).click();
    await app.getByRole("button", { name: "Nueva tarea" }).click();
    const nueva = app.getByRole("dialog", { name: "Nueva tarea" });
    await nueva.getByRole("textbox").first().fill(`Renovación ${sello}`);
    await nueva.getByRole("textbox", { name: "Nota" }).fill("Pidió descuento");
    await nueva.getByRole("combobox", { name: "Prioridad" }).selectOption("ALTA");
    await nueva.getByRole("combobox", { name: "Se repite" }).selectOption("SEMANAL");
    await nueva.getByRole("button", { name: "Agendar" }).click();
    await expect(nueva).toBeHidden();
    await app.getByRole("tab", { name: /^Pendientes/ }).click();
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await expect(tarea).toContainText("Pidió descuento");
    await expect(tarea).toContainText("Alta");
    await expect(tarea).toContainText("Cada semana");
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    await omitirResultado(app);
    // La de mañana se cierra y en «Pendientes» queda la de la semana siguiente.
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await expect(tarea).toHaveCount(1);
    await app.getByRole("tab", { name: /^Pendientes/ }).click();
    await expect(tarea).toHaveCount(1);
  });

  test("el gerente ve el cumplimiento por asesor y por equipo", async ({ app, request }) => {
    await crear(request, "gerente", `Informe ${sello}`);
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Estadísticas" }).click();
    const informe = app.getByRole("dialog", { name: "Estadísticas" });
    await expect(informe.getByRole("table", { name: "Asesor" })).toBeVisible();
    await expect(informe.getByRole("table", { name: "Equipo" })).toContainText("Ventas");
    await expect(informe.getByRole("table", { name: "Equipo" })).toContainText("Metas");
    await expect(informe.getByRole("img", { name: /^Meta cumplida:/ })).toBeVisible();
    // En el celular las tablas caben sin cortar la columna de Metas.
    for (const nombre of ["Asesor", "Equipo"]) expect(await informe.getByRole("table", { name: nombre }).evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(1);
    await expect(informe.getByText(/frente a la semana pasada|No hay datos de la semana pasada/)).toBeVisible();
    const bajada = app.waitForEvent("download");
    await informe.getByRole("button", { name: "Descargar" }).click();
    expect((await bajada).suggestedFilename()).toMatch(/^estadisticas-semana-.*\.csv$/);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("el estado pasa de Pendiente a Hecho y la prioridad se cambia desde la tarjeta", async ({ app, request }) => {
    await crear(request, "gerente", `Cotizar ${sello}`);
    await abrir(app, "/seguimientos");
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await expect(tarea.getByText("Pendiente", { exact: true }).filter({ visible: true })).toBeVisible();
    await tarea.getByRole("button", { name: /^Prioridad:/ }).click();
    await app.getByRole("menuitem", { name: "Alta" }).click();
    await expect(tarea.getByRole("button", { name: "Prioridad: Alta. Cambiar" })).toBeVisible();
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    await omitirResultado(app);
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await expect(tarea.getByText("Hecho", { exact: true }).filter({ visible: true })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("los tres botones de la tarea: editar, descartar (preguntando antes) y el chat", async ({ app, request }) => {
    await crear(request, "gerente", `Sobra ${sello}`);
    await abrir(app, "/seguimientos");
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    // Sin contacto no hay a quién escribirle.
    await expect(tarea.getByRole("button", { name: "Ir al chat" })).toBeDisabled();
    await tarea.getByRole("button", { name: "Editar" }).click();
    await app.getByRole("dialog", { name: "Editar tarea" }).getByRole("button", { name: "Cancelar" }).click();
    await tarea.getByRole("button", { name: "Descartar" }).click();
    await confirmarDescarte(app);
    // Sale de «Hoy», no entra a «Finalizadas» y queda solo en «Descartadas».
    await expect(tarea).toHaveCount(0);
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await expect(tarea).toHaveCount(0);
    await app.getByRole("tab", { name: /^Descartadas/ }).click();
    await expect(tarea).toContainText("Descartada");
    await expect(tarea).toContainText("Motivo: Duplicada");
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("«Clasificación Tareas» filtra la agenda y «Ver todos» la devuelve completa", async ({ app, request }) => {
    await crear(request, "gerente", `Filtro ${sello}`);
    await abrir(app, "/seguimientos");
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await expect(tarea).toBeVisible();
    // La tarea es de «Contactar»: al elegir otro tipo sale de la vista.
    await app.getByRole("button", { name: /Agendamiento/ }).click();
    await expect(tarea).toHaveCount(0);
    await app.getByRole("button", { name: "Ver todos" }).click();
    await expect(tarea).toBeVisible();
    await app.getByRole("button", { name: /Contactar/, pressed: false }).click();
    await expect(tarea).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("una tarea cerrada por error se recupera desde «Finalizadas»", async ({ app, request }) => {
    await crear(request, "gerente", `Error ${sello}`);
    await abrir(app, "/seguimientos");
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    await omitirResultado(app);
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await tarea.getByRole("button", { name: "Recuperar" }).click();
    await expect(tarea).toHaveCount(0);
    await app.getByRole("tab", { name: /^Pendientes/ }).click();
    await expect(tarea.getByRole("button", { name: "Editar" })).toBeVisible();
  });

  test("el tablero tiene Hoy, Semana, Mes y Año, y arrastrar entre columnas hace la acción", async ({ app, request }) => {
    await crear(request, "gerente", `Vistas ${sello}`);
    // De lo finalizado solo se deja lo de esta prueba: así la columna no crece con lo que haya en la base.
    await app.route(/\/api\/tasks\?.*bucket=done/, async (route) => {
      const todas = (await (await request.get("/api/tasks?bucket=done", { headers: cabecera("gerente") })).json()) as { title: string }[];
      await route.fulfill({ json: todas.filter((t) => t.title.includes(sello)) });
    });
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Tablero" }).click();
    await expect(app.getByRole("tab")).toHaveText([/^Hoy/, /^Semana/, /^Mes/, /^Año/]);
    // Pantalla alta: la tarjeta finalizada y la columna de destino caben a la vez.
    await app.setViewportSize({ width: app.viewportSize()!.width, height: 2600 });
    await app.getByRole("tab", { name: /^Año/ }).click();
    const pendientes = app.getByRole("region", { name: "Pendientes" });
    const finalizadas = app.getByRole("region", { name: "Finalizadas" });
    await expect(pendientes.getByRole("button", { name: `Vistas ${sello}` })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
    // Con las columnas lado a lado se arrastra con el ratón; apiladas (celular), queda el botón de la tarjeta.
    // La respuesta simulada puede seguir en camino al acabar: se suelta antes de terminar.
    const soltarSimulacion = () => app.unrouteAll({ behavior: "ignoreErrors" });
    if ((app.viewportSize()?.width ?? 0) < 1280) return soltarSimulacion();
    const arrastrar = async (desde: Locator, hasta: Locator) => {
      const a = (await desde.boundingBox())!;
      const b = (await hasta.boundingBox())!;
      await app.mouse.move(a.x + 10, a.y + a.height / 2);
      await app.mouse.down();
      await app.mouse.move(b.x + b.width / 2, b.y + 30, { steps: 12 });
      await app.mouse.up();
    };
    await arrastrar(pendientes.getByText(`Vistas ${sello}`, { exact: true }), finalizadas);
    await omitirResultado(app);
    await expect(finalizadas.getByText(`Vistas ${sello}`, { exact: true })).toBeVisible();
    // De vuelta a «Pendientes»: aún no pasó su hora, así que se recupera sin preguntar.
    await arrastrar(finalizadas.getByText(`Vistas ${sello}`, { exact: true }), pendientes);
    await expect(pendientes.getByRole("button", { name: `Vistas ${sello}` })).toBeVisible();
    await soltarSimulacion();
  });

  test("«Mis tareas» deja solo las propias", async ({ app, request }) => {
    await crear(request, "asesor", `Ajena ${sello}`);
    await abrir(app, "/seguimientos");
    const ajena = app.getByRole("button", { name: `Ajena ${sello}` });
    await expect(ajena).toBeVisible();
    await app.getByRole("button", { name: "Mis tareas" }).click();
    await expect(ajena).toHaveCount(0);
  });

  test("lo que está por vencer lleva su cuenta regresiva", async ({ app, request }) => {
    const res = await request.post("/api/tasks", { headers: cabecera("gerente"), data: { title: `Pronto ${sello}`, dueAt: new Date(Date.now() + 20 * 60_000).toISOString() } });
    expect(res.ok()).toBeTruthy();
    await abrir(app, "/seguimientos");
    // Cerca de la medianoche ya cae en el día siguiente.
    if (new Date(Date.now() + 25 * 60_000).getDate() !== new Date().getDate()) await app.getByRole("tab", { name: /^Pendientes/ }).click();
    await expect(app.getByRole("listitem").filter({ hasText: sello })).toContainText(/en (1?[0-9]|20) min/);
  });

  test("al cerrar lo último del día hay celebración", async ({ app }) => {
    // Lista simulada: así «lo último del día» no depende de lo que haya en la base.
    const tarea = { id: "sim-1", title: `Última ${sello}`, dueAt: hoyTarde(), status: "OPEN", personId: "p-sim", conversationId: null, opportunityId: null, assigneeId: "x", isNextAction: false, suggestedByAi: false, reason: null, completedAt: null, person: { id: "p-sim", name: "Cliente Simulado", avatarUrl: null, canal: "WHATSAPP" } };
    let hecha = false;
    await app.route(/\/api\/tasks(\?|\/sim-1\/complete)/, async (route) => {
      const url = route.request().url();
      if (url.includes("/complete")) {
        hecha = true;
        return route.fulfill({ json: { ...tarea, status: "DONE" } });
      }
      const cerradas = url.includes("bucket=done");
      await route.fulfill({ json: cerradas === hecha ? [{ ...tarea, status: hecha ? "DONE" : "OPEN", completedAt: hecha ? new Date().toISOString() : null }] : [] });
    });
    await abrir(app, "/seguimientos");
    const fila = app.getByRole("listitem").filter({ hasText: sello });
    await fila.getByRole("button", { name: "Marcar hecho" }).click();
    await omitirResultado(app);
    await expect(app.getByRole("status").filter({ hasText: "¡Día completado!" })).toBeVisible();
  });

  test("en el celular: botón «+» a la mano y deslizar para marcar o descartar", async ({ app, request }) => {
    test.skip((app.viewportSize()?.width ?? 0) >= 768, "Solo en el celular");
    await crear(request, "gerente", `Dedo ${sello}`);
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Agendar rápido" }).click();
    await app.getByRole("dialog", { name: "Nueva tarea" }).getByRole("button", { name: "Cancelar" }).click();
    const titulo = app.getByRole("button", { name: `Dedo ${sello}` });
    const deslizar = async (hasta: number) => {
      await titulo.dispatchEvent("pointerdown", { pointerType: "touch", pointerId: 1, clientX: 200, clientY: 200 });
      await titulo.dispatchEvent("pointermove", { pointerType: "touch", pointerId: 1, clientX: 200 + hasta / 2, clientY: 200 });
      await titulo.dispatchEvent("pointermove", { pointerType: "touch", pointerId: 1, clientX: 200 + hasta, clientY: 200 });
      await titulo.dispatchEvent("pointerup", { pointerType: "touch", pointerId: 1, clientX: 200 + hasta, clientY: 200 });
    };
    await deslizar(-130);
    await app.getByRole("dialog", { name: "¿Descartar esta tarea?" }).getByRole("button", { name: "Cancelar" }).click();
    await deslizar(130);
    await omitirResultado(app);
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await expect(app.getByRole("listitem").filter({ hasText: sello })).toBeVisible();
  });

  test("el medidor de la semana cambia con el tipo elegido y los filtros van en la línea de «Lista»", async ({ app }) => {
    // Lista simulada para que el porcentaje no dependa de lo que haya en la base.
    const una = (id: string, kind: string, status: string) => ({ id, title: `${id} ${sello}`, kind, status, dueAt: hoyTarde(), completedAt: status === "DONE" ? new Date().toISOString() : null, personId: null, person: null, conversationId: null, opportunityId: null, assigneeId: "x", isNextAction: false, suggestedByAi: false, reason: null });
    await app.route(/\/api\/tasks\?/, (route) => route.fulfill({ json: route.request().url().includes("bucket=done") ? [una("hecha", "CONTACTAR", "DONE")] : [una("llamar", "CONTACTAR", "OPEN"), una("demo", "CITA", "OPEN")] }));
    await abrir(app, "/seguimientos");
    await expect(app.getByRole("img", { name: "33% de las tareas de esta semana hechas" })).toBeVisible();
    await app.getByRole("button", { name: /^Contactar:/ }).click();
    await expect(app.getByRole("img", { name: "50% de las tareas de esta semana hechas" })).toBeVisible();
    await app.getByRole("button", { name: /^Agendamiento:/ }).click();
    await expect(app.getByRole("img", { name: "0% de las tareas de esta semana hechas" })).toBeVisible();
    if ((app.viewportSize()?.width ?? 0) >= 1280) {
      const filtro = (await app.getByRole("combobox", { name: "Equipo" }).boundingBox())!;
      const lista = (await app.getByRole("button", { name: "Lista" }).boundingBox())!;
      expect(Math.abs(filtro.y + filtro.height / 2 - (lista.y + lista.height / 2))).toBeLessThan(4);
      expect(filtro.x).toBeLessThan(lista.x);
      // Los dos van antes que las pestañas.
      expect(filtro.y).toBeLessThan((await app.getByRole("tab", { name: /^Pendientes/ }).boundingBox())!.y);
    }
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("orden por hora desde que se abre, color del equipo, «Nueva», nota completa y barra por columna", async ({ app }) => {
    // Lista simulada: dos tareas de hoy a horas distintas.
    const a = (hora: number) => {
      const d = new Date();
      d.setHours(23, hora, 0, 0);
      return d.toISOString();
    };
    const una = (id: string, dueAt: string) => ({ id, title: `${id} ${sello}`, kind: "CONTACTAR", team: "VENTAS", status: "OPEN", dueAt, createdAt: new Date().toISOString(), notes: id === "Primera" ? "Una nota larga" : null, completedAt: null, personId: null, person: null, conversationId: null, opportunityId: null, assigneeId: "x", isNextAction: false, suggestedByAi: false, reason: null });
    await app.route(/\/api\/tasks\?/, (route) => route.fulfill({ json: route.request().url().includes("bucket=done") ? [] : [una("Segunda", a(55)), una("Primera", a(50))] }));
    await abrir(app, "/seguimientos");
    const tareas = app.getByRole("listitem").filter({ hasText: sello });
    await expect(tareas).toHaveText([/Primera/, /Segunda/]);
    const primera = tareas.filter({ hasText: "Primera" });
    // El equipo va sin relleno: solo borde y letra.
    await expect(primera.getByText("Ventas", { exact: true })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(primera.getByText("Nueva", { exact: true })).toBeVisible();
    await expect(primera).toHaveCSS("animation-name", "aparece");
    const nota = primera.getByRole("button", { name: /Una nota larga/ });
    await nota.click();
    await expect(nota).toHaveAttribute("aria-expanded", "true");
    await app.getByRole("button", { name: "Tablero" }).click();
    await expect(app.getByRole("progressbar", { name: "Pendientes: 100% del tablero" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("al marcarla el título se tacha, y el panel derecho se puede plegar", async ({ app, request }) => {
    await crear(request, "gerente", `Tachar ${sello}`);
    await abrir(app, "/seguimientos");
    if ((app.viewportSize()?.width ?? 0) >= 1024) {
      await app.getByRole("button", { name: "Ocultar el panel" }).click();
      await expect(app.getByText("Clasificación Tareas")).toBeHidden();
      await app.getByRole("button", { name: "Mostrar el panel" }).click();
      await expect(app.getByText("Clasificación Tareas")).toBeVisible();
    }
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    // En modo oscuro las tarjetas llevan más color para que se distingan.
    await app.evaluate(() => document.documentElement.classList.add("dark"));
    const tarjeta = tarea.locator("div.border-l-4");
    expect(await tarjeta.evaluate((el) => getComputedStyle(el).getPropertyValue("--tinte").trim())).toBe("14%");
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    await expect(tarea.locator("[data-tachando]")).toHaveText(`Tachar ${sello}`);
    await omitirResultado(app);
  });

  test("«Hoy» muestra solo el día elegido, y una tarea nueva desde ahí queda ese día", async ({ app, request }) => {
    const res = await request.post("/api/tasks", { headers: cabecera("gerente"), data: { title: `Otro día ${sello}`, dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString() } });
    expect(res.ok()).toBeTruthy();
    await abrir(app, "/seguimientos");
    await expect(app.getByRole("button", { name: `Otro día ${sello}` })).toHaveCount(0);
    await app.getByRole("button", { name: "Nueva tarea" }).click();
    const nueva = app.getByRole("dialog", { name: "Nueva tarea" });
    await nueva.getByRole("textbox").first().fill(`De hoy ${sello}`);
    await nueva.getByRole("button", { name: "Agendar" }).click();
    await expect(nueva).toBeHidden();
    await expect(app.getByRole("button", { name: `De hoy ${sello}` })).toBeVisible();
    // Los títulos de las columnas, cuando hay ancho.
    if ((app.viewportSize()?.width ?? 0) >= 1440) await expect(app.getByText("Acciones", { exact: true })).toBeVisible();
    await expect(app.getByRole("button", { name: "Mis tareas" })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  });

  test("el tablero muestra 10 por columna, con las columnas al mismo alto; «Hoy» sin rótulo y el panel se pliega en rojo", async ({ app }) => {
    const una = (i: number) => ({ id: `m${i}`, title: `Muchas ${i} ${sello}`, kind: "TAREA", status: "OPEN", dueAt: hoyTarde(), completedAt: null, personId: null, person: null, conversationId: null, opportunityId: null, assigneeId: "x", isNextAction: false, suggestedByAi: false, reason: null });
    await app.route(/\/api\/tasks\?/, (route) => route.fulfill({ json: route.request().url().includes("bucket=done") ? [] : Array.from({ length: 14 }, (_, i) => una(i)) }));
    await abrir(app, "/seguimientos");
    // En el día de hoy no sale el rótulo «Agendadas».
    await expect(app.getByRole("listitem").filter({ hasText: sello })).toHaveCount(14);
    await expect(app.getByRole("heading", { name: /Agendadas/ })).toHaveCount(0);
    if ((app.viewportSize()?.width ?? 0) >= 1024) {
      const plegar = app.getByRole("button", { name: "Ocultar el panel" });
      await expect(plegar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await plegar.click();
      await expect(app.getByRole("button", { name: "Mostrar el panel" })).toHaveCSS("background-color", "rgb(229, 34, 40)");
    }
    await app.getByRole("button", { name: "Tablero" }).click();
    const lista = app.getByRole("region", { name: "Pendientes" }).locator("[data-lista]");
    await expect.poll(() => lista.evaluate((el) => el.scrollHeight > el.clientHeight + 100)).toBeTruthy();
    // Se ven seis: la séptima queda justo debajo del borde.
    expect(await lista.evaluate((el) => (el.children[5] as HTMLElement).offsetTop < el.clientHeight && (el.children[6] as HTMLElement).offsetTop >= el.clientHeight)).toBeTruthy();
    if ((app.viewportSize()?.width ?? 0) >= 1280) {
      const alta = (await app.getByRole("region", { name: "Pendientes" }).boundingBox())!.height;
      const vacia = (await app.getByRole("region", { name: "Vencidas" }).boundingBox())!.height;
      expect(Math.abs(alta - vacia)).toBeLessThan(2);
    }
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("al marcarla se anota el resultado, y el historial cuenta lo que pasó", async ({ app, request }) => {
    await crear(request, "gerente", `Resultado ${sello}`);
    await abrir(app, "/seguimientos");
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await tarea.getByRole("button", { name: "Marcar hecho" }).click();
    const cierre = app.getByRole("dialog", { name: "¿Cómo te fue?" });
    await cierre.getByRole("button", { name: "Venta cerrada" }).click();
    await cierre.getByRole("button", { name: "Guardar resultado" }).click();
    await expect(cierre).toBeHidden();
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await expect(tarea).toContainText("Resultado: Venta cerrada");
    await tarea.getByRole("button", { name: "Más opciones" }).click();
    await app.getByRole("menuitem", { name: "Historial" }).click();
    const historial = app.getByRole("dialog", { name: "Historial" });
    for (const paso of ["Creó la tarea", "La marcó como hecha", "Anotó el resultado"]) await expect(historial).toContainText(paso);
  });

  test("se busca sin tildes, se filtra por asesor y una tarea fijada sube al principio", async ({ app, request }) => {
    await crear(request, "gerente", `Cotización ${sello}`);
    await crear(request, "asesor", `Otra ${sello}`);
    await abrir(app, "/seguimientos");
    const tareas = app.getByRole("listitem").filter({ hasText: sello });
    await expect(tareas).toHaveCount(2);
    await app.getByRole("searchbox", { name: "Buscar tareas" }).fill(`cotizacion ${sello}`);
    await expect(tareas).toHaveCount(1);
    await app.getByRole("button", { name: "Borrar búsqueda" }).click();
    await app.getByRole("combobox", { name: "Asesor" }).selectOption({ label: (await nombreDe(request, "asesor")) });
    await expect(tareas).toHaveText([/Otra/]);
    await app.getByRole("combobox", { name: "Asesor" }).selectOption("TODOS");
    const otra = tareas.filter({ hasText: "Otra" });
    await otra.getByRole("button", { name: "Más opciones" }).click();
    await app.getByRole("menuitem", { name: "Fijar arriba" }).click();
    await expect(otra).toContainText("Fijada");
    await expect(app.getByRole("listitem").filter({ hasText: /e2e|Demo|Fijada/ }).first()).toContainText("Fijada");
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("se marcan varias de una vez", async ({ app, request }) => {
    await crear(request, "gerente", `Uno ${sello}`);
    await crear(request, "gerente", `Dos ${sello}`);
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Seleccionar", exact: true }).click();
    for (const n of ["Uno", "Dos"]) await app.getByRole("checkbox", { name: `Seleccionar «${n} ${sello}»` }).check();
    const barra = app.getByRole("region", { name: "Tareas seleccionadas" });
    await expect(barra).toContainText("2 seleccionadas");
    await barra.getByRole("button", { name: "Hechas" }).click();
    await expect(barra).toBeHidden();
    await app.getByRole("tab", { name: /^Finalizadas/ }).click();
    await expect(app.getByRole("listitem").filter({ hasText: sello })).toHaveCount(2);
    expect(await desplazamientoHorizontal(app)).toBeLessThanOrEqual(0);
  });

  test("al agendar avisa del festivo, de la hora fuera de horario y del cruce", async ({ app, request }) => {
    await crear(request, "gerente", `Ocupado ${sello}`);
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: "Nueva tarea" }).click();
    const nueva = app.getByRole("dialog", { name: "Nueva tarea" });
    const cuando = nueva.locator('input[type="datetime-local"]');
    const avisos = nueva.getByRole("status", { name: "Avisos de la fecha" });
    await cuando.fill("2027-01-01T10:00");
    await expect(avisos).toContainText("festivo: Año Nuevo");
    const hoy = new Date();
    await cuando.fill(`${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}T23:59`);
    await expect(avisos).toContainText("Se cruza con");
    await cuando.fill("2027-01-04T10:00");
    await expect(avisos).toBeHidden();
  });

  test("el gerente aprueba el descarte que pidió el asesor", async ({ app, request }) => {
    await crear(request, "asesor", `Pedida ${sello}`);
    const headers = cabecera("asesor");
    const [suya] = ((await (await request.get("/api/tasks?bucket=open", { headers })).json()) as { id: string; title: string }[]).filter((t) => t.title.includes(sello));
    expect((await request.post(`/api/tasks/${suya!.id}/complete`, { headers, data: { status: "DISMISSED", reason: "No responde" } })).ok()).toBeTruthy();
    // El asesor no puede aprobarse solo.
    expect((await request.post(`/api/tasks/${suya!.id}/keep`, { headers })).status()).toBe(403);
    await abrir(app, "/seguimientos");
    await app.getByRole("button", { name: /aprobación para descartarse/ }).click();
    const tarea = app.getByRole("listitem").filter({ hasText: sello });
    await expect(tarea).toContainText("Descarte por aprobar: No responde");
    await tarea.getByRole("button", { name: "Aprobar" }).click();
    await expect(tarea).toHaveCount(0);
    await app.getByRole("tab", { name: /^Descartadas/ }).click();
    await expect(tarea).toContainText("Motivo: No responde");
  });

  test("en pantallas angostas se ven las cinco pestañas sin deslizar", async ({ app }) => {
    for (const ancho of [360, 768]) {
      await app.setViewportSize({ width: ancho, height: 900 });
      await abrir(app, "/seguimientos");
      const pestanas = app.getByRole("tablist", { name: "Qué tareas ver" });
      await expect(pestanas.getByRole("tab", { name: /^Descartadas/ })).toBeVisible();
      await expect.poll(() => pestanas.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
  });

  test("el «Modo Compacto» pliega el panel derecho y el botón de la agenda lo vuelve a abrir", async ({ app }) => {
    test.skip((app.viewportSize()?.width ?? 0) < 1024, "El panel solo va al lado en pantallas anchas");
    await abrir(app, "/seguimientos");
    const interruptor = app.getByRole("switch", { name: "Modo Compacto" });
    await expect(app.getByText("Clasificación Tareas")).toBeVisible();
    await interruptor.click();
    await expect(app.getByText("Clasificación Tareas")).toBeHidden();
    await app.getByRole("button", { name: "Mostrar el panel" }).click();
    await expect(app.getByText("Clasificación Tareas")).toBeVisible();
    await interruptor.click();
    await interruptor.click();
    await expect(app.getByText("Clasificación Tareas")).toBeHidden();
    await interruptor.click();
    await expect(app.getByText("Clasificación Tareas")).toBeVisible();
  });

  test.describe("el asesor", () => {
    test.use({ rol: "asesor" });

    test("no descarta solo: queda pedido para el gerente", async ({ app, request }) => {
      await crear(request, "asesor", `Pido ${sello}`);
      await abrir(app, "/seguimientos");
      const tarea = app.getByRole("listitem").filter({ hasText: sello });
      await tarea.getByRole("button", { name: "Descartar" }).click();
      await confirmarDescarte(app, "Pedir aprobación");
      await expect(tarea).toContainText("Descarte por aprobar: Duplicada");
      await expect(tarea.getByRole("button", { name: "Aprobar" })).toHaveCount(0);
    });

    test("solo ve sus tareas", async ({ app, request }) => {
      await crear(request, "gerente", `Del gerente ${sello}`);
      await crear(request, "asesor", `Del asesor ${sello}`);
      await abrir(app, "/seguimientos");
      await expect(app.getByText("Solo ves tus tareas")).toBeVisible();
      await expect(app.getByRole("button", { name: "Estadísticas" })).toHaveCount(0);
      await expect(app.getByRole("button", { name: `Del asesor ${sello}` })).toBeVisible();
      await expect(app.getByText(`Del gerente ${sello}`)).toHaveCount(0);
    });
  });
});
