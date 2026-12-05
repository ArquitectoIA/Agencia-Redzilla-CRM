import { z } from 'zod';

/** Cada lista de filtros: sin vacías (una lista vacía no se ignora, se rechaza) y con tope. */
const idList = z.array(z.string().min(1).max(64)).min(1).max(200);
const instant = z.iso.datetime({ offset: true });

const filtersSchema = z
  .object({
    tagIds: idList.optional(),
    stageIds: idList.optional(),
    ownerIds: idList.optional(),
    channelIds: idList.optional(),
    lastMessage: z
      .object({ before: instant.optional(), after: instant.optional() })
      .strict()
      .refine((l) => !!l.before || !!l.after, 'Indica una fecha de «antes» o de «después»')
      .optional(),
  })
  .strict()
  .refine((f) => Object.values(f).some((v) => v !== undefined), 'Los filtros necesitan al menos un criterio');

/**
 * Audiencia de una difusión: al menos un criterio activo, un archivo (`importId`) o la marca explícita `all: true`
 * («todos los contactos»), que va sola. Sin ninguno, o con `all` mezclado con otra cosa, se rechaza.
 */
export const audienceSchema = z
  .object({
    filters: filtersSchema.optional(),
    importId: z.string().min(1).max(64).optional(),
    all: z.literal(true).optional(),
  })
  .strict()
  .refine((a) => (a.all ? !a.filters && !a.importId : !!a.filters || !!a.importId), 'La audiencia necesita filtros, un archivo, o all: true para todos los contactos');

const fallback = z.string().trim().min(1).max(200);

/** De dónde sale el valor de un hueco de la plantilla. */
export const varSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('FIELD'), field: z.enum(['firstName', 'name']), fallback }).strict(),
  z.object({ kind: z.literal('COLUMN'), column: z.string().min(1).max(200), fallback }).strict(),
  z.object({ kind: z.literal('TEXT'), text: z.string().trim().min(1).max(1000) }).strict(),
]);
export type VarSource = z.infer<typeof varSourceSchema>;
export type Variables = Record<string, VarSource>;

export const draftSchema = z.object({
  name: z.string().trim().min(1).max(120),
  channelId: z.string().min(1).max(64),
  template: z.object({ name: z.string().min(1).max(512), language: z.string().min(2).max(20) }).strict(),
  /** Llave del hueco (`header.<nombre>` o `body.<nombre>`) → su origen. */
  variables: z.record(z.string().regex(/^(header|body)\.[A-Za-z0-9_]+$/), varSourceSchema).default({}),
  /** Archivo de la biblioteca para la cabecera. El identificador de Meta no se guarda en el borrador (R34). */
  mediaFileId: z.string().min(1).max(64).nullish(),
  audience: audienceSchema,
});
export type Draft = z.infer<typeof draftSchema>;

/** Al editar una programada hace falta volver a marcar la casilla (R7). */
export const updateDraftSchema = draftSchema.extend({ consent: z.boolean().optional() });
export type UpdateDraft = z.infer<typeof updateDraftSchema>;
