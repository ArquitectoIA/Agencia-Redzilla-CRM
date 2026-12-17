import { z } from 'zod';

/** Todo enlace de invitación a un grupo de WhatsApp empieza así. */
export const PREFIJO_GRUPO = 'https://chat.whatsapp.com/';

export const enlaceGrupoSchema = z.object({
  url: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v.startsWith(PREFIJO_GRUPO) && v.length > PREFIJO_GRUPO.length && !/\s/.test(v), { message: `El enlace debe empezar por ${PREFIJO_GRUPO}` }),
});
export type EnlaceGrupoInput = z.infer<typeof enlaceGrupoSchema>;

/** Número de asistencia: de 8 a 15 dígitos (con o sin +, espacios o guiones). Vacío = volver al número del servidor. */
export const numeroAsistenciaSchema = z.object({
  numero: z
    .string()
    .trim()
    .max(30)
    .transform((v) => v.replace(/[\s()+-]/g, ''))
    .refine((v) => v === '' || /^\d{8,15}$/.test(v), { message: 'El número debe tener de 8 a 15 dígitos' }),
});
export type NumeroAsistenciaInput = z.infer<typeof numeroAsistenciaSchema>;

const urlVideo = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && !u.username && !u.password;
    } catch {
      return false;
    }
  }, { message: 'El enlace del video debe empezar por https:// y no llevar usuario ni clave' });

export const videoSchema = z.object({
  titulo: z.string().trim().min(1, 'Escribe el título').max(120),
  tema: z.string().trim().min(1, 'Escribe el tema').max(60),
  url: urlVideo,
});
export type VideoInput = z.infer<typeof videoSchema>;

export const videoParcialSchema = videoSchema.partial().refine((v) => Object.keys(v).length > 0, { message: 'No hay nada que cambiar' });
export type VideoPatchInput = z.infer<typeof videoParcialSchema>;

export const ordenVideosSchema = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(500) });
