import type { Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, test } from "./fixtures";

/**
 * C2 · Lista «Primeros pasos» en el Resumen. Corre en todos los anchos; para el PR se revisan el celular (375 px) y el
 * computador (1366 px). Lo que el servidor calcula (WhatsApp real, equipo, primer mensaje, cuentas antiguas, asesor,
 * otra cuenta) lo prueba backend/test/primeros-pasos.e2e-spec.ts y los Vitest de `ayuda`; aquí se simula su respuesta y se prueba lo que se ve.
 */
type Id = "whatsapp" | "ia" | "equipo" | "mensaje" | "redzy";
const IDS: Id[] = ["whatsapp", "ia", "equipo", "mensaje", "redzy"];
const celular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 640;

function respuesta(hechos: Id[], visible = true) {
  const pasos = IDS.map((id) => ({ id, hecho: hechos.includes(id) }));
  const n = pasos.filter((p) => p.hecho).length;
  return { visible: visible && n < pasos.length, hechos: n, total: pasos.length, pasos };
}

/** El servidor de mentira devuelve lo que diga `estado.hechos`; cuenta los avisos de «abrí la IA». */
async function simular(page: Page, inicial: Id[]) {
  const estado = { hechos: inicial, visible: true, avisosIa: 0 };
  await page.route("**/api/ayuda/primeros-pasos", (route) => route.fulfill({ json: respuesta(estado.hechos, estado.visible) }));
  await page.route("**/api/ayuda/primeros-pasos/ia", (route) => {
    estado.avisosIa++;
    estado.hechos = [...new Set([...estado.hechos, "ia", "redzy"])] as Id[];
    return route.fulfill({ json: { registrada: true } });
  });
  return estado;
}

const lista = (page: Page) => page.getByRole("region", { name: "Primeros pasos" });

