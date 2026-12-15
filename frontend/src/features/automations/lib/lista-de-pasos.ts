import type { Edge, Node } from "@xyflow/react";

/**
 * Lógica de la vista de lista del flujo en celular (U4). El flujo es un grafo: la lista lo recorre desde el disparador sin
 * cambiarlo, y agregar o quitar un paso solo toca las uniones de ese paso.
 */

/** Un lugar donde cabe un paso nuevo: la salida de un paso. En una condición la salida es «yes» (sí) o «no»; en los demás, `null`. */
export type Hueco = { desde: string; salida: "yes" | "no" | null };

export type Fila =
  | { tipo: "paso"; id: string; nivel: number; rama: "yes" | "no" | null }
  /** Un camino de una condición que todavía no lleva a ningún paso. */
  | { tipo: "hueco"; hueco: Hueco; nivel: number }
  /** El camino llega a un paso que ya se mostró más arriba (dos caminos que se juntan). */
  | { tipo: "repite"; id: string; nivel: number; rama: "yes" | "no" | null };

export interface ListaDePasos {
  /** Lo que se ejecuta: desde el disparador, en orden. */
  filas: Fila[];
  /** Pasos que no están unidos al disparador: se ven aparte para no perderlos. */
  sueltas: Fila[];
}

const salidaDe = (e: Pick<Edge, "sourceHandle">) => (e.sourceHandle === "yes" || e.sourceHandle === "no" ? e.sourceHandle : null);

