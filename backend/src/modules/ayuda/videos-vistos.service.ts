import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

/** Qué videos de «Aprende» ya vio cada persona. Siempre de la persona y la cuenta activas (regla 7). */
@Injectable()
export class VideosVistosService {
  constructor(private readonly prisma: PrismaService) {}

  async ids() {
    const { accountId, userId } = TenantContext.current();
    const filas = await this.prisma.videoVisto.findMany({ where: { accountId, userId }, select: { videoId: true } });
    return { ids: filas.map((f) => f.videoId) };
  }

  async marcar(videoId: string) {
    const { accountId, userId } = TenantContext.current();
    await this.prisma.videoVisto.upsert({
      where: { accountId_userId_videoId: { accountId, userId, videoId } },
      create: { accountId, userId, videoId },
      update: {},
    });
    return { videoId, visto: true };
  }

  async desmarcar(videoId: string) {
    const { accountId, userId } = TenantContext.current();
    await this.prisma.videoVisto.deleteMany({ where: { accountId, userId, videoId } });
    return { videoId, visto: false };
  }
}
