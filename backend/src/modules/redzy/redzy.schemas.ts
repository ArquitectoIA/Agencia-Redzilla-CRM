import { z } from 'zod';
import type { AccountRole } from '../../generated/prisma/client.js';

const ESTADOS = ['NEW', 'INTERESTED', 'CUSTOMER', 'LOST'] as const;

/** Lo que pide la persona, en una frase. */
export const pedirSchema = z.object({ text: z.string().trim().min(2).max(600) });
export type PedirInput = z.infer<typeof pedirSchema>;

/**
 * Lo que la IA PROPONE, en nombres (no en ids): una lista cerrada. Nada de aquí se ejecuta; el servidor lo resuelve,
 * lo muestra en la vista previa y solo tras el «sí» de la persona lo ejecuta con sus permisos.
 */
export const propuestaAccionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('TAG_CONTACTS'), tagName: z.string().trim().min(1).max(60), fromTagName: z.string().trim().max(60).optional(), search: z.string().trim().max(80).optional(), statuses: z.array(z.enum(ESTADOS)).max(4).optional(), withinDays: z.number().int().min(1).max(365).optional() }),
  z.object({ type: z.literal('MOVE_STAGE'), fromStage: z.string().trim().min(1).max(60), toStage: z.string().trim().min(1).max(60) }),
  z.object({ type: z.literal('CREATE_FOLLOWUP'), title: z.string().trim().min(1).max(200), dueAt: z.string().datetime({ offset: true }), contactSearch: z.string().trim().max(80).optional() }),
  z.object({ type: z.literal('DAY_SUMMARY') }),
  z.object({ type: z.literal('OPEN_BROADCAST'), name: z.string().trim().max(80).optional(), tagName: z.string().trim().max(60).optional() }),
  z.object({ type: z.literal('OPEN_FLOW'), name: z.string().trim().max(80).optional() }),
  z.object({ type: z.literal('SCHEDULE_MESSAGE'), contactSearch: z.string().trim().min(1).max(80), body: z.string().trim().min(1).max(1000), sendAt: z.string().datetime({ offset: true }) }),
  z.object({ type: z.literal('SUGGEST_TEMPLATE'), templateName: z.string().trim().min(1).max(120), contactSearch: z.string().trim().max(80).optional() }),
]);
export type PropuestaAccion = z.infer<typeof propuestaAccionSchema>;

export const propuestaSchema = z.object({
  /** Una frase corta de lo que Redzy entendió, o la pregunta si no entendió. */
  message: z.string().trim().max(400),
  /** `true` si no entendió: Redzy pregunta, no adivina. */
  needsClarification: z.boolean(),
  actions: z.array(propuestaAccionSchema).max(3),
});
export type Propuesta = z.infer<typeof propuestaSchema>;

/** Lo que el servidor ya resolvió (con ids de la cuenta) y que la persona aprobó con «Sí, hazlo». Lista cerrada. */
export const ejecutarSchema = z.object({
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('TAG_CONTACTS'), tagId: z.string().min(1).max(64), filter: z.object({ tagIds: z.array(z.string().min(1).max(64)).max(5).optional(), search: z.string().max(80).optional(), statuses: z.array(z.enum(ESTADOS)).max(4).optional(), from: z.string().datetime({ offset: true }).optional() }) }),
    z.object({ type: z.literal('MOVE_STAGE'), fromStageId: z.string().min(1).max(64), toStageId: z.string().min(1).max(64) }),
    z.object({ type: z.literal('CREATE_FOLLOWUP'), title: z.string().trim().min(1).max(200), dueAt: z.string().datetime({ offset: true }), personId: z.string().min(1).max(64).optional() }),
    z.object({ type: z.literal('SCHEDULE_MESSAGE'), conversationId: z.string().min(1).max(64), body: z.string().trim().min(1).max(1000), runAt: z.string().datetime({ offset: true }) }),
  ]),
});
export type EjecutarInput = z.infer<typeof ejecutarSchema>;
export type AccionAprobada = EjecutarInput['action'];

/** Quién puede hacer cada cosa a mano (mismos roles que las rutas de la plataforma): Redzy no da más permisos. */
export const ROLES_POR_ACCION: Record<string, readonly AccountRole[]> = {
  TAG_CONTACTS: ['OWNER', 'ADMIN', 'MANAGER'],
  MOVE_STAGE: ['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR'],
  CREATE_FOLLOWUP: ['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR'],
  DAY_SUMMARY: ['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR'],
  OPEN_BROADCAST: ['OWNER', 'ADMIN', 'MANAGER'],
  OPEN_FLOW: ['OWNER', 'ADMIN', 'MANAGER'],
  SCHEDULE_MESSAGE: ['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR'],
  SUGGEST_TEMPLATE: ['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR'],
};

export interface VistaPreviaItem {
  type: PropuestaAccion['type'];
  title: string;
  /** A cuántos afecta (solo las acciones que cambian algo). */
  count: number | null;
  examples: string[];
  /** Avisos que la persona debe leer antes del «sí». */
  warnings: string[];
  /** Lo que se ejecuta tras el «sí»; `null` si no se puede (falta algo o no tiene permiso). */
  approved: AccionAprobada | null;
  /** Para las que solo abren una pantalla ya llenada. */
  href: string | null;
  /** Por qué no se puede, en palabras de la persona. */
  blocked: string | null;
}

export interface PlanRedzy {
  message: string;
  needsClarification: boolean;
  items: VistaPreviaItem[];
}
