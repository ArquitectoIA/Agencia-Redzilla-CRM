export interface SequenceStep {
  id?: string;
  waitDays: number;
  text: string;
  templateName: string;
  templateLanguage?: string | null;
}

export interface Sequence {
  id: string;
  name: string;
  isActive: boolean;
  tagId: string | null;
  channelId: string | null;
  steps: SequenceStep[];
}

export interface SequenceSummary extends Omit<Sequence, "steps"> {
  stepCount: number;
  activeCount: number;
}

export type EnrollmentStatus = "ACTIVE" | "COMPLETED" | "STOPPED" | "FAILED";

export interface Enrollment {
  id: string;
  personId: string;
  personName: string | null;
  status: EnrollmentStatus;
  source: "MANUAL" | "TAG" | "FLOW";
  stepIndex: number;
  nextRunAt: string;
  stopReason: "REPLIED" | "MANUAL" | "OPTED_OUT" | "BLOCKED" | null;
  lastError: string | null;
  startedAt: string;
}

export interface EnrollResult {
  enrolled: number;
  skipped: { notFound: number; optedOut: number; blocked: number; alreadyIn: number };
}

export const STATUS_LABEL: Record<EnrollmentStatus, string> = { ACTIVE: "En curso", COMPLETED: "Terminó", STOPPED: "Detenida", FAILED: "Falló" };
export const STOP_LABEL = { REPLIED: "Respondió", MANUAL: "La sacaron a mano", OPTED_OUT: "Pidió no recibir más", BLOCKED: "Contacto bloqueado" } as const;
export const SOURCE_LABEL = { MANUAL: "A mano", TAG: "Por etiqueta", FLOW: "Desde un flujo" } as const;

/** Cómo se lee la espera de un paso. */
export function esperaTexto(days: number, first: boolean): string {
  if (days === 0) return first ? "Enseguida" : "Sin espera";
  return `${days} ${days === 1 ? "día" : "días"} ${first ? "después de entrar" : "después del paso anterior"}`;
}
