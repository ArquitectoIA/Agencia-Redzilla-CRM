import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext, isAdvisorScoped, type TenantScope } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Broadcast } from '../../generated/prisma/client.js';
import { counterSelect, countersOf, percentagesOf } from './counters.view.js';
import type { Definition } from './definition.schema.js';

/** Dueño de las difusiones de una cuenta y de sus estados. */
@Injectable()
export class BroadcastsService {
  constructor(private readonly prisma: PrismaService) {}

  /** R1: un asesor solo alcanza las difusiones que creó él; el resto de roles con permiso, todas las de la cuenta. */
  visibleWhere(scope: TenantScope) {
    return { accountId: scope.accountId, ...(isAdvisorScoped(scope) ? { createdById: scope.userId } : {}) };
  }

  /** La difusión si quien pregunta puede verla; si es de otro asesor o de otra cuenta, responde como si no existiera. */
  async findVisible(id: string, scope: TenantScope): Promise<Broadcast> {
    const row = await this.prisma.broadcast.findFirst({ where: { id, ...this.visibleWhere(scope) } });
    if (!row) throw new NotFoundException('Difusión no encontrada');
    return row;
  }

  async list() {
    const scope = TenantContext.current();
    const broadcasts = await this.prisma.broadcast.findMany({
      where: this.visibleWhere(scope),
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, status: true, cancelReason: true, scheduledAt: true, startedAt: true, finishedAt: true, createdAt: true, excluded: true, ...counterSelect },
    });
    // Los números ya vienen sumados en la difusión: la lista nunca consulta filas de destinatarios (M37).
    return { broadcasts: broadcasts.map((b) => ({ ...this.summary(b) })) };
  }

  async get(id: string) {
    return this.view(await this.findVisible(id, TenantContext.current()));
  }

  /** Los seis números, los pendientes y sus porcentajes. De los fallidos, solo cantidad y porcentaje (M35). */
  private counters(row: Parameters<typeof countersOf>[0]) {
    const counters = countersOf(row);
    return { counters, percentages: percentagesOf(counters) };
  }

  /** Una fila de la lista: estado, fechas y contadores. Sin definición ni destinatarios. */
  private summary(row: { id: string; name: string; status: string; cancelReason: unknown; scheduledAt: Date | null; startedAt: Date | null; finishedAt: Date | null; createdAt: Date; excluded: unknown } & Parameters<typeof countersOf>[0]) {
    return { id: row.id, name: row.name, status: row.status, cancelReason: row.cancelReason, scheduledAt: row.scheduledAt, startedAt: row.startedAt, finishedAt: row.finishedAt, createdAt: row.createdAt, excluded: row.excluded, ...this.counters(row) };
  }

  /** La difusión con sus contadores, los excluidos por motivo y su definición completa. */
  view(row: Broadcast) {
    const definition = {
      name: row.name,
      channelId: row.channelId,
      template: { name: row.templateName, language: row.templateLanguage },
      variables: row.variables as Definition['variables'],
      mediaFileId: (row.media as { fileId?: string } | null)?.fileId ?? null,
      audience: row.audience as Definition['audience'],
    };
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      cancelReason: row.cancelReason,
      scheduledAt: row.scheduledAt,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      ...this.counters(row),
      excluded: row.excluded,
      definition,
    };
  }
}
