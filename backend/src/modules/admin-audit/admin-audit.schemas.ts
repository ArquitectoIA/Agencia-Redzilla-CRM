import { z } from 'zod';
import { TIPOS_DE_ACCION } from '../audit/acciones-del-equipo.js';

const fecha = z.iso.date();

/** G3 · Filtros de la consulta del equipo: cuenta, persona, tipo de acción y fechas. Todo opcional. */
export const consultaDeAuditoriaSchema = z.object({
  cuentaId: z.string().trim().min(1).max(64).optional(),
  personaId: z.string().trim().min(1).max(64).optional(),
  accion: z.enum(Object.keys(TIPOS_DE_ACCION) as [string, ...string[]]).optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
  cursor: z.string().trim().max(80).optional(),
  limite: z.coerce.number().int().min(1).max(100).default(30),
});
export type ConsultaDeAuditoria = z.infer<typeof consultaDeAuditoriaSchema>;
