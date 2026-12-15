import { z } from 'zod';

export const MAX_STEPS = 20;
export const MAX_WAIT_DAYS = 30;

export const stepSchema = z.object({
  /** Días de espera antes de este paso (0 = enseguida). */
  waitDays: z.coerce.number().int().min(0).max(MAX_WAIT_DAYS),
  /** Texto que sale si el contacto escribió hace menos de 24 horas. */
  text: z.string().trim().min(1, 'Escribe el mensaje').max(1024),
  /** Plantilla aprobada que sale si pasaron más de 24 horas. */
  templateName: z.string().trim().min(1, 'Elige la plantilla de respaldo').max(512),
  templateLanguage: z.string().trim().min(2).max(16).optional(),
});

export const sequenceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  steps: z.array(stepSchema).min(1, 'Agrega al menos un paso').max(MAX_STEPS),
  tagId: z.string().min(1).nullable().optional(),
  channelId: z.string().min(1).nullable().optional(),
});

export const patchSequenceSchema = sequenceSchema.partial().extend({ isActive: z.boolean().optional() });

export const enrollSchema = z.object({ personIds: z.array(z.string().min(1)).min(1).max(500) });

export type SequenceInput = z.infer<typeof sequenceSchema>;
export type SequencePatch = z.infer<typeof patchSequenceSchema>;
