import { z } from 'zod';
import { emailField, newPasswordField, tokenField } from '../auth/auth.schemas.js';

export const registerSchema = z.object({
  businessName: z.string().trim().min(2, 'Escribe el nombre de tu negocio').max(80, 'El nombre es demasiado largo'),
  email: emailField,
  password: newPasswordField,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const verifySchema = z.object({ token: tokenField, password: z.string().min(1, 'Escribe tu contraseña').max(200) });
export type VerifyInput = z.infer<typeof verifySchema>;
