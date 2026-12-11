import { z } from 'zod';
import type { PersonFilter } from '../identity/person-filter.js';

export const STATUSES = ['NEW', 'INTERESTED', 'CUSTOMER', 'LOST'] as const;
export const SOURCES = ['WHATSAPP', 'WEBCHAT', 'INSTAGRAM', 'MESSENGER', 'TELEGRAM', 'TIKTOK', 'META_AD', 'IMPORT', 'MANUAL', 'API'] as const;

const statusSchema = z.enum(STATUSES);
const sourceSchema = z.union([z.enum(SOURCES), z.literal('NONE')]);

/** Lista separada por comas en la URL («a,b,c») → arreglo. */
const csv = <T extends z.ZodType<string, string>>(item: T) =>
  z
    .string()
    .max(600)
    .transform((value) => value.split(',').map((v) => v.trim()).filter(Boolean))
    .pipe(z.array(item).max(30));

/** Filtros de la lista tal como llegan en la URL. `tagId` (una sola) se conserva por compatibilidad. */
const dateField = z.enum(['created', 'lastMessage']);
const isoDate = z.iso.datetime({ offset: true });

export const filterQuery = z.object({
  channelId: z.string().min(1).max(40).optional(),
  dateField: dateField.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  search: z.string().max(80).optional(),
  tagId: z.string().optional(),
  tagIds: csv(z.string().min(1).max(40)).optional(),
  tagMode: z.enum(['any', 'all']).optional(),
  statuses: csv(statusSchema).optional(),
  sources: csv(sourceSchema).optional(),
  ownerId: z.string().optional(),
  ownerIds: csv(z.string().min(1).max(40)).optional(),
  followUp: z.enum(['true']).transform(() => true as const).optional(),
});

/** Los mismos filtros dentro de un cuerpo JSON (exportar, acciones masivas). */
export const filterBody = z.object({
  channelId: z.string().min(1).max(40).optional(),
  dateField: dateField.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  search: z.string().max(80).optional(),
  tagId: z.string().optional(),
  tagIds: z.array(z.string().min(1).max(40)).max(30).optional(),
  tagMode: z.enum(['any', 'all']).optional(),
  statuses: z.array(statusSchema).max(4).optional(),
  followUp: z.boolean().optional(),
  sources: z.array(sourceSchema).max(11).optional(),
  ownerId: z.string().optional(),
  ownerIds: z.array(z.string().min(1).max(40)).max(30).optional(),
});

type FilterInput = { channelId?: string; dateField?: 'created' | 'lastMessage'; from?: string; to?: string; search?: string; tagId?: string; tagIds?: string[]; tagMode?: 'any' | 'all'; statuses?: PersonFilter['statuses']; sources?: PersonFilter['sources']; ownerId?: string; ownerIds?: string[]; followUp?: boolean };

/** De lo que llega al filtro que entiende la base de datos (une `tagId` con `tagIds`). */
export function toPersonFilter(input: FilterInput): PersonFilter {
  const tagIds = [...new Set([...(input.tagIds ?? []), ...(input.tagId ? [input.tagId] : [])])];
  return { search: input.search, tagIds: tagIds.length ? tagIds : undefined, tagMode: input.tagMode, statuses: input.statuses, sources: input.sources, ownerId: input.ownerId, ownerIds: input.ownerIds?.length ? input.ownerIds : undefined, followUp: input.followUp || undefined, channelId: input.channelId, dateField: input.dateField, from: input.from ? new Date(input.from) : undefined, to: input.to ? new Date(input.to) : undefined };
}
