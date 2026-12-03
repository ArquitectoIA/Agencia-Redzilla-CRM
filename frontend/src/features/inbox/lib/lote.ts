/** Cuántos chats se mandan al servidor a la vez al actuar sobre varios. */
const A_LA_VEZ = 4;

export interface ResultadoDelLote {
  hechos: string[];
  fallidos: { id: string; motivo: string }[];
}

/**
 * Aplica una acción a varios chats, de a pocos a la vez. Un chat que falla no detiene a los demás: queda anotado con su
 * motivo para poder contarle a la persona qué se logró y qué no. Los chats repetidos se aplican una sola vez.
 */
export async function aplicarEnLote(ids: string[], accion: (id: string) => Promise<unknown>): Promise<ResultadoDelLote> {
  const pendientes = [...new Set(ids)];
  const resultado: ResultadoDelLote = { hechos: [], fallidos: [] };
  async function trabajador() {
    for (let id = pendientes.shift(); id !== undefined; id = pendientes.shift()) {
      try {
        await accion(id);
        resultado.hechos.push(id);
      } catch (e) {
        resultado.fallidos.push({ id, motivo: e instanceof Error ? e.message : "error desconocido" });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, pendientes.length) }, trabajador));
  // Se devuelve en el orden en que se pidieron, no en el que fueron terminando.
  const orden = new Map(ids.map((id, i) => [id, i]));
  resultado.hechos.sort((a, b) => (orden.get(a) ?? 0) - (orden.get(b) ?? 0));
  resultado.fallidos.sort((a, b) => (orden.get(a.id) ?? 0) - (orden.get(b.id) ?? 0));
  return resultado;
}

const chats = (n: number) => `${n} ${n === 1 ? "chat" : "chats"}`;
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Lo que se le dice a la persona al terminar: qué se hizo, y si algo falló, cuánto y por qué. */
export function resumenDelLote(accion: string, r: ResultadoDelLote): { tipo: "ok" | "parcial" | "error"; texto: string; detalle?: string } {
  if (r.fallidos.length === 0) return { tipo: "ok", texto: `${mayuscula(accion)} ${chats(r.hechos.length)}` };
  if (r.hechos.length === 0) return { tipo: "error", texto: `No se pudo: ${r.fallidos[0].motivo}`, detalle: undefined };
  return {
    tipo: "parcial",
    texto: `${mayuscula(accion)} ${r.hechos.length} de ${r.hechos.length + r.fallidos.length} chats`,
    detalle: `${r.fallidos.length} no se pudo${r.fallidos.length === 1 ? "" : "ieron"}: ${r.fallidos[0].motivo}`,
  };
}
