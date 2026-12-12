import { z } from 'zod';
import type { AjustesLlamada, DiaDeLlamada } from './adapters/whatsapp-llamadas.js';

export const DIAS_DE_LLAMADA: DiaDeLlamada[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/** Horario con el que se ofrece activar las llamadas: lunes a viernes, 8:00 a 18:00, hora de Colombia. */
export const AJUSTES_DE_LLAMADA_INICIALES: AjustesLlamada = {
  activo: true,
  zonaHoraria: 'America/Bogota',
  dias: DIAS_DE_LLAMADA.slice(0, 5).map((dia) => ({ dia, abre: '0800', cierra: '1800' })),
};

const hora = z.string().regex(/^([01]\d|2[0-3])[0-5]\d$/, 'La hora va en cuatro cifras, por ejemplo 0800');

const zonaValida = (zona: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zona });
    return true;
  } catch {
    return false;
  }
};

/** Un tramo por día (la hora de abrir es antes que la de cerrar) y ningún día repetido. */
export const ajustesDeLlamadaSchema = z
  .object({
    activo: z.boolean(),
    zonaHoraria: z.string().trim().min(1).max(64).refine(zonaValida, 'Esa zona horaria no existe'),
    dias: z
      .array(z.object({ dia: z.enum(DIAS_DE_LLAMADA as [DiaDeLlamada, ...DiaDeLlamada[]]), abre: hora, cierra: hora }).strict())
      .max(7),
  })
  .strict()
  .superRefine((v, ctx) => {
    const vistos = new Set<string>();
    v.dias.forEach((d, i) => {
      if (vistos.has(d.dia)) ctx.addIssue({ code: 'custom', path: ['dias', i, 'dia'], message: 'Cada día va una sola vez' });
      vistos.add(d.dia);
      if (d.abre >= d.cierra) ctx.addIssue({ code: 'custom', path: ['dias', i, 'cierra'], message: 'Debe cerrar después de abrir' });
    });
  });
