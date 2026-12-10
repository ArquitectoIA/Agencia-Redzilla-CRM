import type { BoardQuery, CanalDelChat } from "../types";

/** Rangos que se eligen en los filtros de fecha: «en los últimos…» o «sin movimiento desde hace más de…». */
export const RANGOS = [
  { value: "hoy", label: "Hoy", desde: 1 },
  { value: "7d", label: "Últimos 7 días", desde: 7 },
  { value: "30d", label: "Últimos 30 días", desde: 30 },
  { value: "90d", label: "Últimos 90 días", desde: 90 },
  { value: "mas3", label: "Hace más de 3 días", hasta: 3 },
  { value: "mas7", label: "Hace más de 7 días", hasta: 7 },
  { value: "mas30", label: "Hace más de 30 días", hasta: 30 },
] as const;

export type Rango = (typeof RANGOS)[number]["value"];

/** Lo que la persona eligió en la pantalla; se guarda en la dirección para poder volver con los mismos filtros. */
export interface FiltrosEmbudo {
  search: string;
  ownerId: string;
  canal: CanalDelChat | "";
  tagId: string;
  creada: Rango | "";
  interaccion: Rango | "";
  escribio: Rango | "";
  estancadas: boolean;
  favoritos: boolean;
  archivados: boolean;
  /** Chats que atiende la IA («on») o que no («off»). */
  ia: "" | "on" | "off";
}

export const SIN_FILTROS: FiltrosEmbudo = { search: "", ownerId: "", canal: "", tagId: "", creada: "", interaccion: "", escribio: "", estancadas: false, favoritos: false, archivados: false, ia: "" };

const DAY = 86_400_000;
const CLAVES: Record<keyof FiltrosEmbudo, string> = { search: "q", ownerId: "asesor", canal: "canal", tagId: "etiqueta", creada: "creada", interaccion: "interaccion", escribio: "escribio", estancadas: "estancadas", favoritos: "favoritos", archivados: "archivados", ia: "ia" };

export function filtrosDeUrl(p: URLSearchParams): FiltrosEmbudo {
  const rango = (k: string): Rango | "" => (RANGOS.some((r) => r.value === p.get(k)) ? (p.get(k) as Rango) : "");
  return {
    search: p.get(CLAVES.search) ?? "",
    ownerId: p.get(CLAVES.ownerId) ?? "",
    canal: (p.get(CLAVES.canal) as CanalDelChat | null) ?? "",
    tagId: p.get(CLAVES.tagId) ?? "",
    creada: rango(CLAVES.creada),
    interaccion: rango(CLAVES.interaccion),
    escribio: rango(CLAVES.escribio),
    estancadas: p.get(CLAVES.estancadas) === "1",
    favoritos: p.get(CLAVES.favoritos) === "1",
    archivados: p.get(CLAVES.archivados) === "1",
    ia: p.get(CLAVES.ia) === "on" ? "on" : p.get(CLAVES.ia) === "off" ? "off" : "",
  };
}

/** Escribe los filtros (solo los que tienen valor) en los parámetros de la dirección. */
export function filtrosAUrl(f: FiltrosEmbudo, base: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(base);
  for (const k of Object.keys(CLAVES) as (keyof FiltrosEmbudo)[]) {
    const v = f[k];
    if (v === "" || v === false) p.delete(CLAVES[k]);
    else p.set(CLAVES[k], v === true ? "1" : String(v));
  }
  return p;
}

export function cuantosFiltros(f: FiltrosEmbudo): number {
  return [f.ownerId, f.canal, f.tagId, f.creada, f.interaccion, f.escribio, f.ia].filter(Boolean).length + (f.estancadas ? 1 : 0) + (f.favoritos ? 1 : 0) + (f.archivados ? 1 : 0);
}

/** Pasa un rango a fechas. Se redondea a la hora para que la consulta no cambie a cada instante. */
function fechas(r: Rango | "", ahora: number): { desde?: string; hasta?: string } {
  const rango = RANGOS.find((x) => x.value === r);
  if (!rango) return {};
  const base = Math.floor(ahora / 3_600_000) * 3_600_000;
  if ("desde" in rango) return { desde: new Date(rango.value === "hoy" ? new Date(base).setHours(0, 0, 0, 0) : base - rango.desde * DAY).toISOString() };
  return { hasta: new Date(base - rango.hasta * DAY).toISOString() };
}

export function consultaDeFiltros(f: FiltrosEmbudo, pipelineId: string | undefined, ahora = Date.now()): BoardQuery {
  const creada = fechas(f.creada, ahora);
  const inter = fechas(f.interaccion, ahora);
  const escribio = fechas(f.escribio, ahora);
  return {
    pipelineId,
    search: f.search || undefined,
    ownerId: f.ownerId || undefined,
    channel: f.canal || undefined,
    tagId: f.tagId || undefined,
    createdFrom: creada.desde,
    createdTo: creada.hasta,
    interactionFrom: inter.desde,
    interactionTo: inter.hasta,
    seenFrom: escribio.desde,
    seenTo: escribio.hasta,
    onlyStale: f.estancadas || undefined,
    onlyFavorites: f.favoritos || undefined,
    onlyArchived: f.archivados || undefined,
    ai: f.ia || undefined,
  };
}
