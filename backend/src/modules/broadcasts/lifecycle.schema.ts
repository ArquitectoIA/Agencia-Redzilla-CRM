import { z } from 'zod';

/** La casilla de responsabilidad (R7). Se valida en el servicio para responder con un código claro si falta. */
export const startSchema = z.object({ consent: z.boolean().optional() }).strict();
export type StartInput = z.infer<typeof startSchema>;

export const scheduleSchema = z.object({ at: z.iso.datetime({ offset: true }), consent: z.boolean().optional() }).strict();
export type ScheduleInput = z.infer<typeof scheduleSchema>;
