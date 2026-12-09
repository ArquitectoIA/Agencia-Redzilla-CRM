import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { personWhere } from '../identity/person-filter.js';
import { STATUSES, filterBody, toPersonFilter } from './contacts-filter.js';

/** Cuántos contactos puede tocar una acción masiva. Más que eso: se afina el filtro o se hace por partes. */
export const BULK_MAX = 5000;
const CHUNK = 1000;

export const bulkSchema = z
  .object({
    /** Los contactos elegidos en la lista… */
    ids: z.array(z.string().min(1)).min(1).max(BULK_MAX).optional(),
    /** …o todos los que coinciden con los filtros (aunque no estén cargados en pantalla). */
    filter: filterBody.optional(),
    action: z.discriminatedUnion('type', [
      z.object({ type: z.literal('addTag'), tagId: z.string().min(1) }),
      z.object({ type: z.literal('removeTag'), tagId: z.string().min(1) }),
      z.object({ type: z.literal('assign'), ownerId: z.string().min(1).nullable() }),
      z.object({ type: z.literal('status'), status: z.enum(STATUSES) }),
    ]),
  })
  .refine((b) => !!b.ids !== !!b.filter, { message: 'Indica los contactos elegidos o los filtros, no ambos' });
export type BulkInput = z.infer<typeof bulkSchema>;

export interface BulkResult {
  /** A cuántos contactos alcanzó la acción. */
  matched: number;
  /** A cuántos les cambió algo de verdad (los que ya estaban así no cuentan). */
  changed: number;
}

/**
 * Acciones masivas sobre contactos: etiquetar, quitar etiqueta, asignar responsable y cambiar el estado. Una sola regla para lo
 * elegido a mano y para «todos los que coinciden con el filtro». No lanza las automatizaciones de «etiqueta puesta» una por una
 * (una acción de miles no debe disparar miles de flujos), igual que la carga de archivos.
 */
@Injectable()
export class ContactsBulkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async run(input: BulkInput): Promise<BulkResult> {
    const scope = TenantContext.current();
    const { accountId, userId } = scope;
    const ids = await this.targets(input);
    if (!ids.length) return { matched: 0, changed: 0 };
    const action = input.action;
    let changed = 0;

    if (action.type === 'addTag' || action.type === 'removeTag') {
      const tag = await this.prisma.tag.findFirst({ where: { id: action.tagId, accountId }, select: { id: true } });
      if (!tag) throw new BadRequestException('La etiqueta elegida no existe');
    }
    if (action.type === 'assign' && action.ownerId) {
      const member = await this.prisma.membership.findFirst({ where: { accountId, userId: action.ownerId, isActive: true, role: { not: 'VIEWER' } }, select: { id: true } });
      if (!member) throw new BadRequestException('Esa persona no está activa en el equipo');
    }

    for (let i = 0; i < ids.length; i += CHUNK) {
      const part = ids.slice(i, i + CHUNK);
      switch (action.type) {
        case 'addTag':
          changed += (await this.prisma.personTag.createMany({ data: part.map((personId) => ({ accountId, personId, tagId: action.tagId, source: 'MANUAL' as const, addedById: userId })), skipDuplicates: true })).count;
          break;
        case 'removeTag':
          changed += (await this.prisma.personTag.deleteMany({ where: { accountId, tagId: action.tagId, personId: { in: part } } })).count;
          break;
        case 'assign':
          // «Distinto de»: en SQL un responsable vacío (NULL) no es distinto de nada, por eso se escribe aparte.
          // «Asignar a» reemplaza a todos: también se quitan los asignados adicionales.
          await this.prisma.personAssignee.deleteMany({ where: { personId: { in: part } } });
          changed += (
            await this.prisma.person.updateMany({
              where: { accountId, id: { in: part }, ...(action.ownerId ? { OR: [{ ownerId: null }, { ownerId: { not: action.ownerId } }] } : { ownerId: { not: null } }) },
              data: { ownerId: action.ownerId },
            })
          ).count;
          break;
        case 'status':
          changed += (await this.prisma.person.updateMany({ where: { accountId, id: { in: part }, NOT: { status: action.status } }, data: { status: action.status, statusChangedAt: new Date() } })).count;
          break;
      }
    }
    await this.audit.log('contacts.bulk', 'Person', undefined, { action, matched: ids.length, changed, byFilter: !!input.filter });
    return { matched: ids.length, changed };
  }

  /** Los contactos a los que llega la acción: solo de esta cuenta y vigentes (no los ya fusionados). */
  private async targets(input: BulkInput): Promise<string[]> {
    const scope = TenantContext.current();
    const where = input.ids ? { accountId: scope.accountId, mergedIntoId: null, id: { in: input.ids } } : personWhere(scope, toPersonFilter(input.filter ?? {}));
    const found = await this.prisma.person.findMany({ where, select: { id: true }, take: BULK_MAX + 1, orderBy: { id: 'asc' } });
    if (found.length > BULK_MAX) throw new UnprocessableEntityException({ message: `Son más de ${BULK_MAX.toLocaleString('es-CO')} contactos. Afina los filtros o hazlo por partes.`, code: 'BULK_TOO_MANY' });
    return found.map((p) => p.id);
  }
}
