import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal, p. ej. #E52228');

export const brandingSchema = z.object({
  primaryColor: hexColor.optional(),
  logoUrl: z.string().url().optional().or(z.literal('')),
  productName: z.string().max(40).optional(),
});

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9-]{3,40}$/, 'Solo minúsculas, números y guiones (3-40)');

export const createAgencySchema = z.object({
  name: z.string().trim().min(2),
  slug,
  branding: brandingSchema.optional(),
});

export const createAccountSchema = z.object({
  agencyId: z.string().min(1),
  name: z.string().trim().min(2),
  slug,
  niche: z.string().max(60).optional(),
  // En minúsculas, como lo busca el ingreso.
  ownerEmail: z.string().trim().toLowerCase().email(),
  ownerName: z.string().trim().min(2),
  /** Si no se envía, se genera una invitación para que el dueño cree su contraseña. */
  ownerPassword: z.string().min(10).optional(),
});

/** Plan de suscripción de una cuenta: un nombre corto (Básico, Profesional…). */
export const updateAccountPlanSchema = z.object({ plan: z.string().trim().min(1).max(40) });

/** Cada cuánto se renueva el plan. */
export const PERIODOS_DE_PLAN = ['MENSUAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL'] as const;
export const updateAccountPlanPeriodSchema = z.object({ periodo: z.enum(PERIODOS_DE_PLAN) });

/** Fecha de renovación del plan: «AAAA-MM-DD», o null para quitarla (el plan queda al día). */
export const updateAccountPlanDueSchema = z.object({ vence: z.union([z.iso.date(), z.null()]) });

/** A6 · Toda acción del equipo sobre una cuenta pide su motivo: queda en la auditoría junto a quién la hizo. */
const motivoSchema = z.string().trim().min(5, 'Escribe el motivo (mínimo 5 letras)').max(300);
export const suspenderCuentaSchema = z.object({ motivo: motivoSchema });
/** G3 · Entrar a ver una cuenta también pide su motivo. */
export const entrarCuentaSchema = z.object({ motivo: motivoSchema });
export const extenderPruebaSchema = z.object({ dias: z.number().int().min(1).max(30), motivo: motivoSchema });
/** «Activar» deja la cuenta al día hasta la fecha escrita (AAAA-MM-DD). */
export const activarCuentaSchema = z.object({ hasta: z.iso.date(), motivo: motivoSchema });

export const updateTenantStatusSchema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) });

export const updateAccountSettingsSchema = z.object({
  name: z.string().trim().min(2).optional(),
  branding: brandingSchema.optional(),
  saleLabel: z.enum(['Oportunidad', 'Pedido', 'Negocio', 'Cotización']).optional(),
  niche: z.string().max(60).optional(),
  currency: z.string().length(3).optional(),
  timezone: z.string().optional(),
  monthlySalesGoal: z.coerce.number().nonnegative().optional(),
  slaEnabled: z.boolean().optional(),
  slaNewLeadMinutes: z.coerce.number().int().min(1).max(240).optional(),
  slaOngoingMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  slaResolutionHours: z.number().int().min(1).max(720).nullable().optional(),
});

export type CreateAgencyInput = z.infer<typeof createAgencySchema>;
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountSettingsInput = z.infer<typeof updateAccountSettingsSchema>;
