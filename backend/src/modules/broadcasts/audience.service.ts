import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { isAdvisorScoped, type TenantScope } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PipelineService } from '../pipeline/pipeline.service.js';

export interface AudienceFilters {
  tagIds?: string[];
  stageIds?: string[];
  ownerIds?: string[];
  channelIds?: string[];
  lastMessage?: { before?: Date; after?: Date };
}

/**
 * Al menos uno de: filtros con algún criterio, `importId` o `all: true`. Si van filtros y archivo, se suman.
 * «Todos los contactos» solo se obtiene con `all: true`, nunca por omisión: sin criterio la audiencia es vacía.
 */
export interface AudienceSpec {
  filters?: AudienceFilters;
  importId?: string;
  /** Todos los contactos que quien pregunta puede ver. Debe ir solo (la validación de entrada lo exige). */
  all?: boolean;
}

export type ExclusionReason = 'NO_IDENTIFIER' | 'OPTED_OUT' | 'BLOCKED';

export interface AudiencePreview {
  recipients: number;
  excluded: Record<ExclusionReason, number>;
}

const has = <T>(list: T[] | undefined): list is T[] => !!list?.length;

/** ¿Los filtros traen algún criterio activo? Una lista vacía o `lastMessage: {}` no cuentan. */
export const hasCriteria = (f: AudienceFilters) =>
  has(f.tagIds) || has(f.stageIds) || has(f.ownerIds) || has(f.channelIds) || !!f.lastMessage?.before || !!f.lastMessage?.after;

function intersect(sets: string[][]): string[] {
  const [first, ...rest] = sets.toSorted((a, b) => a.length - b.length);
  if (!first) return [];
  const others = rest.map((s) => new Set(s));
  return [...new Set(first)].filter((id) => others.every((s) => s.has(id)));
}

/**
 * Convierte filtros y archivo en personas. No toca las tablas de otros módulos: pide a identidad, embudo y bandeja.
 * Un asesor solo alcanza a sus propios contactos, y todo lo que cuenta (incluidos los excluidos) se calcula sobre ellos.
 */
@Injectable()
export class AudienceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly pipeline: PipelineService,
    private readonly inbox: InboxService,
  ) {}

  /**
   * Candidatos de la audiencia, sin repetidos y SIN filtrar: pueden venir fusionados, bloqueados, de baja o sin
   * identificador. Quien cree las filas de destinatarios DEBE pasar estos ids por `identity.sendability` y quedarse solo
   * con quien se puede enviar (lo exige T09); `preview` ya lo hace para contar.
   * Sin criterio activo y sin `all: true` devuelve vacío.
   */
  async resolve(spec: AudienceSpec, viewer: TenantScope): Promise<string[]> {
    const { accountId } = viewer;
    const restrictOwnerId = isAdvisorScoped(viewer) ? viewer.userId : undefined;
    // R1 y R3: la carga se busca con la cuenta de quien pregunta y, si es asesor, solo entre las que subió él.
    if (spec.importId) await this.requireImport(spec.importId, viewer);

    const audience = new Set<string>();
    if (spec.all) return this.identity.findPersonIds(accountId, { restrictOwnerId });
    if (spec.filters) for (const id of await this.byFilters(accountId, spec.filters, restrictOwnerId)) audience.add(id);
    if (spec.importId) {
      let fromFile = await this.byImport(accountId, spec.importId);
      if (restrictOwnerId) {
        const mine = new Set(await this.identity.findPersonIds(accountId, { restrictOwnerId }));
        fromFile = fromFile.filter((id) => mine.has(id));
      }
      for (const id of fromFile) audience.add(id);
    }
    return [...audience];
  }

  /**
   * Los candidatos pasados por `identity.sendability`: quien se puede enviar y cuántos quedan fuera por cada motivo.
   * Cada persona cuenta en un solo motivo. Quien ya no existe en la cuenta (fusionado, borrado) no vuelve de
   * `sendability`: ni se envía ni se cuenta.
   */
  async classify(spec: AudienceSpec, viewer: TenantScope): Promise<{ sendable: string[]; excluded: Record<ExclusionReason, number> }> {
    const ids = await this.resolve(spec, viewer);
    const sendable: string[] = [];
    const excluded: Record<ExclusionReason, number> = { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 };
    for (const p of await this.identity.sendability(viewer.accountId, ids)) {
      if (!p.hasIdentifier) excluded.NO_IDENTIFIER++;
      else if (p.optedOut) excluded.OPTED_OUT++;
      else if (p.blocked) excluded.BLOCKED++;
      else sendable.push(p.personId);
    }
    return { sendable, excluded };
  }

  /** Cuántos reciben y cuántos quedan fuera por cada motivo. */
  async preview(spec: AudienceSpec, viewer: TenantScope): Promise<AudiencePreview> {
    const { sendable, excluded } = await this.classify(spec, viewer);
    return { recipients: sendable.length, excluded };
  }

  /** La carga que quien pregunta puede usar: de su cuenta y, si es asesor, subida por él. `null`: no existe para él. */
  findImport(importId: string, viewer: TenantScope) {
    return this.prisma.contactImport.findFirst({
      where: { id: importId, accountId: viewer.accountId, ...(isAdvisorScoped(viewer) ? { uploadedById: viewer.userId } : {}) },
      select: { id: true, columns: true, confirmedAt: true },
    });
  }

  async requireImport(importId: string, viewer: TenantScope) {
    const found = await this.findImport(importId, viewer);
    if (!found) throw new NotFoundException('Carga no encontrada');
    // Una carga cuyas filas ya se borraron (R24) no sirve: no tiene a quién enviar ni valores para los huecos.
    if (!(await this.prisma.contactImportRow.count({ where: { accountId: viewer.accountId, importId } }))) {
      throw new UnprocessableEntityException({ message: 'Esta carga venció; sube el archivo otra vez.', code: 'IMPORT_EXPIRED' });
    }
    return found;
  }

  private async byImport(accountId: string, importId: string): Promise<string[]> {
    const rows = await this.prisma.contactImportRow.findMany({
      where: { accountId, importId, personId: { not: null } },
      select: { personId: true },
    });
    return rows.map((r) => r.personId!);
  }

  /** Los filtros se cruzan (Y). Varios valores del mismo filtro valen por cualquiera de ellos (O). */
  private async byFilters(accountId: string, f: AudienceFilters, restrictOwnerId?: string): Promise<string[]> {
    const sets: string[][] = [];
    // Sin ningún criterio activo no hay audiencia: «todos» solo se pide con `all: true`.
    if (!hasCriteria(f)) return [];
    // Para un asesor esta consulta siempre va: es la que lo limita a sus contactos.
    if (has(f.tagIds) || has(f.ownerIds) || restrictOwnerId) {
      sets.push(await this.identity.findPersonIds(accountId, { tagIds: f.tagIds, ownerIds: f.ownerIds, restrictOwnerId }));
    }
    if (has(f.stageIds)) sets.push(await this.pipeline.personIdsInStages(accountId, f.stageIds));
    if (has(f.channelIds) || f.lastMessage?.before || f.lastMessage?.after) {
      sets.push(await this.inbox.personIdsByConversation(accountId, { channelIds: f.channelIds, lastMessage: f.lastMessage }));
    }
    return sets.length === 1 ? sets[0] : intersect(sets);
  }
}
