import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Request, Response } from 'express';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

/** Los registros se conservan este tiempo; un trabajo diario borra lo anterior. */
export const CALL_LOG_RETENTION_DAYS = 30;

export interface CallLogIds {
  accountId: string;
  apiKeyId: string;
}

/** Patrón de la ruta atendida (`/v1/people/:id`), sin el prefijo global `/api` ni el identificador real. */
export function routePattern(req: Pick<Request, 'route'>): string {
  return typeof req.route?.path === 'string' ? req.route.path.replace(/^\/api(?=\/)/, '') : '(sin ruta)';
}

/**
 * Arma el registro de una llamada. Se escoge campo por campo a propósito: ni la llave, ni las cabeceras,
 * ni el cuerpo, ni la cadena de consulta, ni la IP llegan a la base. La ruta es el patrón
 * (`/v1/people/:id`), no la dirección con el identificador real.
 */
export function buildCallEntry(req: Pick<Request, 'method' | 'route'>, status: number, durationMs: number, ids: CallLogIds) {
  return {
    accountId: ids.accountId,
    apiKeyId: ids.apiKeyId,
    method: req.method,
    route: routePattern(req),
    status,
    durationMs: Math.max(0, Math.round(durationMs)),
  };
}

@Injectable()
export class ApiCallLogService {
  private readonly logger = new Logger(ApiCallLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Registra la llamada cuando la respuesta termina, sin esperar a la base ni tumbar nada si falla. */
  track(req: Request, res: Response, ids: CallLogIds) {
    const started = performance.now();
    res.once('finish', () => {
      const entry = buildCallEntry(req, res.statusCode, performance.now() - started, ids);
      void this.prisma.apiCallLog.create({ data: entry }).catch((error: unknown) => {
        this.logger.warn(`No se pudo registrar una llamada de la API (${error instanceof Error ? error.name : 'error'})`);
      });
    });
  }

  /** Llamadas de una llave de la cuenta, de la más reciente a la más antigua. Devuelve null si la llave no es de la cuenta. */
  async list(accountId: string, apiKeyId: string, params: { cursor?: string; take?: number }) {
    const key = await this.prisma.apiKey.findFirst({ where: { id: apiKeyId, accountId }, select: { id: true } });
    if (!key) return null;
    const take = Math.min(params.take ?? 50, 100);
    const rows = await this.prisma.apiCallLog.findMany({
      where: { accountId, apiKeyId },
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, method: true, route: true, status: true, durationMs: true, createdAt: true },
    });
    const hasMore = rows.length > take;
    return { data: rows.slice(0, take), nextCursor: hasMore ? rows[take - 1].id : null };
  }

  @Cron('0 3 * * *')
  async prune() {
    const cutoff = new Date(Date.now() - CALL_LOG_RETENTION_DAYS * 86_400_000);
    const { count } = await this.prisma.apiCallLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
    if (count) this.logger.log(`Registro de la API: ${count} llamadas anteriores a ${CALL_LOG_RETENTION_DAYS} días borradas`);
  }
}
