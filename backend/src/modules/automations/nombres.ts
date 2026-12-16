/** El nombre de una automatización admite de 2 a 80 caracteres (automations.controller.ts). */
export const NOMBRE_MAXIMO = 80;

const normal = (n: string) => n.trim().toLowerCase();

/** Dos nombres son el mismo si solo cambian las mayúsculas o los espacios de los bordes. */
export const mismoNombre = (a: string, b: string) => normal(a) === normal(b);

/**
 * Devuelve el nombre tal cual si está libre; si no, le agrega « (2)», « (3)»… hasta encontrar uno libre.
 * Recorta el nombre base lo justo para que, con el número, no pase de 80 caracteres.
 */
export function nombreLibre(base: string, usados: string[]): string {
  const ocupados = new Set(usados.map(normal));
  const limpio = base.trim();
  if (!ocupados.has(normal(limpio))) return limpio;
  for (let n = 2; ; n++) {
    const sufijo = ` (${n})`;
    const candidato = `${limpio.slice(0, NOMBRE_MAXIMO - sufijo.length).trimEnd()}${sufijo}`;
    if (!ocupados.has(normal(candidato))) return candidato;
  }
}
