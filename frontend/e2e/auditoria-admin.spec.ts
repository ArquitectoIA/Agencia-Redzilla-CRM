import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test } from "./fixtures";

/**
 * G3 · Auditoría del administrador: el equipo de Redzy consulta lo que se hizo sobre cada empresa (por empresa, persona, tipo y fecha) y
 * «Entrar» a ver una empresa pide el motivo y lo anota. Usa la API real. En celular son tarjetas y los filtros suben en una hoja;
 * se prueba a 375 px y a 1366 px (y el resto de anchos del proyecto).
 */
const API = (process.env.E2E_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const esCelular = (p: Page) => (p.viewportSize()?.width ?? 0) < 768;
const tokenDe = (rol: "operador" | "propietario") => JSON.parse(sesionDe(rol)).accessToken as string;
/** Mide el alto cuando la animación de entrada ya terminó (a media animación una ventana se ve apenas más chica). */
const altoFinal = (l: Locator) => expect.poll(async () => (await l.boundingBox())?.height ?? 0);
const llamar = (request: APIRequestContext, metodo: "GET" | "POST", ruta: string, data?: unknown, rol: "operador" | "propietario" = "operador") =>
  request.fetch(`${API}${ruta}`, { method: metodo, data, headers: { authorization: `Bearer ${tokenDe(rol)}` } });

/** Una empresa nueva y solo de esta prueba. */
async function crearEmpresa(request: APIRequestContext) {
  const sello = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const nombre = `G3 prueba ${sello}`;
  const agencias = (await (await llamar(request, "GET", "/admin/agencies")).json()) as { id: string }[];
  const creada = await llamar(request, "POST", "/admin/accounts", { agencyId: agencias[0]!.id, name: nombre, slug: `g3-${sello}`, ownerEmail: `g3-${sello}@prueba.test`, ownerName: "Dueña de prueba", ownerPassword: "Redzy2026!Prueba" });
  expect(creada.ok()).toBe(true);
  return { id: ((await creada.json()) as { account: { id: string } }).account.id, nombre };
}

test.describe("Auditoría del administrador (G3)", () => {
  test.describe("equipo de la plataforma", () => {
    test.use({ rol: "operador" });

    test("lista lo que hizo el equipo en tarjetas, con autor, empresa y motivo, sin desplazar de lado", async ({ app, request }, info) => {
      const empresa = await crearEmpresa(request);
      expect((await llamar(request, "POST", `/admin/accounts/${empresa.id}/entrar`, { motivo: "Revisar la conexión de WhatsApp" })).ok()).toBe(true);
      await abrir(app, "/admin/auditoria");
      await expect(app.getByRole("heading", { name: "Auditoría", level: 1 })).toBeVisible();

      const tarjeta = app.getByTestId("anotacion-del-equipo").filter({ hasText: empresa.nombre }).filter({ hasText: "Entró a ver la empresa" });
      await expect(tarjeta.first()).toBeVisible();
      await expect(tarjeta.first()).toContainText("Revisar la conexión de WhatsApp");
      await expect(tarjeta.first()).not.toContainText("Sin autor");
      await expect(app.locator("table:visible")).toHaveCount(0);
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await app.screenshot({ path: `e2e/capturas/auditoria-admin/${info.project.name}-lista.png`, fullPage: true });
    });

    test("se filtra por empresa: en computador en la fila, en celular desde la hoja de abajo", async ({ app, request }, info) => {
      const a = await crearEmpresa(request);
      const b = await crearEmpresa(request);
      await llamar(request, "POST", `/admin/accounts/${a.id}/entrar`, { motivo: "Motivo de la empresa A" });
      await llamar(request, "POST", `/admin/accounts/${b.id}/entrar`, { motivo: "Motivo de la empresa B" });
      await abrir(app, "/admin/auditoria");

      if (esCelular(app)) {
        const abrirFiltros = app.getByRole("button", { name: /^Filtros/ });
        await altoFinal(abrirFiltros).toBeGreaterThanOrEqual(44);
        await abrirFiltros.click();
        const hoja = app.getByRole("dialog", { name: "Filtros" });
        await expect(hoja).toBeVisible();
        // Sube desde abajo: queda pegada al borde inferior.
        const alto = app.viewportSize()?.height ?? 0;
        await expect.poll(async () => Math.abs(((await hoja.boundingBox())?.y ?? 0) + ((await hoja.boundingBox())?.height ?? 0) - alto)).toBeLessThanOrEqual(2);
        await app.screenshot({ path: `e2e/capturas/auditoria-admin/${info.project.name}-filtros.png` });
        await hoja.getByLabel("Empresa").selectOption({ label: a.nombre });
        const aplicar = hoja.getByRole("button", { name: "Aplicar" });
        await altoFinal(aplicar).toBeGreaterThanOrEqual(44);
        await aplicar.click();
        await expect(hoja).toBeHidden();
      } else {
        await app.getByLabel("Empresa", { exact: true }).selectOption({ label: a.nombre });
      }
      await expect(app.getByText("Motivo de la empresa A")).toBeVisible();
      await expect(app.getByText("Motivo de la empresa B")).toHaveCount(0);
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await app.screenshot({ path: `e2e/capturas/auditoria-admin/${info.project.name}-filtrada.png`, fullPage: true });
    });

    test("se filtra por persona del equipo y por tipo de acción: lo que coincide aparece y lo que no, no", async ({ app, request }) => {
      const empresa = await crearEmpresa(request);
      await llamar(request, "POST", `/admin/accounts/${empresa.id}/entrar`, { motivo: "Motivo para filtrar por persona" });
      const filtros = (await (await llamar(request, "GET", "/admin/auditoria/filtros")).json()) as { equipo: { id: string; name: string }[] };
      const yo = filtros.equipo.find((p) => /operador/i.test(p.name))!;
      const otra = filtros.equipo.find((p) => p.id !== yo.id);
      await abrir(app, "/admin/auditoria");
      const elegir = async (campo: string, etiqueta: string) => {
        if (esCelular(app)) await app.getByRole("dialog", { name: "Filtros" }).getByLabel(campo, { exact: true }).selectOption({ label: etiqueta });
        else await app.getByLabel(campo, { exact: true }).selectOption({ label: etiqueta });
      };
      const aplicar = async () => {
        if (esCelular(app)) await app.getByRole("dialog", { name: "Filtros" }).getByRole("button", { name: "Aplicar" }).click();
      };
      if (esCelular(app)) await app.getByRole("button", { name: /^Filtros/ }).click();
      await elegir("Empresa", empresa.nombre);
      await elegir("Persona del equipo", yo.name);
      await elegir("Tipo de acción", "Entró a ver la empresa");
      await aplicar();
      // Coincide con los tres filtros: aparece con su motivo.
      await expect(app.getByText("Motivo para filtrar por persona")).toBeVisible();
      // Otro tipo de acción sobre la misma empresa y persona: no hay nada.
      if (esCelular(app)) await app.getByRole("button", { name: /^Filtros/ }).click();
      await elegir("Tipo de acción", "Suspendió la empresa");
      await aplicar();
      await expect(app.getByTestId("auditoria-vacia")).toBeVisible();
      await expect(app.getByText("Motivo para filtrar por persona")).toHaveCount(0);
      // Otra persona del equipo (si hay): tampoco.
      if (otra) {
        if (esCelular(app)) await app.getByRole("button", { name: /^Filtros/ }).click();
        await elegir("Tipo de acción", "Entró a ver la empresa");
        await elegir("Persona del equipo", otra.name);
        await aplicar();
        await expect(app.getByText("Motivo para filtrar por persona")).toHaveCount(0);
      }
    });

    test("el selector de cuenta de la barra lateral también pide el motivo y lo anota", async ({ app, request }) => {
      test.skip(esCelular(app), "La barra lateral solo existe en computador.");
      const empresa = await crearEmpresa(request);
      await abrir(app, "/admin/empresas");
      // Una cuenta a la que el operador entra por ser del equipo (no es miembro): la sesión la marca porOperador.
      const me = (await (await llamar(request, "GET", "/auth/me")).json()) as { accounts: { id: string; name: string; porOperador?: boolean }[] };
      // La cuenta activa al abrir es la primera de la lista (el operador del sembrado no es miembro de ninguna).
      const propia = me.accounts[0]!;
      await app.locator("aside").getByRole("button").filter({ hasText: propia.name }).first().click();
      const ajena = me.accounts.find((a) => a.porOperador && a.id !== propia.id && a.id !== empresa.id)!;
      await app.getByRole("menuitem", { name: new RegExp(ajena.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first().click();
      const ventana = app.getByRole("dialog", { name: "Entrar a ver la empresa" });
      await expect(ventana).toBeVisible();
      await ventana.getByLabel("Motivo").fill("Entro desde el selector");
      await ventana.getByRole("button", { name: "Entrar" }).click();
      await expect(app).toHaveURL(/\/bandeja/);
      const consulta = await llamar(request, "GET", `/admin/auditoria?cuentaId=${ajena.id}&accion=account.entered`);
      const { items } = (await consulta.json()) as { items: { motivo: string }[] };
      expect(items.map((i) => i.motivo)).toContain("Entro desde el selector");
    });

    test("«Entrar» pide el motivo, no avanza sin él y lo deja anotado", async ({ app, request }, info) => {
      const empresa = await crearEmpresa(request);
      await abrir(app, "/admin/empresas");
      const contenedor = esCelular(app) ? app.getByTestId("tarjeta-empresa").filter({ hasText: empresa.nombre }) : app.getByRole("row").filter({ hasText: empresa.nombre });
      await expect(contenedor).toBeVisible();
      await contenedor.getByRole("button", { name: "Entrar" }).click();

      const ventana = app.getByRole("dialog", { name: "Entrar a ver la empresa" });
      await expect(ventana).toBeVisible();
      const entrar = ventana.getByRole("button", { name: "Entrar" });
      await expect(entrar).toBeDisabled();
      if (esCelular(app)) {
        const alto = app.viewportSize()?.height ?? 0;
        await expect.poll(async () => Math.abs(((await ventana.boundingBox())?.y ?? 0) + ((await ventana.boundingBox())?.height ?? 0) - alto)).toBeLessThanOrEqual(2);
        await altoFinal(entrar).toBeGreaterThanOrEqual(44);
        await altoFinal(ventana.getByRole("button", { name: "Cancelar" })).toBeGreaterThanOrEqual(44);
      }
      await app.screenshot({ path: `e2e/capturas/auditoria-admin/${info.project.name}-entrar.png` });
      await ventana.getByLabel("Motivo").fill("abc");
      await expect(entrar).toBeDisabled();
      await ventana.getByLabel("Motivo").fill("Revisar el chat de un cliente");
      await entrar.click();
      await expect(app).toHaveURL(/\/bandeja/);

      const consulta = await llamar(request, "GET", `/admin/auditoria?cuentaId=${empresa.id}&accion=account.entered`);
      const { items } = (await consulta.json()) as { items: { motivo: string; persona: { name: string } | null }[] };
      expect(items[0]).toMatchObject({ motivo: "Revisar el chat de un cliente" });
      expect(items[0]!.persona).not.toBeNull();
    });

    test("cancelar la ventana de «Entrar» no anota nada", async ({ app, request }) => {
      const empresa = await crearEmpresa(request);
      await abrir(app, "/admin/empresas");
      const contenedor = esCelular(app) ? app.getByTestId("tarjeta-empresa").filter({ hasText: empresa.nombre }) : app.getByRole("row").filter({ hasText: empresa.nombre });
      await contenedor.getByRole("button", { name: "Entrar" }).click();
      const ventana = app.getByRole("dialog", { name: "Entrar a ver la empresa" });
      await ventana.getByLabel("Motivo").fill("Un motivo que no se envía");
      await ventana.getByRole("button", { name: "Cancelar" }).click();
      await expect(ventana).toBeHidden();
      await expect(app).toHaveURL(/\/admin\/empresas/);
      const consulta = await llamar(request, "GET", `/admin/auditoria?cuentaId=${empresa.id}&accion=account.entered`);
      expect(((await consulta.json()) as { items: unknown[] }).items).toEqual([]);
    });

    test("la entrada «Auditoría» está en el menú del administrador", async ({ app }) => {
      await abrir(app, "/admin/empresas");
      if (esCelular(app)) {
        await app.getByRole("button", { name: "Perfil y más secciones" }).click();
        const entrada = app.getByRole("menuitem", { name: "Auditoría" });
        await expect(entrada).toBeVisible();
        await altoFinal(entrada).toBeGreaterThanOrEqual(44);
      } else {
        await expect(app.getByRole("link", { name: "Auditoría" })).toBeVisible();
      }
    });
  });

  test.describe("quien no es del equipo", () => {
    test.use({ rol: "propietario" });

    test("el propietario de una empresa no ve la entrada y el servidor le cierra la consulta", async ({ app, request }) => {
      await abrir(app, "/inicio");
      if (!esCelular(app)) await expect(app.getByRole("link", { name: "Auditoría" })).toHaveCount(0);
      const res = await llamar(request, "GET", "/admin/auditoria", undefined, "propietario");
      expect(res.status()).toBe(403);
      const entrar = await llamar(request, "POST", "/admin/accounts/cualquiera/entrar", { motivo: "Quiero entrar" }, "propietario");
      expect(entrar.status()).toBe(403);
    });
  });
});
