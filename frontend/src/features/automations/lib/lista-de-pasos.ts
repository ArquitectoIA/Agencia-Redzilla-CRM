import type { Edge, Node } from "@xyflow/react";
import { SALIDA_SIN_RESPUESTA, salidaDeBoton, type NodeData } from "../types";

/**
 * Lógica de la vista de lista del flujo en celular (U4). El flujo es un grafo: la lista lo recorre desde el disparador sin
 * cambiarlo, y agregar o quitar un paso solo toca las uniones de ese paso.
 */

/**
 * Las salidas de un paso que se abre en varios caminos: una condición tiene «yes» (sí) y «no»; un «Preguntar», una por botón
 * («btn:<id>») y «timeout» (no respondió). Los demás pasos no se abren: `null`.
 */
export function salidasDe(data: unknown): string[] | null {
  const d = data as NodeData | undefined;
  if (d?.kind === "condition") return ["yes", "no"];
  if (d?.kind === "question") return [...d.buttons.map((b) => salidaDeBoton(b.id)), SALIDA_SIN_RESPUESTA];
  return null;
}

/** La salida por la que sigue lo que antes seguía a un paso nuevo: «sí» en una condición, el primer botón en un «Preguntar». */
export const primeraSalidaDe = (data: unknown): string | undefined => salidasDe(data)?.[0];

/** Un lugar donde cabe un paso nuevo: la salida de un paso. En un paso que se abre en caminos, el nombre del camino; en los demás, `null`. */
export type Hueco = { desde: string; salida: string | null };

export type Fila =
  | { tipo: "paso"; id: string; nivel: number; rama: string | null; padre: string | null }
  /** Un camino de una condición que todavía no lleva a ningún paso. */
  | { tipo: "hueco"; hueco: Hueco; nivel: number }
  /** El camino llega a un paso que ya se mostró más arriba (dos caminos que se juntan). */
  | { tipo: "repite"; id: string; nivel: number; rama: string | null; padre: string | null };

export interface ListaDePasos {
  /** Lo que se ejecuta: desde el disparador, en orden. */
  filas: Fila[];
  /** Pasos que no están unidos al disparador: se ven aparte para no perderlos. */
  sueltas: Fila[];
}

const salidaDe = (e: Pick<Edge, "sourceHandle">) => e.sourceHandle || null;

