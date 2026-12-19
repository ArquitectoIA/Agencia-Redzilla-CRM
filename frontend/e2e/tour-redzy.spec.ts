import type { Locator, Page } from "@playwright/test";
import { abrir, desplazamientoHorizontal, expect, sesionDe, test, type Rol } from "./fixtures";

/**
 * C4 · Tour de bienvenida con Redzy. Corre en todos los anchos del proyecto; el celular (375 px) y el computador
 * (1366 px) son los que se revisan para el PR. Que el servidor guarde «tour hecho» solo para quien lo pide lo prueba
 * backend/test/bienvenida.e2e-spec.ts; aquí se comprueba que la web lo avisa una sola vez.
 */
const celular = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

async function entrar(page: Page, rol: Rol, { bienvenidaVista = true, tourVisto = false } = {}) {
  const sesion = JSON.parse(sesionDe(rol));
  sesion.user.bienvenidaVista = bienvenidaVista;
  sesion.user.tourVisto = tourVisto;
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ json: sesion }));
  const avisos = { tour: 0 };
  await page.route("**/api/ayuda/tour/visto", (route) => {
    avisos.tour++;
    return route.fulfill({ json: { visto: true } });
  });
  await page.route("**/api/ayuda/bienvenida/vista", (route) => route.fulfill({ json: { vista: true } }));
  return avisos;
}

const tarjeta = (page: Page) => page.getByRole("dialog", { name: /^(Bandeja|Contactos|Embudo|Redzy|Ayuda)$/ });
const zona = (page: Page) => page.getByTestId("tour-zona");
const siguiente = (page: Page) => tarjeta(page).getByRole("button", { name: /^(Siguiente|Terminar)$/ });
const saltar = (page: Page) => tarjeta(page).getByRole("button", { name: "Saltar" });
const anclaje = (page: Page, id: string) => page.locator(`[data-tour="${id}"]:visible`).first();

