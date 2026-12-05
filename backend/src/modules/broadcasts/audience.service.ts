import { Injectable, NotFoundException } from '@nestjs/common';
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

/** Al menos uno de los dos. Si van los dos, se suman. */
export interface AudienceSpec {
  filters?: AudienceFilters;
  importId?: string;
}

export type ExclusionReason = 'NO_IDENTIFIER' | 'OPTED_OUT' | 'BLOCKED';

export interface AudiencePreview {
  recipients: number;
  excluded: Record<ExclusionReason, number>;
}

const has = <T>(list: T[] | undefined): list is T[] => !!list?.length;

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

  /** Personas de la audiencia, sin repetidos y antes de quitar a quien queda fuera. */
  async resolve(spec: AudienceSpec, viewer: TenantScope): Promise<string[]> {
    const { accountId } = viewer;
    const restrictOwnerId = isAdvisorScoped(viewer) ? viewer.userId : undefined;
    // R1 y R3: la carga se busca con la cuenta de quien pregunta y, si es asesor, solo entre las que subió él.
    if (spec.importId) await this.requireImport(spec.importId, viewer);

    const audience = new Set<string>();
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

  /** Cuántos reciben y cuántos quedan fuera por cada motivo. Cada persona cuenta en un solo motivo. */
  async preview(spec: AudienceSpec, viewer: TenantScope): Promise<AudiencePreview> {
    const ids = await this.resolve(spec, viewer);
    const result: AudiencePreview = { recipients: 0, excluded: { NO_IDENTIFIER: 0, OPTED_OUT: 0, BLOCKED: 0 } };
    // Quien ya no existe en la cuenta (fusionado, borrado) no vuelve en `sendability` y no cuenta.
    for (const p of await this.identity.sendability(viewer.accountId, ids)) {
      if (!p.hasIdentifier) result.excluded.NO_IDENTIFIER++;
      else if (p.optedOut) result.excluded.OPTED_OUT++;
      else if (p.blocked) result.excluded.BLOCKED++;
      else result.recipients++;
    }
    return result;
  }

  private async requireImport(importId: string, viewer: TenantScope) {
    const found = await this.prisma.contactImport.findFirst({
      where: { id: importId, accountId: viewer.accountId, ...(isAdvisorScoped(viewer) ? { uploadedById: viewer.userId } : {}) },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Carga no encontrada');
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
    // Para un asesor esta consulta siempre va: es la que lo limita a sus contactos.
    if (has(f.tagIds) || has(f.ownerIds) || restrictOwnerId) {
      sets.push(await this.identity.findPersonIds(accountId, { tagIds: f.tagIds, ownerIds: f.ownerIds, restrictOwnerId }));
    }
    if (has(f.stageIds)) sets.push(await this.pipeline.personIdsInStages(accountId, f.stageIds));
    if (has(f.channelIds) || f.lastMessage?.before || f.lastMessage?.after) {
      sets.push(await this.inbox.personIdsByConversation(accountId, { channelIds: f.channelIds, lastMessage: f.lastMessage }));
    }
    // Sin ningún criterio, la audiencia son todos los contactos que quien pregunta puede ver.
    if (!sets.length) return this.identity.findPersonIds(accountId, {});
    return sets.length === 1 ? sets[0] : intersect(sets);
  }
}
