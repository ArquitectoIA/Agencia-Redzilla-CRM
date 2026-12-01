import { z } from 'zod';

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
