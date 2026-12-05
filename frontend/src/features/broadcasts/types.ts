/** `DRAFT` existe en el servidor pero no se usa (no hay borradores): no se muestra. */
export type BroadcastStatus = "SCHEDULED" | "SENDING" | "FINISHED" | "CANCELED";

/** Por qué se canceló. Vacío cuando una cancelación automática no tiene un motivo que mostrar. */
export type CancelReason = "MANUAL" | "TEMPLATE" | "CHANNEL" | "PERMISSION";

export interface Counters {
  recipients: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  replied: number;
  pending: number;
}

export type Percentages = Record<"sent" | "delivered" | "read" | "failed" | "replied", number>;

/** Una fila de `GET /api/broadcasts`. */
export interface Broadcast {
  id: string;
  name: string;
  status: BroadcastStatus;
  cancelReason: CancelReason | null;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  counters: Counters;
  percentages: Percentages;
}

/** Lo que trae el aviso en vivo `broadcast.updated`: solo estado y números. */
export interface BroadcastNotice {
  id: string;
  status: BroadcastStatus;
  counters: Counters;
  percentages: Percentages;
}

/** `GET /api/broadcasts/access`. */
export interface BroadcastsAccess {
  canSend: boolean;
  canConfigure: boolean;
}

export const STATUS_LABEL: Record<BroadcastStatus, string> = {
  SCHEDULED: "Programada",
  SENDING: "Enviando",
  FINISHED: "Terminada",
  CANCELED: "Cancelada",
};

export const CANCEL_REASON_LABEL: Record<CancelReason, string> = {
  MANUAL: "La cancelaste",
  TEMPLATE: "La plantilla ya no estaba disponible",
  CHANNEL: "El canal ya no estaba conectado",
  PERMISSION: "Quien la creó ya no podía enviar difusiones",
};
