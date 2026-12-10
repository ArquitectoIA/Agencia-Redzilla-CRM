import { abrir, expect, test } from "./fixtures";
import type { Page } from "@playwright/test";
import { abrirFiltros, panelDeFiltros } from "./ayudas-filtros";

/**
 * «Tiempos de respuesta» en el menú Ajustes de la bandeja: los plazos que deciden cuándo un chat está «Vencido». Solo quien
 * administra la cuenta (propietario o administrador) los ve y los cambia; el resto ni ve la opción.
 */
const abrirAjustes = async (app: Page) => {
  const panel = app.getByRole("dialog", { name: "Configuración de la bandeja" });
  if (!(await panel.isVisible())) await app.getByRole("button", { name: "Configuración de la bandeja" }).click();
  return panel;
};

test.describe("Tiempos de respuesta (propietario)", () => {
  test.use({ rol: "propietario" });

  test("se ven los tres plazos con su explicación y se pueden guardar", async ({ app }) => {
    await abrir(app, "/bandeja");
    const panel = await abrirAjustes(app);
    await panel.getByRole("button", { name: /Tiempos de respuesta/ }).click();
    for (const t of ["Clientes nuevos", "Conversaciones en curso", "Plazo para resolver"]) await expect(panel.getByRole("region", { name: t })).toBeVisible();
    await expect(panel.getByText(/pasa a Vencidas/)).toBeVisible();

    const nuevos = panel.getByRole("spinbutton", { name: "minutos para clientes nuevos" });
    const guardar = panel.getByRole("button", { name: /Tiempos guardados|Guardar tiempos/ });
    await expect(guardar).toBeDisabled();
    const antes = Number(await nuevos.inputValue());
    try {
      await panel.getByRole("button", { name: "Más minutos para clientes nuevos" }).click();
      await expect(nuevos).toHaveValue(String(antes + 1));
      await expect(panel.getByText(new RegExp(`cliente nuevo espera hasta ${antes + 1} minutos`))).toBeVisible();
      await expect(guardar).toBeEnabled();
      await guardar.click();
      await expect(app.getByText("Ajustes guardados")).toBeVisible();
      // Al volver a abrir, el valor quedó guardado.
      await app.reload();
      const otra = await abrirAjustes(app);
      await expect(otra.getByRole("button", { name: /Tiempos de respuesta/ })).toContainText(`Nuevos ${antes + 1} ·`);
    } finally {
      // Se deja como estaba para no afectar a otras pruebas.
      const p = await abrirAjustes(app);
      if (await p.getByRole("button", { name: /Tiempos de respuesta/ }).isVisible()) await p.getByRole("button", { name: /Tiempos de respuesta/ }).click();
      const campo = p.getByRole("spinbutton", { name: "minutos para clientes nuevos" });
      if ((await campo.inputValue()) !== String(antes)) {
        await campo.fill(String(antes));
        await p.getByRole("button", { name: "Guardar tiempos" }).click();
        await expect(app.getByText("Ajustes guardados").first()).toBeVisible();
      }
    }
  });

  test("el interruptor apaga los tiempos: «Vencidas» queda sin chats y al encender vuelve todo", async ({ app }) => {
    await abrir(app, "/bandeja");
    const abrirTiempos = async () => {
      const panel = await abrirAjustes(app);
      if (!(await panel.getByRole("switch").isVisible())) await panel.getByRole("button", { name: /Tiempos de respuesta/ }).click();
      return panel;
    };
    const interruptor = (panel: Awaited<ReturnType<typeof abrirAjustes>>) => panel.getByRole("switch", { name: "Activar los tiempos de respuesta" });
    const conNumeroEnVencidas = () => panelDeFiltros(app).getByRole("button", { name: /^Vencidas\s*\d+/ });

    // Encendido, la demo tiene chats vencidos.
    await abrirFiltros(app);
    await expect(conNumeroEnVencidas()).toBeVisible();
    await app.keyboard.press("Escape");

    try {
      const panel = await abrirTiempos();
      await expect(interruptor(panel)).toBeChecked();
      await interruptor(panel).click();
      await expect(panel.getByText("Tiempos desactivados")).toBeVisible();
      await panel.getByRole("button", { name: "Guardar tiempos" }).click();
      await expect(app.getByText("Ajustes guardados")).toBeVisible();
      await app.reload();
      await expect(await abrirAjustes(app).then((p) => p.getByRole("button", { name: /Tiempos de respuesta/ }))).toContainText("Desactivados");
      await app.keyboard.press("Escape");
      await abrirFiltros(app);
      await expect(panelDeFiltros(app).getByRole("button", { name: /^Vencidas/ })).toBeVisible();
      await expect(conNumeroEnVencidas()).toHaveCount(0);
    } finally {
      const panel = await abrirTiempos();
      if (!(await interruptor(panel).isChecked())) {
        await interruptor(panel).click();
        await panel.getByRole("button", { name: "Guardar tiempos" }).click();
        await expect(app.getByText("Ajustes guardados").first()).toBeVisible();
      }
    }
    await app.reload();
    await abrirFiltros(app);
    await expect(conNumeroEnVencidas()).toBeVisible();
  });

  test("el plazo para resolver habla de archivar", async ({ app }) => {
    await abrir(app, "/bandeja");
    const panel = await abrirAjustes(app);
    await panel.getByRole("button", { name: /Tiempos de respuesta/ }).click();
    await expect(panel.getByRole("region", { name: "Plazo para resolver" })).toContainText("archivarlo");
    await expect(panel.getByRole("region", { name: "Plazo para resolver" })).not.toContainText("cerrarlo");
  });

  test("el plazo para resolver se puede quitar y poner", async ({ app }) => {
    await abrir(app, "/bandeja");
    const panel = await abrirAjustes(app);
    await panel.getByRole("button", { name: /Tiempos de respuesta/ }).click();
    const seccion = panel.getByRole("region", { name: "Plazo para resolver" });
    await seccion.getByRole("button", { name: "Con plazo" }).click();
    await expect(seccion.getByRole("spinbutton", { name: "horas para resolver" })).toBeVisible();
    await seccion.getByRole("button", { name: "Sin plazo" }).click();
    await expect(seccion.getByRole("spinbutton")).toHaveCount(0);
  });
});

test.describe("Tiempos de respuesta (gerente)", () => {
  test("quien no administra la cuenta no ve la opción", async ({ app }) => {
    await abrir(app, "/bandeja");
    const panel = await abrirAjustes(app);
    await expect(panel.getByRole("button", { name: /Fondo del chat/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: /Tiempos de respuesta/ })).toHaveCount(0);
  });
});
