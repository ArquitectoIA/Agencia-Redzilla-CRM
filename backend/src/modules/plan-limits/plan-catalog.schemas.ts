import { z } from 'zod';

const tope = (max: number) => z.number().int().min(1).max(max);

/**
 * A6 · Lo que el equipo edita de un plan: los tres topes de A5 y el precio mensual en pesos. El precio vacío (null) deja el plan
 * «por definir»: no se puede cobrar hasta que tenga uno. El tope diario de IA no va aquí: está en «IA de la plataforma».
 */
export const guardarPlanSchema = z.object({
  maxChannels: tope(1000),
  maxUsers: tope(10_000),
  maxActiveContacts: tope(10_000_000),
  monthlyPriceCop: z.union([z.number().int().min(1000).max(100_000_000), z.null()]),
});
export type GuardarPlanInput = z.infer<typeof guardarPlanSchema>;

export const nombreDePlanSchema = z.string().trim().min(1).max(40);
