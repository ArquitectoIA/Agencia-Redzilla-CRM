import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * D6 · «IA de la plataforma» en el administrador: poner, probar y cambiar la llave de cada proveedor, ver las cuentas y sus vías.
 * Se prueba en computador y en celular (375 px): sin desplazar de lado, botones táctiles de 44 px, ventana que sube desde abajo
 * y llaves que nunca se muestran completas.
 */
const RUTA = "/admin/ia-plataforma";
const LLAVE_UNO = "gsk_d6_prueba_completa_AAAA1111";
const LLAVE_DOS = "gsk_d6_otra_completa_BBBB2222";

/** Si una corrida anterior dejó una llave puesta, la quita: cada prueba parte de «sin llave». */
async function dejarSinLlave(app: Page, testId: string) {
  const fila = app.getByTestId(testId);
  await expect(fila).toBeVisible();
  if ((await fila.getByRole("button", { name: "Cambiar" }).count()) === 0) return;
  await fila.getByRole("button", { name: "Cambiar" }).click();
  await app.getByTestId("ventana-llave").getByRole("button", { name: "Quitar llave" }).click();
  await expect(fila.getByTestId("llave-enmascarada")).toHaveCount(0);
}

test.describe("IA de la plataforma (equipo)", () => {
  test.use({ rol: "operador" });

  test("la pantalla carga sin desplazar de lado y muestra proveedores, topes y cuentas", async ({ app }, info) => {
    await abrir(app, RUTA);
    await expect(app.getByRole("heading", { name: "IA de la plataforma", level: 1 })).toBeVisible();
    await expect(app.getByTestId("proveedor-groq")).toBeVisible();
    await expect(app.getByTestId("proveedor-anthropic")).toBeVisible();
    await expect(app.getByRole("heading", { name: "Tope diario de IA de arranque por plan" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Cuentas y su IA" })).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);
    await app.screenshot({ path: `e2e/capturas/ia-plataforma/${info.project.name}-pantalla.png`, fullPage: true });
  });

  test("el equipo la encuentra en el menú del administrador (barra lateral en computador)", async ({ app }) => {
    await abrir(app, "/admin/empresas");
    if ((app.viewportSize()?.width ?? 0) < 768) test.skip(true, "En el celular el menú de administrador lo coordina U8 (mobile-nav.tsx).");
    await app.getByRole("link", { name: "IA de la plataforma" }).click();
    await expect(app).toHaveURL(/\/admin\/ia-plataforma$/);
    await expect(app.getByRole("heading", { name: "IA de la plataforma", level: 1 })).toBeVisible();
  });

  test("las cuentas pasan de tabla a tarjetas en el celular", async ({ app }) => {
    await abrir(app, RUTA);
    const ancho = app.viewportSize()?.width ?? 1280;
    await expect(app.getByRole("heading", { name: "Cuentas y su IA" })).toBeVisible();
    if (ancho < 768) {
      await expect(app.getByTestId("lista-cuentas")).toBeVisible();
      await expect(app.getByTestId("tabla-cuentas")).toBeHidden();
    } else {
      await expect(app.getByTestId("tabla-cuentas")).toBeVisible();
      await expect(app.getByTestId("lista-cuentas")).toBeHidden();
    }
    await app.getByRole("button", { name: "Propia" }).click();
    await expect(app.getByRole("button", { name: "Propia" })).toHaveAttribute("aria-pressed", "true");
  });

  test("poner, probar, cambiar y quitar una llave: solo se ve el final", async ({ app }, info) => {
    await abrir(app, RUTA);
    await dejarSinLlave(app, "llave-groq-PRIMARY");
    const principal = app.getByTestId("llave-groq-PRIMARY");
    await principal.getByRole("button", { name: "Poner llave" }).click();

    const ventana = app.getByTestId("ventana-llave");
    await expect(ventana).toBeVisible();
    const campo = ventana.getByLabel(/^Llave de Groq$/);
    // El teclado correcto y sin mostrar lo que se escribe.
    await expect(campo).toHaveAttribute("type", "password");
    await expect(campo).toHaveAttribute("autocomplete", "new-password");
    await campo.fill(LLAVE_UNO);
    await ventana.getByRole("button", { name: "Guardar llave" }).click();

    await expect(ventana).toBeHidden();
    await expect(principal.getByTestId("llave-enmascarada")).toHaveText("••••1111");
    // La llave completa no está en ninguna parte de la pantalla.
    expect(await app.content()).not.toContain(LLAVE_UNO);

    // Probar: con una llave inventada responde que no funcionó (o sin red); lo que importa es que el resultado queda anotado.
    await principal.getByRole("button", { name: "Probar" }).click();
    await expect(principal.getByText(/No respondió|Funcionó/)).toBeVisible({ timeout: 20_000 });
    await expect(app.getByText(/Operador Redzy probó la llave principal de Groq/).first()).toBeVisible();

    // Cambiar: la nueva reemplaza a la anterior.
    await principal.getByRole("button", { name: "Cambiar" }).click();
    await expect(ventana).toBeVisible();
    await ventana.getByLabel(/^Llave de Groq$/).fill(LLAVE_DOS);
    await app.screenshot({ path: `e2e/capturas/ia-plataforma/${info.project.name}-cambiar-llave.png` });
    await ventana.getByRole("button", { name: "Guardar llave" }).click();
    await expect(principal.getByTestId("llave-enmascarada")).toHaveText("••••2222");
    expect(await app.content()).not.toContain(LLAVE_DOS);
    await expect(app.getByTestId("proveedor-groq").getByText("Usa la del panel")).toBeVisible();
    expect(await desplazamientoHorizontal(app)).toBe(0);

    // Limpieza: quitar la llave deja la base como estaba.
    await principal.getByRole("button", { name: "Cambiar" }).click();
    await ventana.getByRole("button", { name: "Quitar llave" }).click();
    await expect(principal.getByTestId("llave-enmascarada")).toHaveCount(0);
  });

  test("la llave de respaldo se pone aparte de la principal", async ({ app }) => {
    await abrir(app, RUTA);
    await dejarSinLlave(app, "llave-gemini-BACKUP");
    const respaldo = app.getByTestId("llave-gemini-BACKUP");
    await respaldo.getByRole("button", { name: "Poner llave" }).click();
    const ventana = app.getByTestId("ventana-llave");
    await ventana.getByLabel(/^Llave de Google Gemini$/).fill("AIza_d6_respaldo_CCCC3333");
    await ventana.getByRole("button", { name: "Guardar llave" }).click();
    await expect(respaldo.getByTestId("llave-enmascarada")).toHaveText("••••3333");
    await expect(app.getByTestId("llave-gemini-PRIMARY").getByTestId("llave-enmascarada")).toHaveCount(0);
    await respaldo.getByRole("button", { name: "Cambiar" }).click();
    await ventana.getByRole("button", { name: "Quitar llave" }).click();
    await expect(respaldo.getByTestId("llave-enmascarada")).toHaveCount(0);
  });

  test("el tope diario de un plan se puede cambiar y volver a dejar", async ({ app }) => {
    await abrir(app, RUTA);
    const fila = app.getByTestId("tope-Básico");
    const campo = fila.getByLabel("Llamadas al día por cuenta");
    await expect(campo).toHaveAttribute("inputmode", "numeric");
    const antes = await campo.inputValue();
    await campo.fill("123");
    await fila.getByRole("button", { name: "Guardar" }).click();
    await expect(app.getByText("Tope del plan Básico guardado")).toBeVisible();
    await expect(campo).toHaveValue("123");
    await campo.fill(antes);
    await fila.getByRole("button", { name: "Guardar" }).click();
    await expect(app.getByText("Tope del plan Básico guardado").first()).toBeVisible();
  });

  test.describe("en el celular", () => {
    test.beforeEach(({ viewport }) => {
      test.skip(!viewport || viewport.width >= 768, "Solo aplica al celular.");
    });

    test("la ventana sube desde abajo, sus botones miden 44 px y se cierra con un botón claro", async ({ app }, info) => {
      await abrir(app, RUTA);
      await dejarSinLlave(app, "llave-groq-PRIMARY");
      const principal = app.getByTestId("llave-groq-PRIMARY");
      const poner = principal.getByRole("button", { name: "Poner llave" });
      expect((await poner.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await poner.click();

      const ventana = app.getByTestId("ventana-llave");
      await expect(ventana).toBeVisible();
      await app.waitForTimeout(500);
      const caja = (await ventana.boundingBox())!;
      const alto = app.viewportSize()!.height;
      // Pegada al borde de abajo, como una hoja que subió.
      expect(Math.round(caja.y + caja.height)).toBe(alto);
      expect(caja.width).toBe(app.viewportSize()!.width);
      for (const nombre of ["Guardar llave", "Cerrar"]) {
        const b = (await ventana.getByRole("button", { name: nombre }).boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
      }
      // El botón principal queda dentro de la pantalla visible (no lo tapa nada).
      const guardar = (await ventana.getByRole("button", { name: "Guardar llave" }).boundingBox())!;
      expect(guardar.y + guardar.height).toBeLessThanOrEqual(alto);
      await app.screenshot({ path: `e2e/capturas/ia-plataforma/${info.project.name}-ventana-abajo.png` });

      await ventana.getByRole("button", { name: "Cerrar" }).click();
      await expect(ventana).toBeHidden();
    });

    test("Probar y los botones de las filas miden al menos 44 px", async ({ app }) => {
      await abrir(app, RUTA);
      await expect(app.getByTestId("llave-groq-PRIMARY")).toBeVisible();
      const botones = app.getByTestId("proveedor-groq").getByRole("button");
      const total = await botones.count();
      expect(total).toBeGreaterThan(0);
      for (let i = 0; i < total; i++) expect((await botones.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  });
});

test.describe("IA de la plataforma (cliente)", () => {
  test.use({ rol: "propietario" });

  test("el dueño de una empresa no ve las llaves ni la entrada en el menú", async ({ app }) => {
    await abrir(app, RUTA);
    await expect(app.getByText(/No se pudo cargar la IA de la plataforma/)).toBeVisible();
    await expect(app.getByTestId("proveedor-groq")).toHaveCount(0);
    await expect(app.getByRole("link", { name: "IA de la plataforma" })).toHaveCount(0);
  });
});