async function caja(l: Locator) {
  const b = await l.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

/** Espera a que el elemento deje de moverse (las animaciones del tour duran menos de 400 ms). */
async function quieto(l: Locator) {
  let previa = "";
  await expect
    .poll(async () => {
      const actual = JSON.stringify(await l.boundingBox());
      const igual = actual === previa;
      previa = actual;
      return igual;
    }, { intervals: [120, 120, 120, 200] })
    .toBe(true);
}

/** Abre la sección Ayuda y arranca el tour con «Repetir tour». */
async function repetirTour(page: Page) {
  await abrir(page, "/ayuda");
  await page.getByRole("button", { name: "Repetir tour" }).click();
  await expect(tarjeta(page)).toBeVisible();
}

test.describe("Tour de bienvenida (C4)", () => {
  test.use({ rol: "propietario" });

  test("desde la bienvenida: «Hacer el tour» recorre los cinco pasos y al terminar se anota una sola vez", async ({ app }) => {
    const avisos = await entrar(app, "propietario", { bienvenidaVista: false });
    await abrir(app, "/bandeja");
    await app.getByRole("button", { name: "Hacer el tour" }).click();
    await expect(tarjeta(app)).toBeVisible();
    for (const [i, titulo] of ["Bandeja", "Contactos", "Embudo", "Redzy", "Ayuda"].entries()) {
      await expect(app.getByRole("dialog", { name: titulo, exact: true })).toBeVisible();
      await expect(tarjeta(app).getByText(`Paso ${i + 1} de 5`)).toBeVisible();
      await expect(saltar(app)).toBeVisible();
      await siguiente(app).click();
    }
    await expect(tarjeta(app)).toHaveCount(0);
    await expect.poll(() => avisos.tour).toBe(1);
  });

  test("cada paso ilumina su zona en la barra que se ve (lateral y de arriba en computador; de abajo en celular)", async ({ app }) => {
    await entrar(app, "propietario");
    await repetirTour(app);
    const vp = app.viewportSize()!;
    const esperadas = { bandeja: "Bandeja", contactos: "Contactos", pipeline: "Embudo", redzy: "Redzy", ayuda: "Ayuda" };
    for (const [id, titulo] of Object.entries(esperadas)) {
      await expect(app.getByRole("dialog", { name: titulo, exact: true })).toBeVisible();
      await expect(zona(app)).toBeVisible();
      // La zona iluminada abraza al anclaje (4 px de aire) una vez que termina de moverse.
      await quieto(zona(app));
      await quieto(tarjeta(app));
      expect(Math.abs((await caja(zona(app))).x - ((await caja(anclaje(app, id))).x - 4))).toBeLessThan(3);
      const z = await caja(zona(app));
      const a = await caja(anclaje(app, id));
      expect(Math.abs(z.y - (a.y - 4))).toBeLessThan(3);
      if (celular(app)) {
        // Celular: todo se señala en la barra de abajo y la tarjeta queda encima, sin taparla.
        expect(a.y).toBeGreaterThan(vp.height - 90);
        const t = await caja(tarjeta(app));
        expect(t.y + t.height).toBeLessThanOrEqual(vp.height - 64);
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x + t.width).toBeLessThanOrEqual(vp.width);
      } else {
        const t = await caja(tarjeta(app));
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x + t.width).toBeLessThanOrEqual(vp.width);
        expect(t.y + t.height).toBeLessThanOrEqual(vp.height);
        // Nunca encima de la zona señalada.
        const sobrepone = t.x < a.x + a.width && t.x + t.width > a.x && t.y < a.y + a.height && t.y + t.height > a.y;
        expect(sobrepone).toBe(false);
      }
      expect(await desplazamientoHorizontal(app)).toBe(0);
      await siguiente(app).click();
    }
  });

  test("en celular el Embudo se señala en «Perfil» y la frase lo dice; en computador, en la barra lateral", async ({ app }) => {
    await entrar(app, "propietario");
    await repetirTour(app);
    await siguiente(app).click();
    await siguiente(app).click();
    const embudo = app.getByRole("dialog", { name: "Embudo", exact: true });
    await expect(embudo).toBeVisible();
    if (celular(app)) {
      await expect(embudo.getByText(/dentro de «Perfil»/)).toBeVisible();
      await expect(anclaje(app, "pipeline")).toHaveAttribute("aria-label", "Perfil y más secciones");
    } else {
      await expect(embudo.getByText(/Mueve a cada cliente/)).toBeVisible();
      await expect(anclaje(app, "pipeline")).toHaveAttribute("href", "/pipeline");
    }
  });

  test("«Saltar» está siempre a la vista, mide 44 px o más y cierra el tour anotándolo una sola vez", async ({ app }) => {
    const avisos = await entrar(app, "propietario");
    await repetirTour(app);
    for (let i = 0; i < 2; i++) {
      await expect(saltar(app)).toBeVisible();
      expect((await caja(saltar(app))).height).toBeGreaterThanOrEqual(44);
      await siguiente(app).click();
    }
    await saltar(app).click();
    await expect(tarjeta(app)).toHaveCount(0);
    await expect.poll(() => avisos.tour).toBe(1);
    await app.waitForTimeout(400);
    expect(avisos.tour).toBe(1);
  });

  test("los botones del tour miden 44 px o más y los textos no se cortan", async ({ app }) => {
    await entrar(app, "propietario");
    await repetirTour(app);
    await siguiente(app).click();
    await expect(app.getByRole("button", { name: "Paso anterior" })).toBeVisible();
    for (const b of [saltar(app), siguiente(app), app.getByRole("button", { name: "Paso anterior" })]) expect((await caja(b)).height).toBeGreaterThanOrEqual(44);
    const t = await caja(tarjeta(app));
    for (const b of [saltar(app), siguiente(app), app.getByRole("button", { name: "Paso anterior" })]) {
      const c = await caja(b);
      expect(c.x).toBeGreaterThanOrEqual(t.x);
      expect(c.x + c.width).toBeLessThanOrEqual(t.x + t.width + 1);
    }
    const sinCortes = await tarjeta(app).evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(sinCortes).toBe(true);
  });

  test("Escape cierra el tour y lo da por hecho", async ({ app }) => {
    const avisos = await entrar(app, "propietario");
    await repetirTour(app);
    await app.keyboard.press("Escape");
    await expect(tarjeta(app)).toHaveCount(0);
    await expect.poll(() => avisos.tour).toBe(1);
  });

  test("«Atrás» vuelve al paso anterior", async ({ app }) => {
    await entrar(app, "propietario");
    await repetirTour(app);
    await siguiente(app).click();
    await expect(tarjeta(app).getByText("Paso 2 de 5")).toBeVisible();
    await app.getByRole("button", { name: "Paso anterior" }).click();
    await expect(tarjeta(app).getByText("Paso 1 de 5")).toBeVisible();
  });

  test("responde en menos de 400 ms al pasar de un paso a otro", async ({ app }) => {
    await entrar(app, "propietario");
    await repetirTour(app);
    const ms = await app.evaluate(async () => {
      const boton = Array.from(document.querySelectorAll("button")).find((b) => /^Siguiente/.test(b.textContent ?? ""))!;
      const t0 = performance.now();
      boton.click();
      await new Promise<void>((ok) => {
        const o = new MutationObserver(() => {
          if (document.body.textContent?.includes("Paso 2 de")) {
            o.disconnect();
            ok();
          }
        });
        o.observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      return performance.now() - t0;
    });
    expect(ms).toBeLessThan(400);
  });

  test("mientras dura el tour, tocar fuera de la tarjeta no abre nada ni lo cierra", async ({ app }) => {
    await entrar(app, "propietario");
    await repetirTour(app);
    const bandeja = await caja(anclaje(app, "bandeja"));
    await app.mouse.click(bandeja.x + bandeja.width / 2, bandeja.y + bandeja.height / 2);
    await expect(tarjeta(app)).toBeVisible();
    await expect(app).toHaveURL(/\/ayuda$/);
  });

  test("«Repetir tour» recuerda si ya lo hizo", async ({ app }) => {
    await entrar(app, "propietario", { tourVisto: true });
    await abrir(app, "/ayuda");
    await expect(app.getByText(/Ya hiciste el tour/)).toBeVisible();
    expect((await caja(app.getByRole("button", { name: "Repetir tour" }))).height).toBeGreaterThanOrEqual(44);
  });

  test("quien ya hizo el tour no vuelve a avisar al servidor al repetirlo", async ({ app }) => {
    const avisos = await entrar(app, "propietario", { tourVisto: true });
    await repetirTour(app);
    await saltar(app).click();
    await expect(tarjeta(app)).toHaveCount(0);
    await app.waitForTimeout(400);
    expect(avisos.tour).toBe(0);
  });

  test("el tour nunca arranca solo: quien explora por su cuenta no lo ve", async ({ app }) => {
    await entrar(app, "propietario", { bienvenidaVista: false });
    await abrir(app, "/bandeja");
    await app.getByRole("button", { name: "Explorar por mi cuenta" }).click();
    await app.waitForTimeout(500);
    await expect(tarjeta(app)).toHaveCount(0);
  });
});

test.describe("Tour según el cargo (C4)", () => {
  test.use({ rol: "asesor" });

  test("el asesor invitado no ve «Hacer el tour» en la bienvenida", async ({ app }) => {
    await entrar(app, "asesor", { bienvenidaVista: false });
    await abrir(app, "/bandeja");
    await expect(app.getByRole("dialog", { name: /^¡Hola, / })).toBeVisible();
    await expect(app.getByRole("button", { name: "Hacer el tour" })).toHaveCount(0);
  });

  test("el tour solo recorre lo que el asesor ve (sin pasos fantasma)", async ({ app }) => {
    await entrar(app, "asesor");
    await repetirTour(app);
    const total = Number((await tarjeta(app).getByText(/^Paso 1 de \d+$/).textContent())!.match(/de (\d+)/)![1]);
    expect(total).toBeGreaterThanOrEqual(3);
    for (let i = 1; i <= total; i++) {
      await expect(zona(app)).toBeVisible();
      await siguiente(app).click();
    }
    await expect(tarjeta(app)).toHaveCount(0);
  });
});

test.describe("Tour del observador (C4)", () => {
  test.use({ rol: "observador" });

  test("el observador no tiene a Redzy: el paso de Redzy no aparece", async ({ app }) => {
    await entrar(app, "observador");
    await repetirTour(app);
    const titulos: string[] = [];
    for (let i = 0; i < 6; i++) {
      const dialogo = tarjeta(app);
      if ((await dialogo.count()) === 0) break;
      titulos.push((await dialogo.getByRole("heading").textContent()) ?? "");
      await siguiente(app).click();
    }
    expect(titulos).not.toContain("Redzy");
    expect(titulos).toContain("Ayuda");
  });
});

test.describe("Tour en celular (C4)", () => {
  test.use({ rol: "propietario" });

  /** Un deslizamiento con el dedo: toque que empieza y termina en puntos distintos. */
  async function deslizar(page: Page, de: [number, number], a: [number, number]) {
    await page.getByTestId("tour-tarjeta").evaluate(
      (el, [x0, y0, x1, y1]) => {
        const toque = (x: number, y: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        const evento = (tipo: string, x: number, y: number) =>
          new TouchEvent(tipo, { bubbles: true, cancelable: true, touches: tipo === "touchend" ? [] : [toque(x, y)], changedTouches: [toque(x, y)] });
        el.dispatchEvent(evento("touchstart", x0!, y0!));
        el.dispatchEvent(evento("touchend", x1!, y1!));
      },
      [de[0], de[1], a[0], a[1]],
    );
  }

  test("se avanza deslizando a la izquierda, se vuelve a la derecha y deslizar hacia abajo salta", async ({ app }) => {
    test.skip(!celular(app), "el deslizamiento es del celular");
    const avisos = await entrar(app, "propietario");
    await repetirTour(app);
    await deslizar(app, [250, 600], [60, 605]);
    await expect(tarjeta(app).getByText("Paso 2 de 5")).toBeVisible();
    await deslizar(app, [60, 600], [250, 598]);
    await expect(tarjeta(app).getByText("Paso 1 de 5")).toBeVisible();
    // Un deslizamiento muy corto no cuenta.
    await deslizar(app, [200, 600], [180, 600]);
    await expect(tarjeta(app).getByText("Paso 1 de 5")).toBeVisible();
    await deslizar(app, [180, 400], [185, 560]);
    await expect(tarjeta(app)).toHaveCount(0);
    await expect.poll(() => avisos.tour).toBe(1);
  });

  test("dentro de un chat la barra de abajo no existe: no queda ninguna zona que señalar, así que el tour no tiene pasos", async ({ app }) => {
    test.skip(!celular(app), "es del celular");
    await entrar(app, "propietario");
    await abrir(app, "/bandeja");
    // Con la barra visible hay zonas que señalar (si no, la comprobación de abajo no probaría nada).
    await expect(anclaje(app, "bandeja")).toBeVisible();
    const primero = app.locator('a[href^="/bandeja/"]').first();
    await expect(primero).toBeVisible();
    await primero.click();
    await expect(app).toHaveURL(/\/bandeja\/[^/]+/);
    await expect(app.locator('[data-tour]:visible')).toHaveCount(0);
  });

});
