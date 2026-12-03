/** Atajos de teclado de la bandeja: qué hace cada tecla y a qué chat se salta. */
export type AccionDeTecla = "siguiente" | "anterior" | "archivar" | "buscar" | "ayuda";

export const ATAJOS: { tecla: string; accion: AccionDeTecla; descripcion: string }[] = [
  { tecla: "J", accion: "siguiente", descripcion: "Chat siguiente" },
  { tecla: "K", accion: "anterior", descripcion: "Chat anterior" },
  { tecla: "E", accion: "archivar", descripcion: "Archivar el chat abierto" },
  { tecla: "/", accion: "buscar", descripcion: "Ir a la búsqueda" },
  { tecla: "?", accion: "ayuda", descripcion: "Ver esta ayuda" },
];

const POR_TECLA: Record<string, AccionDeTecla> = { j: "siguiente", k: "anterior", e: "archivar", "/": "buscar", "?": "ayuda" };

/** `escribiendo`: el foco está en un campo de texto, donde las letras son texto y no atajos. */
export function atajoDeTecla(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; escribiendo: boolean }): AccionDeTecla | null {
  if (e.escribiendo || e.ctrlKey || e.metaKey || e.altKey) return null;
  return POR_TECLA[e.key.toLowerCase()] ?? null;
}

/** Chat al que se salta desde el abierto. En los extremos se queda; sin chat abierto entra al primero. */
export function chatVecino(ids: string[], actual: string | undefined, paso: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const i = actual ? ids.indexOf(actual) : -1;
  if (i === -1) return ids[0];
  return ids[Math.min(ids.length - 1, Math.max(0, i + paso))];
}
