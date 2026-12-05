import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext, isAdvisorScoped, type TenantScope } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Broadcast } from '../../generated/prisma/client.js';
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
      select: { id: true, name: true, status: true, cancelReason: true, scheduledAt: true, startedAt: true, finishedAt: true, createdAt: true },
    });
    return { broadcasts };
  }

  async get(id: string) {
    return this.view(await this.findVisible(id, TenantContext.current()));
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
      counters: { recipients: row.recipientsCount, sent: row.sentCount, delivered: row.deliveredCount, read: row.readCount, failed: row.failedCount, replied: row.repliedCount, pending: row.pendingCount },
      excluded: row.excluded,
      definition,
    };
  }
}