export function armarLista(nodes: Pick<Node, "id" | "position" | "data">[], edges: Pick<Edge, "source" | "target" | "sourceHandle">[]): ListaDePasos {
  const porId = new Map(nodes.map((n) => [n.id, n]));
  const vistos = new Set<string>();
  let destino: Fila[] = [];

  function recorrer(id: string, nivel: number, rama: string | null, padre: string | null) {
    if (vistos.has(id)) {
      destino.push({ tipo: "repite", id, nivel, rama, padre });
      return;
    }
    vistos.add(id);
    destino.push({ tipo: "paso", id, nivel, rama, padre });
    const salidas = salidasDe(porId.get(id)?.data);
    if (salidas) {
      for (const salida of salidas) {
        const e = edges.find((x) => x.source === id && salidaDe(x) === salida && porId.has(x.target));
        if (e) recorrer(e.target, nivel + 1, salida, id);
        else destino.push({ tipo: "hueco", hueco: { desde: id, salida }, nivel: nivel + 1 });
      }
      return;
    }
    const siguientes = edges.filter((x) => x.source === id && porId.has(x.target));
    // Un solo camino sigue en la misma columna; si el paso se abre en varios, cada uno baja un nivel.
    for (const e of siguientes) recorrer(e.target, siguientes.length > 1 ? nivel + 1 : nivel, null, id);
  }

  const disparador = nodes.find((n) => n.data.kind === "trigger");
  const filas: Fila[] = [];
  destino = filas;
  if (disparador) recorrer(disparador.id, 0, null, null);

  const sueltas: Fila[] = [];
  destino = sueltas;
  // Primero los que nadie apunta (cabezas de cada tramo suelto); después lo que quede, por si hay un círculo sin cabeza.
  const apuntados = new Set(edges.map((e) => e.target));
  const porAltura = [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  for (const n of porAltura) if (!vistos.has(n.id) && !apuntados.has(n.id)) recorrer(n.id, 0, null, null);
  for (const n of porAltura) if (!vistos.has(n.id)) recorrer(n.id, 0, null, null);

  return { filas, sueltas };
}

/** Todos los lugares donde se puede agregar un paso (solo en la parte unida al disparador), en orden de la lista. */
export function huecosPosibles(nodes: Pick<Node, "id" | "data">[], filas: Fila[]): Hueco[] {
  const huecos: Hueco[] = [];
  for (const f of filas) {
    if (f.tipo !== "paso") continue;
    const salidas = salidasDe(nodes.find((x) => x.id === f.id)?.data);
    if (salidas) huecos.push(...salidas.map((salida) => ({ desde: f.id, salida })));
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
  const i = k.lastIndexOf("|");
  const salida = k.slice(i + 1);
  return { desde: k.slice(0, i), salida: salida || null };
};

/**
 * El servidor exige una posición x,y por paso. Un paso nuevo cae debajo de todo lo dibujado, para no encimarse con nada;
 * si sale de un paso con varios caminos, a su lado según el camino, como en el lienzo del computador.
 */
export function posicionNueva(nodes: Pick<Node, "id" | "position" | "data">[], hueco: Hueco): { x: number; y: number } {
  const padre = nodes.find((n) => n.id === hueco.desde);
  const abajo = nodes.reduce((y, n) => Math.max(y, n.position.y), 0);
  const salidas = salidasDe(padre?.data);
  const lugar = salidas && hueco.salida ? salidas.indexOf(hueco.salida) : -1;
  // Los caminos se reparten a los lados del paso: de izquierda a derecha, en el orden de sus salidas.
  const corrimiento = salidas && lugar >= 0 ? Math.round((lugar - (salidas.length - 1) / 2) * 280) : 0;
  return { x: (padre?.position.x ?? 0) + corrimiento, y: abajo + 150 };
}

/**
 * Une el paso nuevo en el hueco. Si ese hueco ya llevaba a otro paso, el nuevo se mete en medio: el flujo no se corta.
 * Si el nuevo se abre en caminos (condición o pregunta), lo que seguía queda en el primero (`primeraSalida`: «sí» o el primer botón).
 */
export function unirNuevo(edges: Edge[], hueco: Hueco, nuevoId: string, primeraSalida?: string): Edge[] {
  const esDelHueco = (e: Edge) => e.source === hueco.desde && salidaDe(e) === hueco.salida;
  const siguientes = edges.filter(esDelHueco);
  const entra: Edge = { id: `e${nuevoId}`, source: hueco.desde, target: nuevoId, sourceHandle: hueco.salida ?? undefined, animated: true };
  const sale: Edge[] = siguientes.map((e, i) => ({ id: `e${nuevoId}_${i}`, source: nuevoId, target: e.target, sourceHandle: primeraSalida, animated: true }));
  return [...edges.filter((e) => !esDelHueco(e)), entra, ...sale];
}

/**
 * Quita un paso y vuelve a unir lo que quedó cortado: cada paso que llevaba a él pasa a llevar a lo que él seguía.
 * Una condición o una pregunta abre varios caminos y no hay una sola salida para reconectar: sus pasos quedan sueltos y se avisa (`dejoSueltos`).
 * El disparador no se quita.
 */
export function quitarPaso(nodes: Node[], edges: Edge[], id: string): { nodes: Node[]; edges: Edge[]; dejoSueltos: boolean } {
  const paso = nodes.find((n) => n.id === id);
  if (!paso || paso.data.kind === "trigger") return { nodes, edges, dejoSueltos: false };
  const entran = edges.filter((e) => e.target === id);
  const salen = edges.filter((e) => e.source === id);
  const resto = edges.filter((e) => e.source !== id && e.target !== id);
  const seAbre = salidasDe(paso.data) !== null;
  const repuestas: Edge[] = [];
  if (!seAbre) {
    for (const e of entran) {
      for (const s of salen) {
        if (e.source === s.target) continue;
        const repetida = [...resto, ...repuestas].some((x) => x.source === e.source && (x.sourceHandle ?? null) === (e.sourceHandle ?? null) && x.target === s.target);
        if (!repetida) repuestas.push({ id: `r_${e.source}_${e.sourceHandle ?? "s"}_${s.target}`, source: e.source, target: s.target, sourceHandle: e.sourceHandle ?? undefined, animated: true });
      }
    }
  }
  return { nodes: nodes.filter((n) => n.id !== id), edges: [...resto, ...repuestas], dejoSueltos: seAbre && salen.length > 0 };
}
