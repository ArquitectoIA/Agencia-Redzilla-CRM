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
}

export const redzyService = {
  pedir: (text: string) => api.post<PlanRedzy>("/redzy/pedir", { text }),
  ejecutar: (action: AccionAprobada) => api.post<ResultadoRedzy>("/redzy/ejecutar", { action }),
};
