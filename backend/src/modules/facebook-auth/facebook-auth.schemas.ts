import { z } from 'zod';
import { ORIGENES } from './facebook-state.js';

export const startQuerySchema = z.object({ from: z.enum(ORIGENES).default('login') });
export type StartQuery = z.infer<typeof startQuerySchema>;

const token = z.string().min(10).max(200);

export const pendingSchema = z.object({ token });
export type PendingInput = z.infer<typeof pendingSchema>;

export const codeSchema = z.object({
  token,
  email: z.string().trim().toLowerCase().email('Escribe un correo válido').max(254),
  businessName: z.string().trim().min(2, 'Escribe el nombre de tu negocio').max(80, 'El nombre es demasiado largo'),
});
export type CodeInput = z.infer<typeof codeSchema>;

export const confirmSchema = z.object({ token, code: z.string().trim().regex(/^\d{6}$/, 'El código tiene 6 números') });
export type ConfirmInput = z.infer<typeof confirmSchema>;
