import type { Page, Route } from "@playwright/test";

/**
 * La red de seguridad contra envíos reales de las pruebas de difusiones. Una sola, usada por todas.
 *
 * Todo `POST /api/broadcasts` que haga una pantalla se corta en el navegador (500 «BLOQUEADO») y queda apuntado en
 * `peligrosos`, salvo que cumpla LAS DOS condiciones a la vez:
 *   1. el nombre empieza por «E2E real » (es de prueba y la limpieza sabe encontrarlo), y
 *   2. trae `at` (programada) a MÁS de 150 días (nunca sale sola; la prueba la cancela).
 * Lo que pasa se deja seguir con `route.fallback()`: llega al siguiente manejador (un doble de la prueba) o, si no hay,
 * al servidor. Cada prueba debe comprobar al terminar que `peligrosos` está vacío.
 */

export const DIA = 86_400_000;
/** Todo lo que programan las pruebas contra el servidor real lleva este comienzo. */
export const PREFIJO_REAL = "E2E real ";
/** A cuántos días de hoy tiene que estar una programada de prueba para que la red la deje pasar. */
export const DIAS_LEJOS = 150;

/** `/api/broadcasts` con o sin barra final y con o sin consulta (no `/preview`, `/access` ni `/imports/...`). */
export const URL_CREAR = /\/api\/broadcasts\/?(\?.*)?$/;
export const esCrear = (url: string) => URL_CREAR.test(url);

export interface Salida {
  /** Todo `POST /api/broadcasts` que la pantalla mandó (lo haya contestado un doble o el servidor). */
  envios: { cuerpo: Record<string, unknown>; url: string }[];
  /** Los que habrían llegado al servidor real sin ser una programada de prueba a futuro lejano: la prueba debe fallar. */
  peligrosos: Record<string, unknown>[];
}

/** ¿Se deja pasar este cuerpo? Solo con las dos condiciones. */
export function esDePruebaLejana(cuerpo: { at?: unknown; name?: unknown }, ahora = Date.now()): boolean {
  const lejos = typeof cuerpo.at === "string" && new Date(cuerpo.at).getTime() - ahora > DIAS_LEJOS * DIA;
  return lejos && typeof cuerpo.name === "string" && cuerpo.name.startsWith(PREFIJO_REAL);
}

/** Instala la red de seguridad. Se registra primero: lo que cada prueba registre después tiene prioridad. */
export async function protegerEnvios(page: Page): Promise<Salida> {
  const salida: Salida = { envios: [], peligrosos: [] };
  page.on("request", (r) => {
    if (r.method() === "POST" && esCrear(r.url())) salida.envios.push({ cuerpo: r.postDataJSON() as Record<string, unknown>, url: r.url() });
  });
  await page.route(URL_CREAR, async (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const cuerpo = (route.request().postDataJSON() ?? {}) as { at?: unknown; name?: unknown };
    if (esDePruebaLejana(cuerpo)) return route.fallback();
    salida.peligrosos.push(cuerpo as Record<string, unknown>);
    return route.fulfill({ status: 500, json: { message: "BLOQUEADO por la prueba: no se envía nada de verdad" } });
  });
  return salida;
}
