import { readFileSync } from "node:fs";
import { expect, test as base, type Page } from "@playwright/test";
import { ARCHIVO_SESIONES } from "./global-setup";
import type { Rol } from "./usuarios";

export { USUARIOS, type Rol } from "./usuarios";

/** Sesión de un rol, la que dejó `global-setup.ts` al comienzo de la corrida. */
export function sesionDe(rol: Rol): string {
  let guardadas: { sesiones: Partial<Record<Rol, string>> };
  try {
    guardadas = JSON.parse(readFileSync(ARCHIVO_SESIONES, "utf8"));
  } catch {
    throw new Error("Falta la sesión de la corrida: ¿se ejecutó con «pnpm test:e2e»? (global-setup.ts la crea)");
  }
  const sesion = guardadas.sesiones[rol];
  if (!sesion) throw new Error(`global-setup.ts no inició sesión para el rol «${rol}»: agrégalo a ROLES.`);
  return sesion;
}

interface Opciones {
  /** Rol con el que se abre la aplicación. Por defecto, gerente. */
  rol: Rol;
}

export const test = base.extend<Opciones & { app: Page }>({
  rol: ["gerente", { option: true }],
  /**
   * Página ya autenticada. La web arranca por su flujo normal (pide renovar la sesión al abrir) y aquí se le
   * contesta esa petición con la sesión real del rol. No se rota ninguna cookie ni se toca el código de la aplicación.
   * El token de acceso dura 15 minutos: una corrida completa tarda menos.
   */
  app: async ({ page, rol }, usar) => {
    const sesion = sesionDe(rol);
    await page.addInitScript(() => {
      // Avisos de instalación y de notificaciones ya vistos: no son parte de lo que se prueba.
      try {
        window.localStorage.setItem("redzy.pwa.install-guide-seen", "1");
        window.localStorage.setItem("redzy.pwa.push-prompt-seen", "1");
      } catch {
        /* sin almacenamiento */
      }
    });
    await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: sesion }));
    await usar(page);
  },
});

export { expect };

/**
 * Abre una ruta de la aplicación y espera a que pase la pantalla de carga de la sesión. El contenedor `main` solo
 * existe cuando la sesión está activa y se ve en todos los anchos (la barra lateral, en cambio, se oculta en móvil).
 */
export async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await expect(page.locator("main").first()).toBeVisible();
}

/** Píxeles de desplazamiento horizontal de la página. En móvil y escritorio deberían ser 0. */
export async function desplazamientoHorizontal(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
