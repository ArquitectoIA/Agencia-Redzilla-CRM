/** El servidor admite de 2 a 80 caracteres en el nombre de una automatización. */
export const NOMBRE_MAXIMO = 80;
export const NOMBRE_MINIMO = 2;

const normal = (n: string) => n.trim().toLowerCase();

/** Si el nombre ya está en uso, devuelve el mismo con « (2)», « (3)»… (igual que lo hace el servidor al guardar). */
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
