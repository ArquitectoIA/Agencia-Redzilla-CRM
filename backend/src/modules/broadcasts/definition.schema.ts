import { z } from 'zod';
import { LIMITS } from '../channels/template-draft.js';

/**
 * Largo máximo del valor de un hueco. El proyecto no tiene un límite escrito por hueco; el único que existe es el del
 * texto completo de la cabecera (`LIMITS.headerText`) y del cuerpo (`LIMITS.body`). Un valor que pase ese tope no cabe
 * en ningún mensaje, así que se usa como cota. No es exacto (al texto fijo de la plantilla se le suma el valor).
 */
export const HEADER_TEXT_MAX = LIMITS.headerText;
export const BODY_TEXT_MAX = LIMITS.body;
export const slotMax = (key: string) => (key.startsWith('header.') ? HEADER_TEXT_MAX : BODY_TEXT_MAX);

/** Meta rechaza saltos de línea, tabulaciones y más de cuatro espacios seguidos dentro de un hueco. */
export const cleanSlotText = (value: string) => value.replace(/\s+/g, ' ').trim();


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

const fallback = z.string().transform(cleanSlotText).pipe(z.string().min(1).max(200));

/** De dónde sale el valor de un hueco de la plantilla. */
export const varSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('FIELD'), field: z.enum(['firstName', 'name']), fallback }).strict(),
  z.object({ kind: z.literal('COLUMN'), column: z.string().min(1).max(200), fallback }).strict(),
  z.object({ kind: z.literal('TEXT'), text: z.string().transform(cleanSlotText).pipe(z.string().min(1).max(1000)) }).strict(),
]);
export type VarSource = z.infer<typeof varSourceSchema>;
export type Variables = Record<string, VarSource>;

/** La definición completa de una difusión: lo único que se manda para ver el resumen y para crearla. */
export const definitionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  channelId: z.string().min(1).max(64),
  template: z.object({ name: z.string().min(1).max(512), language: z.string().min(2).max(20) }).strict(),
  /** Llave del hueco (`header.<nombre>` o `body.<nombre>`) → su origen. */
  variables: z
    .record(z.string().regex(/^(header|body)\.[A-Za-z0-9_]+$/), varSourceSchema)
    .default({})
    .superRefine((vars, ctx) => {
      for (const [key, source] of Object.entries(vars)) {
        const text = source.kind === 'TEXT' ? source.text : source.fallback;
        if (text.length > slotMax(key)) ctx.addIssue({ code: 'custom', path: [key], message: `El texto del hueco «${key}» pasa el largo que admite WhatsApp (${slotMax(key)} caracteres)` });
      }
    }),
  /** Archivo de la biblioteca para la cabecera. El identificador de Meta no se guarda con la difusión (R34). */
  mediaFileId: z.string().min(1).max(64).nullish(),
  audience: audienceSchema,
});
export type Definition = z.infer<typeof definitionSchema>;

/**
 * Crear = enviar o programar en el mismo acto (R37). `consent` se valida en el servicio para responder con un código
 * claro si falta (R7); `requestKey` la manda la pantalla y es única por cuenta (R40); `at` (con zona y en el futuro)
 * programa, sin `at` se envía ahora.
 */
export const createSchema = definitionSchema.extend({
  consent: z.boolean().optional(),
  requestKey: z.string().trim().min(1).max(128),
  at: z.iso.datetime({ offset: true }).optional(),
});
export type CreateInput = z.infer<typeof createSchema>;
