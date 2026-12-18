import { z } from 'zod';
import { ORIGENES } from './google-state.js';

export const startQuerySchema = z.object({ from: z.enum(ORIGENES).default('login') });
export type StartQuery = z.infer<typeof startQuerySchema>;

export const pendingSchema = z.object({ token: z.string().min(10).max(200) });
export type PendingInput = z.infer<typeof pendingSchema>;

export const completeSchema = z.object({
  token: z.string().min(10).max(200),
  businessName: z.string().trim().min(2, 'Escribe el nombre de tu negocio').max(80, 'El nombre es demasiado largo'),
});
export type CompleteInput = z.infer<typeof completeSchema>;
