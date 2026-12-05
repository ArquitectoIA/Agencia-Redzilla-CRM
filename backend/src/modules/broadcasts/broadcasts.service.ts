import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

/** Dueño de las difusiones de una cuenta y de sus estados. */
@Injectable()
export class BroadcastsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const { accountId } = TenantContext.current();
    const broadcasts = await this.prisma.broadcast.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, status: true, cancelReason: true, scheduledAt: true, startedAt: true, finishedAt: true, createdAt: true },
    });
    return { broadcasts };
  }
}
