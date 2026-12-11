import { isAdvisorScoped, type TenantScope } from '../../common/context/tenant-context.js';
import type { Prisma, PersonSource, PersonStatus } from '../../generated/prisma/client.js';
import { normalizePhone } from './phone.js';

/** Valor especial de `ownerId` para «sin responsable» y de `sources` para «sin origen conocido». */
export const NONE = 'NONE';

export interface PersonFilter {
  search?: string;
  /** Etiquetas elegidas. Con `tagMode: 'any'` basta una; con `'all'` debe tenerlas todas. */
  tagIds?: string[];
  tagMode?: 'any' | 'all';
  statuses?: PersonStatus[];
  sources?: (PersonSource | typeof NONE)[];
  /** Un responsable, o `NONE` para los que no tienen. Un asesor siempre ve solo lo suyo y esto se ignora. */
  ownerId?: string;
  /** Varios responsables a la vez (quien sea de alguno de ellos); `NONE` suma a los que no tienen. Se junta con `ownerId`. */
  ownerIds?: string[];
  /** Solo los marcados con la estrella «Seguimiento». */
  followUp?: boolean;
  /** Una línea (canal conectado): solo las personas que han tenido algún chat por ella. */
  channelId?: string;
  /** Qué fecha mira el rango: la de ingreso del contacto o la de su último mensaje. */
  dateField?: 'created' | 'lastMessage';
  /** Rango (incluye ambos extremos). Cualquiera de los dos puede faltar. */
  from?: Date;
  to?: Date;
}

/**
 * Condición de contactos de la cuenta que cumplen el filtro. Es la misma para la lista, la exportación y las acciones masivas:
 * así lo que se ve en pantalla es exactamente lo que se exporta o se cambia. Las personas fusionadas no cuentan (ya son otra).
 */
export function personWhere(scope: TenantScope, f: PersonFilter): Prisma.PersonWhereInput {
  const and: Prisma.PersonWhereInput[] = [];
  const where: Prisma.PersonWhereInput = { accountId: scope.accountId, mergedIntoId: null, AND: and };

  // «Es de» una persona si es su responsable principal o está entre los asignados adicionales.
  const isOf = (userId: string): Prisma.PersonWhereInput => ({ OR: [{ ownerId: userId }, { assignees: { some: { userId } } }] });
  if (isAdvisorScoped(scope)) and.push(isOf(scope.userId));
  else {
    const owners = [...new Set([...(f.ownerIds ?? []), ...(f.ownerId ? [f.ownerId] : [])])];
    const de = owners.map((o): Prisma.PersonWhereInput => (o === NONE ? { ownerId: null, assignees: { none: {} } } : isOf(o)));
    if (de.length === 1) and.push(de[0]);
    else if (de.length > 1) and.push({ OR: de });
  }

  if (f.from || f.to) {
    const range: Prisma.DateTimeFilter = { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) };
    // «Último mensaje»: alguno de sus chats tuvo actividad dentro del rango.
    and.push(f.dateField === 'lastMessage' ? { conversations: { some: { lastMessageAt: range } } } : { createdAt: range });
  }

  // Una línea: quienes han chateado por ella y quienes se cargaron a ella al importarlos.
  if (f.channelId) and.push({ OR: [{ conversations: { some: { channelId: f.channelId } } }, { lineId: f.channelId }] });

  const tagIds = [...new Set(f.tagIds ?? [])];
  if (tagIds.length) {
    if (f.tagMode === 'all') for (const tagId of tagIds) and.push({ tags: { some: { tagId } } });
    else and.push({ tags: { some: { tagId: { in: tagIds } } } });
  }
  if (f.followUp) and.push({ followUp: true });
  if (f.statuses?.length) and.push({ status: { in: f.statuses } });
  if (f.sources?.length) {
    const known = f.sources.filter((s): s is PersonSource => s !== NONE);
    and.push({ OR: [...(known.length ? [{ source: { in: known } }] : []), ...(f.sources.includes(NONE) ? [{ source: null }] : [])] });
  }
  const search = f.search?.trim();
  if (search) {
    if (search.startsWith('@')) {
      // «@algo»: un usuario o id (Instagram, Telegram, Messenger, TikTok, visita web…) o el id del contacto en el CRM.
      const handle = search.slice(1).trim();
      if (handle) and.push({ OR: [{ id: handle }, { name: { contains: handle, mode: 'insensitive' } }, { identifiers: { some: { value: { contains: handle, mode: 'insensitive' } } } }] });
    } else {
      const phone = normalizePhone(search);
      and.push({ OR: [{ id: search }, { name: { contains: search, mode: 'insensitive' } }, { identifiers: { some: { value: { contains: phone ?? search.toLowerCase() } } } }] });
    }
  }
  return where;
}