test.describe("Primeros pasos en el Resumen", () => {
  test.describe("propietario de una cuenta nueva", () => {
    test.use({ rol: "propietario" });

    test("muestra los cinco pasos, la barra de avance y un botón por paso pendiente", async ({ app }, info) => {
      await simular(app, ["equipo"]);
      await abrir(app, "/inicio");
      const l = lista(app);
      await expect(l).toBeVisible();
      await expect(l.getByTestId("primeros-pasos-avance")).toHaveText("1 de 5");
      await expect(l.getByRole("progressbar", { name: "Avance de los primeros pasos" })).toHaveAttribute("aria-valuenow", "20");
      for (const id of IDS) await expect(l.getByTestId(`paso-${id}`)).toBeVisible();
      await expect(l.getByTestId("paso-equipo")).toHaveAttribute("data-hecho", "true");
      await expect(l.getByTestId("paso-equipo").getByRole("link")).toHaveCount(0);
      await expect(l.getByRole("link")).toHaveCount(4);
      await expect(l.getByRole("link", { name: /Conectar: Conecta tu WhatsApp/ })).toHaveAttribute("href", "/ajustes?tab=canales");
      await expect(l.getByRole("link", { name: /Invitar/ })).toHaveCount(0);
      await expect(l.getByRole("link", { name: /Escribir: Envía tu primer mensaje/ })).toHaveAttribute("href", "/bandeja");
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await app.screenshot({ path: `e2e/capturas/primeros-pasos/${info.project.name}.png` });
    });

    test("cada botón mide al menos 44 px, nada se corta y el avance se ve sin desplazarse", async ({ app }) => {
      await simular(app, []);
      await abrir(app, "/inicio");
      const l = lista(app);
      await expect(l).toBeVisible();
      const vp = app.viewportSize()!;
      const botones = await l.getByRole("link").all();
      expect(botones).toHaveLength(5);
      for (const b of botones) {
        const c = (await b.boundingBox())!;
        expect(c.height).toBeGreaterThanOrEqual(44);
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x + c.width).toBeLessThanOrEqual(vp.width);
      }
      // La barra de avance queda dentro de la primera pantalla, sin tener que bajar.
      const barra = (await l.getByRole("progressbar").boundingBox())!;
      expect(barra.y + barra.height).toBeLessThanOrEqual(vp.height);
      if (celular(app)) {
        // Un paso por fila: cada botón ocupa todo el ancho de la tarjeta y los pasos van uno debajo del otro.
        const filas = await Promise.all(IDS.map(async (id) => (await l.getByTestId(`paso-${id}`).boundingBox())!));
        for (let i = 1; i < filas.length; i++) expect(filas[i]!.y).toBeGreaterThanOrEqual(filas[i - 1]!.y + filas[i - 1]!.height - 1);
      }
      expect(await desplazamientoHorizontal(app)).toBe(0);
    });

    test("cada paso se marca solo al cumplirse y con todos hechos la lista desaparece", async ({ app }) => {
      const estado = await simular(app, ["whatsapp", "ia", "redzy"]);
      await abrir(app, "/inicio");
      await expect(lista(app).getByTestId("primeros-pasos-avance")).toHaveText("3 de 5");
      estado.hechos = ["whatsapp", "ia", "redzy", "equipo"];
      await app.reload();
      await expect(lista(app).getByTestId("primeros-pasos-avance")).toHaveText("4 de 5");
      await expect(lista(app).getByTestId("paso-equipo")).toHaveAttribute("data-hecho", "true");
      estado.hechos = [...IDS];
      await app.reload();
      await expect(app.locator("main").first()).toBeVisible();
      await expect(lista(app)).toHaveCount(0);
    });

    test("las cuentas antiguas no ven la lista", async ({ app }) => {
      const estado = await simular(app, []);
      estado.visible = false;
      await abrir(app, "/inicio");
      await expect(app.getByText("Ir a la bandeja")).toBeVisible();
      await expect(lista(app)).toHaveCount(0);
    });

    test("abrir la pantalla de IA avisa una sola vez y cumple «revisar la IA» y «conocer a Redzy»", async ({ app }) => {
      const estado = await simular(app, []);
      await abrir(app, "/agente-ia");
      await expect.poll(() => estado.avisosIa).toBe(1);
      await abrir(app, "/inicio");
      await expect(lista(app).getByTestId("primeros-pasos-avance")).toHaveText("2 de 5");
      await expect(lista(app).getByTestId("paso-ia")).toHaveAttribute("data-hecho", "true");
      await expect(lista(app).getByTestId("paso-redzy")).toHaveAttribute("data-hecho", "true");
      // Ya cumplido: abrir la IA otra vez no vuelve a avisar.
      await abrir(app, "/agente-ia");
      await app.waitForTimeout(500);
      expect(estado.avisosIa).toBe(1);
    });

    test("si el servidor falla al avisar de la IA, no insiste sin fin", async ({ app }) => {
      await app.route("**/api/ayuda/primeros-pasos", (route) => route.fulfill({ json: respuesta([]) }));
      let avisos = 0;
      await app.route("**/api/ayuda/primeros-pasos/ia", (route) => {
        avisos++;
        return route.fulfill({ status: 500, json: { message: "falla" } });
      });
      await abrir(app, "/agente-ia");
      await expect.poll(() => avisos).toBe(1);
      await app.waitForTimeout(2_000);
      expect(avisos).toBe(1);
    });

    test("«Conocer» lleva a la pantalla de IA", async ({ app }) => {
      await simular(app, []);
      await abrir(app, "/inicio");
      await lista(app).getByRole("link", { name: /Conocer: Conoce a Redzy/ }).click();
      await expect(app).toHaveURL(/\/agente-ia/);
    });
  });

  test.describe("asesor invitado", () => {
    test.use({ rol: "asesor" });

    test("no ve pasos de configuración en su inicio", async ({ app }) => {
      let pidio = 0;
      await app.route("**/api/ayuda/primeros-pasos", (route) => {
        pidio++;
        return route.fulfill({ json: respuesta([], false) });
      });
      await abrir(app, "/inicio");
      await expect(app.getByText("Mi día").first()).toBeVisible();
      await expect(lista(app)).toHaveCount(0);
      expect(pidio).toBe(0);
    });
  });
});
