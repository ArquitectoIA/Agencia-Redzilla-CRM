import { z } from 'zod';

/** Lo que se acepta al editar una etiqueta (y la base de lo que se acepta al crearla). */
export const tagSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  category: z.string().max(30).optional(),
});

/** Al crear, `system: true` la hace una etiqueta del sistema propia. Solo se manda al crear: editar no la cambia de grupo. */
export const crearSchema = tagSchema.extend({ system: z.boolean().optional() });
