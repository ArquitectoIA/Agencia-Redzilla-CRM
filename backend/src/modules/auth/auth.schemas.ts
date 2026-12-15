import { z } from 'zod';

export const emailField = z.string().trim().toLowerCase().max(254).email('Correo inválido');
/** Contraseña nueva. El máximo evita pedirle a argon2 que resuma textos enormes. */
export const newPasswordField = z.string().min(10, 'La contraseña debe tener al menos 10 caracteres').max(200, 'La contraseña es demasiado larga');
export const tokenField = z.string().min(10).max(200);

export const forgotPasswordSchema = z.object({ email: emailField });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({ token: tokenField, password: newPasswordField });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo inválido'),
  password: z.string().min(1, 'Escribe tu contraseña'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(10),
  name: z.string().trim().min(2),
  password: z.string().min(10, 'La contraseña debe tener al menos 10 caracteres'),
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