export function armarLista(nodes: Pick<Node, "id" | "position" | "data">[], edges: Pick<Edge, "source" | "target" | "sourceHandle">[]): ListaDePasos {
  const porId = new Map(nodes.map((n) => [n.id, n]));
  const vistos = new Set<string>();
  let destino: Fila[] = [];

  function recorrer(id: string, nivel: number, rama: "yes" | "no" | null) {
    if (vistos.has(id)) {
      destino.push({ tipo: "repite", id, nivel, rama });
      return;
    }
    vistos.add(id);
    destino.push({ tipo: "paso", id, nivel, rama });
    if (porId.get(id)?.data.kind === "condition") {
      for (const salida of ["yes", "no"] as const) {
        const e = edges.find((x) => x.source === id && salidaDe(x) === salida && porId.has(x.target));
        if (e) recorrer(e.target, nivel + 1, salida);
        else destino.push({ tipo: "hueco", hueco: { desde: id, salida }, nivel: nivel + 1 });
      }
      return;
    }
    const siguientes = edges.filter((x) => x.source === id && porId.has(x.target));
    // Un solo camino sigue en la misma columna; si el paso se abre en varios, cada uno baja un nivel.
    for (const e of siguientes) recorrer(e.target, siguientes.length > 1 ? nivel + 1 : nivel, null);
  }

  const disparador = nodes.find((n) => n.data.kind === "trigger");
  const filas: Fila[] = [];
  destino = filas;
  if (disparador) recorrer(disparador.id, 0, null);

  const sueltas: Fila[] = [];
  destino = sueltas;
  // Primero los que nadie apunta (cabezas de cada tramo suelto); después lo que quede, por si hay un círculo sin cabeza.
  const apuntados = new Set(edges.map((e) => e.target));
  const porAltura = [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  for (const n of porAltura) if (!vistos.has(n.id) && !apuntados.has(n.id)) recorrer(n.id, 0, null);
  for (const n of porAltura) if (!vistos.has(n.id)) recorrer(n.id, 0, null);

  return { filas, sueltas };
}

/** Todos los lugares donde se puede agregar un paso (solo en la parte unida al disparador), en orden de la lista. */
export function huecosPosibles(nodes: Pick<Node, "id" | "data">[], filas: Fila[]): Hueco[] {
  const huecos: Hueco[] = [];
  for (const f of filas) {
    if (f.tipo !== "paso") continue;
    const n = nodes.find((x) => x.id === f.id);
    if (n?.data.kind === "condition") huecos.push({ desde: f.id, salida: "yes" }, { desde: f.id, salida: "no" });
    else huecos.push({ desde: f.id, salida: null });
  }
  return huecos;
}

/** Donde cae un paso nuevo si la persona no elige: el final del camino principal (un camino de condición vacío, o el último paso que no sigue a nadie). */
export function huecoPorDefecto(huecos: Hueco[], edges: Pick<Edge, "source" | "target" | "sourceHandle">[]): Hueco | undefined {
  const libre = (h: Hueco) => !edges.some((e) => e.source === h.desde && salidaDe(e) === h.salida);
  const libres = huecos.filter(libre);
  return libres.at(-1) ?? huecos.at(-1);
}

export const mismoHueco = (a: Hueco, b: Hueco) => a.desde === b.desde && a.salida === b.salida;
export const claveDeHueco = (h: Hueco) => `${h.desde}|${h.salida ?? ""}`;
export const huecoDeClave = (k: string): Hueco => {
  const [desde, salida] = k.split("|");
  return { desde, salida: salida === "yes" || salida === "no" ? salida : null };
};

/**
 * El servidor exige una posición x,y por paso. Un paso nuevo cae debajo de todo lo dibujado, para no encimarse con nada;
 * si sale de una condición, un poco a la izquierda (sí) o a la derecha (no), como en el lienzo del computador.
 */
export function posicionNueva(nodes: Pick<Node, "id" | "position">[], hueco: Hueco): { x: number; y: number } {
  const padre = nodes.find((n) => n.id === hueco.desde);
  const abajo = nodes.reduce((y, n) => Math.max(y, n.position.y), 0);
  const corrimiento = hueco.salida === "yes" ? -140 : hueco.salida === "no" ? 140 : 0;
  return { x: (padre?.position.x ?? 0) + corrimiento, y: abajo + 150 };
}

/**
 * Une el paso nuevo en el hueco. Si ese hueco ya llevaba a otro paso, el nuevo se mete en medio: el flujo no se corta.
 * Si el nuevo es una condición, lo que seguía queda en su camino «sí».
 */
export function unirNuevo(edges: Edge[], hueco: Hueco, nuevoId: string, esCondicion: boolean): Edge[] {
  const esDelHueco = (e: Edge) => e.source === hueco.desde && salidaDe(e) === hueco.salida;
  const siguientes = edges.filter(esDelHueco);
  const entra: Edge = { id: `e${nuevoId}`, source: hueco.desde, target: nuevoId, sourceHandle: hueco.salida ?? undefined, animated: true };
  const sale: Edge[] = siguientes.map((e, i) => ({ id: `e${nuevoId}_${i}`, source: nuevoId, target: e.target, sourceHandle: esCondicion ? "yes" : undefined, animated: true }));
  return [...edges.filter((e) => !esDelHueco(e)), entra, ...sale];
}

/**
 * Quita un paso y vuelve a unir lo que quedó cortado: cada paso que llevaba a él pasa a llevar a lo que él seguía.
 * Una condición abre dos caminos y no hay una sola salida para reconectar: sus pasos quedan sueltos y se avisa (`dejoSueltos`).
 * El disparador no se quita.
 */
export function quitarPaso(nodes: Node[], edges: Edge[], id: string): { nodes: Node[]; edges: Edge[]; dejoSueltos: boolean } {
  const paso = nodes.find((n) => n.id === id);
  if (!paso || paso.data.kind === "trigger") return { nodes, edges, dejoSueltos: false };
  const entran = edges.filter((e) => e.target === id);
  const salen = edges.filter((e) => e.source === id);
  const resto = edges.filter((e) => e.source !== id && e.target !== id);
  const esCondicion = paso.data.kind === "condition";
  const repuestas: Edge[] = [];
  if (!esCondicion) {
    for (const e of entran) {
      for (const s of salen) {
        if (e.source === s.target) continue;
        const repetida = [...resto, ...repuestas].some((x) => x.source === e.source && (x.sourceHandle ?? null) === (e.sourceHandle ?? null) && x.target === s.target);
        if (!repetida) repuestas.push({ id: `r_${e.source}_${e.sourceHandle ?? "s"}_${s.target}`, source: e.source, target: s.target, sourceHandle: e.sourceHandle ?? undefined, animated: true });
      }
    }
  }
  return { nodes: nodes.filter((n) => n.id !== id), edges: [...resto, ...repuestas], dejoSueltos: esCondicion && salen.length > 0 };
}
