import { z } from 'zod';

/** Aviso de Bold (formato CloudEvents). Solo se leen los campos que hacen falta; el resto se ignora. */
export const boldEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  data: z
    .object({
      payment_id: z.string().optional(),
      amount: z.object({ total: z.coerce.number() }).partial().optional(),
      metadata: z.object({ reference: z.string().optional() }).partial().optional(),
    })
    .passthrough()
    .optional(),
});
export type BoldEvent = z.infer<typeof boldEventSchema>;
