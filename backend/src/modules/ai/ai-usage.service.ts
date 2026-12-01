import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { Prisma } from '../../generated/prisma/client.js';

function monthStart() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Gasto de IA por empresa, modelo, tarea y conversación. */
@Injectable()
export class AiUsageService {
  constructor(private readonly prisma: PrismaService) {}

  private async summary(where: Prisma.AiUsageWhereInput) {
    const [totals, byModel, byTask, byConversation, byAccount, daily] = await Promise.all([
      this.prisma.aiUsage.aggregate({
        where,
        _sum: { costUsd: true, inputTokens: true, outputTokens: true, cachedTokens: true },
        _count: { _all: true },
      }),
      this.prisma.aiUsage.groupBy({
        by: ['provider', 'model'],
        where,
        _sum: { costUsd: true, inputTokens: true, outputTokens: true },
        _count: { _all: true },
        orderBy: { _sum: { costUsd: 'desc' } },
      }),
      this.prisma.aiUsage.groupBy({ by: ['task'], where, _sum: { costUsd: true }, _count: { _all: true } }),
      this.prisma.aiUsage.groupBy({
        by: ['conversationId'],
        where: { ...where, conversationId: { not: null } },
        _sum: { costUsd: true, inputTokens: true, outputTokens: true },
        _count: { _all: true },
        orderBy: { _sum: { costUsd: 'desc' } },
        take: 20,
      }),
      this.prisma.aiUsage.groupBy({ by: ['accountId'], where, _sum: { costUsd: true }, _count: { _all: true }, orderBy: { _sum: { costUsd: 'desc' } } }),
      this.prisma.$queryRawUnsafe<{ day: Date; cost: number; calls: bigint }[]>(
        `SELECT date_trunc('day', "createdAt") AS day, SUM("costUsd")::float AS cost, COUNT(*) AS calls
         FROM "AiUsage" WHERE "createdAt" >= $1 ${where.accountId ? 'AND "accountId" = $2' : ''}
         GROUP BY 1 ORDER BY 1`,
        ...(where.accountId ? [(where.createdAt as { gte: Date }).gte, where.accountId] : [(where.createdAt as { gte: Date }).gte]),
      ),
    ]);
    const fallbackCalls = await this.prisma.aiUsage.count({ where: { ...where, isFallback: true, success: true } });
    const failedCalls = await this.prisma.aiUsage.count({ where: { ...where, success: false } });
    const accounts = await this.prisma.account.findMany({
      where: { id: { in: byAccount.map((a) => a.accountId) } },
      select: { id: true, name: true },
    });
    const conversationIds = byConversation.map((c) => c.conversationId as string);
    const conversations = await this.prisma.conversation.findMany({
      where: { id: { in: conversationIds } },
      select: { id: true, accountId: true, person: { select: { name: true } } },
    });
    return {
      totals: {
        costUsd: Number(totals._sum.costUsd ?? 0),
        calls: totals._count._all,
        inputTokens: totals._sum.inputTokens ?? 0,
        outputTokens: totals._sum.outputTokens ?? 0,
        cachedTokens: totals._sum.cachedTokens ?? 0,
        fallbackCalls,
        failedCalls,
      },
      byModel: byModel.map((m) => ({
        provider: m.provider,
        model: m.model,
        costUsd: Number(m._sum.costUsd ?? 0),
        calls: m._count._all,
        inputTokens: m._sum.inputTokens ?? 0,
        outputTokens: m._sum.outputTokens ?? 0,
      })),
      byTask: byTask.map((t) => ({ task: t.task, costUsd: Number(t._sum.costUsd ?? 0), calls: t._count._all })),
      byAccount: byAccount.map((a) => ({
        accountId: a.accountId,
        name: accounts.find((x) => x.id === a.accountId)?.name ?? a.accountId,
        costUsd: Number(a._sum.costUsd ?? 0),
        calls: a._count._all,
      })),
      byConversation: byConversation.map((c) => {
        const conv = conversations.find((x) => x.id === c.conversationId);
        return {
          conversationId: c.conversationId,
          accountId: conv?.accountId,
          personName: conv?.person.name ?? 'Sin nombre',
          costUsd: Number(c._sum.costUsd ?? 0),
          calls: c._count._all,
          tokens: (c._sum.inputTokens ?? 0) + (c._sum.outputTokens ?? 0),
        };
      }),
      daily: daily.map((d) => ({ day: d.day.toISOString().slice(0, 10), costUsd: Number(d.cost), calls: Number(d.calls) })),
    };
  }

  forCurrentAccount(from?: string) {
    const { accountId } = TenantContext.current();
    return this.summary({ accountId, createdAt: { gte: from ? new Date(from) : monthStart() } });
  }

  /** Panel central: gasto de todas las empresas. */
  forPlatform(params: { from?: string; accountId?: string }) {
    return this.summary({
      ...(params.accountId ? { accountId: params.accountId } : {}),
      createdAt: { gte: params.from ? new Date(params.from) : monthStart() },
    });
  }

  prices() {
    return this.prisma.aiModelPrice.findMany({ orderBy: [{ provider: 'asc' }, { model: 'asc' }, { effectiveFrom: 'desc' }] });
  }

  setPrice(input: { provider: string; model: string; inputPerMTok: number; outputPerMTok: number; cachedPerMTok?: number; effectiveFrom?: string }) {
    return this.prisma.aiModelPrice.create({
      data: { ...input, cachedPerMTok: input.cachedPerMTok ?? 0, effectiveFrom: input.effectiveFrom ? new Date(input.effectiveFrom) : new Date() },
    });
  }
}
