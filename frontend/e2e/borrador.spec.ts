import type { Page } from "@playwright/test";
import { abrir, expect, sesionDe, test } from "./fixtures";

/**
 * Borrador de la respuesta: lo escrito y sin enviar se guarda en el servidor (personal), la lista lo muestra como
 * «Borrador: …» en verde, como WhatsApp, y acompaña a la persona a otro dispositivo. Cada prueba deja el chat sin borrador.
 */
const esMovil = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const caja = (page: Page) => page.getByPlaceholder(/Escribe un mensaje|Nota visible/);
const fila = (page: Page, nombre: RegExp) => page.locator('a[href^="/bandeja/"]').filter({ hasText: nombre });
const carlos = /Carlos Andrés Pérez/;
const maria = /María Fernanda López/;

/**
 * Los datos de la demostración envejecen y la ventana de 24 h de WhatsApp termina cerrándose: sin ella no hay caja para
 * escribir. Como en `presencia.spec.ts`, la ventana se simula abierta; lo que se prueba es el borrador, no la ventana.
 */
const conVentanaAbierta = new WeakSet<Page>();
async function permitirEscribir(page: Page) {
  if (conVentanaAbierta.has(page)) return;
  conVentanaAbierta.add(page);
  await page.route(/\/api\/conversations\/[a-z0-9]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const json = await res.json();
      if (json?.send) {
        json.send = { canSend: true, reason: null };
        json.window = { applies: true, expiresAt: null, isOpen: true };
      }
      await route.fulfill({ response: res, json });
    } catch {
      // La página se cerró con una petición en vuelo (fin de la prueba): no hay nada que simular.
    }
  });
}

/** Espera a que el servidor confirme el guardado del borrador (se guarda solo, con una pequeña espera). */
const guardado = (page: Page) => page.waitForResponse((r) => r.url().includes("/draft") && r.request().method() === "PUT" && r.ok());

async function abrirChat(page: Page, nombre: RegExp) {
  await permitirEscribir(page);
  await abrir(page, "/bandeja?vista=todas");
  await fila(page, nombre).click();
  await expect(caja(page)).toBeVisible();
}

/** Sale del chat sin enviar nada: en el celular con «Volver», en escritorio abriendo otro chat. */
async function salirDelChat(page: Page) {
  if (esMovil(page)) await page.getByRole("link", { name: "Volver" }).click();
  else await fila(page, maria).click();
  await expect(fila(page, carlos)).toBeVisible();
}

async function vaciarBorrador(page: Page) {
  await abrirChat(page, carlos);
  if ((await caja(page).inputValue()) === "") return;
  const listo = guardado(page);
  await caja(page).fill("");
  await listo;
}

test.describe("Borrador de la respuesta", () => {
  test("lo escrito sin enviar sale en la lista como «Borrador», y vuelve a la caja al recargar", async ({ app }) => {
    await abrirChat(app, carlos);
    try {
      const listo = guardado(app);
      await caja(app).fill("Hola, te escribo luego");
      await listo;
      // En el chat abierto la fila no lo repite (ya está en la caja).
      if (!esMovil(app)) await expect(fila(app, carlos)).not.toContainText("Borrador:");
      await salirDelChat(app);
      await expect(fila(app, carlos)).toContainText("Borrador: Hola, te escribo luego");
      await expect(fila(app, carlos).getByText("Borrador:")).toHaveClass(/text-success/);

      await app.reload();
      await expect(fila(app, carlos)).toContainText("Borrador: Hola, te escribo luego");
      await fila(app, carlos).click();
      await expect(caja(app)).toHaveValue("Hola, te escribo luego");
    } finally {
      await vaciarBorrador(app);
    }
  });

  test("al salir del chat enseguida no se pierde lo último que se escribió", async ({ app }) => {
    await abrirChat(app, carlos);
    try {
      await caja(app).fill("escrito justo antes de salir");
      await salirDelChat(app);
      await expect(fila(app, carlos)).toContainText("Borrador: escrito justo antes de salir");
    } finally {
      await vaciarBorrador(app);
    }
  });

  test("borrar el texto quita el «Borrador» de la lista", async ({ app }) => {
    await abrirChat(app, carlos);
    try {
      const listo = guardado(app);
      await caja(app).fill("algo pasajero");
      await listo;
      const borrado = guardado(app);
      await caja(app).fill("");
      await borrado;
      await salirDelChat(app);
      await expect(fila(app, carlos)).not.toContainText("Borrador:");
    } finally {
      await vaciarBorrador(app);
    }
  });

  test("una nota interna sin enviar no cuenta como borrador de respuesta", async ({ app }) => {
    await abrirChat(app, carlos);
    try {
      await app.getByRole("button", { name: "Nota interna" }).click();
      await caja(app).fill("nota solo para el equipo");
      await salirDelChat(app);
      await expect(fila(app, carlos)).not.toContainText("Borrador:");
      await fila(app, carlos).click();
      await app.getByRole("button", { name: "Nota interna" }).click();
      await expect(caja(app)).toHaveValue("nota solo para el equipo");
    } finally {
      await abrirChat(app, carlos);
      await app.getByRole("button", { name: "Nota interna" }).click();
      await caja(app).fill("");
    }
  });

  test("también se ve en otro dispositivo de la misma persona", async ({ app, browser, baseURL }) => {
    await abrirChat(app, carlos);
    const otro = await browser.newContext({ baseURL: baseURL ?? undefined, viewport: { width: 1440, height: 900 } });
    try {
      const listo = guardado(app);
      await caja(app).fill("escrito en el primer equipo");
      await listo;

      const celular = await otro.newPage();
      await celular.addInitScript(() => {
        try {
          window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
          window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
        } catch {
          /* sin almacenamiento */
        }
      });
      await celular.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("gerente") }));
      await permitirEscribir(celular);
      await abrir(celular, "/bandeja?vista=todas");
      await expect(fila(celular, carlos)).toContainText("Borrador: escrito en el primer equipo");
      await fila(celular, carlos).click();
      await expect(caja(celular)).toHaveValue("escrito en el primer equipo");
    } finally {
      await otro.close();
      await vaciarBorrador(app);
    }
  });

  test("es personal: otra persona del equipo no ve el borrador", async ({ app, browser, baseURL }) => {
    await abrirChat(app, carlos);
    const otra = await browser.newContext({ baseURL: baseURL ?? undefined, viewport: { width: 1440, height: 900 } });
    try {
      const listo = guardado(app);
      await caja(app).fill("solo para mí");
      await listo;

      const pagina = await otra.newPage();
      await pagina.addInitScript(() => {
        try {
          window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
          window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
        } catch {
          /* sin almacenamiento */
        }
      });
      await pagina.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("propietario") }));
      await abrir(pagina, "/bandeja?vista=todas");
      await expect(fila(pagina, carlos)).toBeVisible();
      await expect(pagina.getByText("solo para mí")).toHaveCount(0);
    } finally {
      await otra.close();
      await vaciarBorrador(app);
    }
  });
});
