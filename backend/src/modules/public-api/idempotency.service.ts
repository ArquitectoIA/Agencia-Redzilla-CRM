import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { IDEMPOTENCY_TTL_MS, STALE_IN_PROGRESS_MS } from './idempotency.js';

/** Qué debe hacer quien recibe una petición con llave de idempotencia. */
export type BeginResult =
  | { kind: 'proceed'; id: string }
  | { kind: 'replay'; status: number; body: unknown }
  | { kind: 'mismatch' }
  | { kind: 'in-progress' };

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
}

@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Reclama la llave para esta petición. El alta es atómica (única por llave de API y llave de idempotencia),
   * así que de varias peticiones simultáneas solo una recibe `proceed`.
   */
  async begin(accountId: string, apiKeyId: string, key: string, requestHash: string): Promise<BeginResult> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const row = await this.prisma.apiIdempotencyKey.create({
          data: { accountId, apiKeyId, key, requestHash, state: 'IN_PROGRESS', expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS) },
        });
        return { kind: 'proceed', id: row.id };
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }

      const existing = await this.prisma.apiIdempotencyKey.findUnique({ where: { apiKeyId_key: { apiKeyId, key } } });
      if (!existing) continue; // se liberó entre medias: reintenta el alta
      const now = Date.now();

      // Vencida: se descarta y se reintenta, aunque la huella sea distinta.
      if (existing.expiresAt.getTime() <= now) {
        await this.prisma.apiIdempotencyKey.deleteMany({ where: { id: existing.id, expiresAt: { lte: new Date(now) } } });
        continue;
      }
      if (existing.requestHash !== requestHash) return { kind: 'mismatch' };
      if (existing.state === 'COMPLETED') return { kind: 'replay', status: existing.responseStatus ?? 200, body: existing.responseBody };

      // En curso. Si lleva demasiado se considera abandonada y la retoma quien logre borrarla.
      if (now - existing.createdAt.getTime() > STALE_IN_PROGRESS_MS) {
        const taken = await this.prisma.apiIdempotencyKey.deleteMany({
          where: { id: existing.id, state: 'IN_PROGRESS', createdAt: { lt: new Date(now - STALE_IN_PROGRESS_MS) } },
        });
        if (taken.count) continue;
      }
      return { kind: 'in-progress' };
    }
    return { kind: 'in-progress' };
  }

  /** Guarda la respuesta para poder repetirla. */
  async complete(id: string, status: number, body: unknown) {
    await this.prisma.apiIdempotencyKey.update({
      where: { id },
      data: { state: 'COMPLETED', responseStatus: status, responseBody: JSON.parse(JSON.stringify(body ?? null)) as Prisma.InputJsonValue },
    });
  }

  /** Libera la llave tras un fallo, para que el integrador pueda reintentar. No toca las ya completadas. */
  async abort(id: string) {
    await this.prisma.apiIdempotencyKey.deleteMany({ where: { id, state: 'IN_PROGRESS' } });
  }

  @Cron('30 3 * * *')
  async prune() {
    const { count } = await this.prisma.apiIdempotencyKey.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    if (count) this.logger.log(`Idempotencia: ${count} llaves vencidas borradas`);
  }
}
