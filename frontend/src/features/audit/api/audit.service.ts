import { api } from "@/lib/api/client";

/** Quién actuó: una persona, la IA de la cuenta, Redzy (aprobado por una persona) o un flujo / el reloj. */
export type QuienActuo = "USER" | "AI" | "REDZY" | "AUTOMATION";

export interface AccionAuditada {
  id: string;
  at: string;
  action: string;
  category: string;
  /** Lo que hizo, en pasado y sin nombre: «puso la etiqueta «VIP» a un contacto». */
  text: string;
  detail: { etiqueta: string; valor: string }[];
  object: { type: string; id: string | null };
  actor: { kind: QuienActuo; id: string | null; name: string; approvedBy?: string };
  /** El flujo o la difusión que originó una acción automática. */
  source: { id: string; name: string } | null;
}

export interface FiltrosAuditoria {
  /** Persona del equipo. */
  actorId?: string;
  kind?: QuienActuo;
  type?: string;
  /** Fechas AAAA-MM-DD en la hora local de quien mira. */
  desde?: string;
  hasta?: string;
}

/** Inicio y fin del día local, en el formato que entiende el servidor. */
const inicioDia = (d: string) => new Date(`${d}T00:00:00`).toISOString();
const finDia = (d: string) => new Date(`${d}T23:59:59.999`).toISOString();

export const auditService = {
  lista: (f: FiltrosAuditoria, cursor?: string) =>
    api.get<{ items: AccionAuditada[]; nextCursor: string | null }>("/audit", {
      query: {
        take: 30,
        actorId: f.actorId,
        kind: f.kind,
        type: f.type,
        from: f.desde ? inicioDia(f.desde) : undefined,
        to: f.hasta ? finDia(f.hasta) : undefined,
        cursor,
      },
    }),
  tipos: () => api.get<{ id: string; label: string }[]>("/audit/types"),
};
