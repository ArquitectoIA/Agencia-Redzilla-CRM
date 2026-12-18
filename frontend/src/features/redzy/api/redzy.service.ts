import { api } from "@/lib/api/client";

export type TipoDeAccion = "TAG_CONTACTS" | "MOVE_STAGE" | "CREATE_FOLLOWUP" | "DAY_SUMMARY" | "OPEN_BROADCAST" | "OPEN_FLOW" | "SCHEDULE_MESSAGE" | "SUGGEST_TEMPLATE";

/** Lo que el servidor ya resolvió y la persona aprueba con «Sí, hazlo». Se devuelve tal cual: el servidor lo vuelve a validar. */
export type AccionAprobada = { type: "TAG_CONTACTS" | "MOVE_STAGE" | "CREATE_FOLLOWUP" | "SCHEDULE_MESSAGE"; [campo: string]: unknown };

export interface VistaPreviaItem {
  type: TipoDeAccion;
  title: string;
  /** A cuántos afecta; `null` si solo informa o abre una pantalla. */
  count: number | null;
  examples: string[];
  warnings: string[];
  approved: AccionAprobada | null;
  /** Pantalla que se abre ya llenada (difusión, flujo). */
  href: string | null;
  /** Por qué no se puede, en palabras de la persona. */
  blocked: string | null;
}

export interface PlanRedzy {
  message: string;
  needsClarification: boolean;
  items: VistaPreviaItem[];
}

export interface ResultadoRedzy {
  ok: true;
  changed: number;
  message: string;
  /** Lo que hizo, en pasado (para el aviso de «Deshacer»). */
  title: string;
  /** La acción quedó anotada (D2): con este id se deshace. */
  actionId: string;
  /** Si tiene vuelta atrás. */
  reversible: boolean;
  undoUntil: string;
}

/** Una fila de «Lo que hizo Redzy» (D2). */
export interface AccionDeRedzy {
  id: string;
  type: "TAG_CONTACTS" | "MOVE_STAGE" | "CREATE_FOLLOWUP" | "SCHEDULE_MESSAGE";
  /** Lo que hizo, en pasado («Etiquetó con «Interesados»»). */
  title: string;
  affected: number;
  approvedById: string;
  approvedByName: string;
  createdAt: string;
  status: "DONE" | "UNDONE";
  reversible: boolean;
  undoneAt: string | null;
  undoneByName: string | null;
  undoneCount: number | null;
  undoUntil: string;
  canUndo: boolean;
  /** Por qué no hay botón (si ya se hizo y no se puede). */
  cannotUndoReason: string | null;
}

export interface ResultadoDeshacer {
  ok: true;
  undone: number;
  message: string;
}

export const redzyService = {
  pedir: (text: string) => api.post<PlanRedzy>("/redzy/pedir", { text }),
  ejecutar: (action: AccionAprobada) => api.post<ResultadoRedzy>("/redzy/ejecutar", { action }),
  acciones: () => api.get<{ items: AccionDeRedzy[] }>("/redzy/acciones"),
  deshacer: (id: string) => api.post<ResultadoDeshacer>(`/redzy/acciones/${id}/deshacer`),
};
