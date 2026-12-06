import { CanActivate, ExecutionContext, HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { WindowStore } from '../public-api/rate-limiter.js';
import { ImportsService } from './imports.service.js';

/** Almacén de la ventana de los límites de la carga de archivos (en producción, Redis; compartido entre procesos). */
export const IMPORT_RATE_STORE = Symbol('IMPORT_RATE_STORE');
/** Cuántas veces por minuto puede cada persona leer un archivo y, aparte, confirmar una carga (R25). */
export const IMPORT_RATE_PER_MINUTE = 10;
/** Cuántas cargas sin confirmar puede tener viva cada persona a la vez (las abandonadas se borran a las 24 horas). */
export const MAX_PENDING_IMPORTS = 20;
const WINDOW_MS = 60_000;

export type ImportAction = 'read' | 'confirm';

/**
 * Límite de ritmo por persona de la carga de archivos (R25): leer y confirmar cuentan por separado. La petición número
 * N+1 dentro de un minuto se rechaza con 429. Falla CERRADO: si el contador no responde, la carga se rechaza con 503 (es una
 * operación pesada y rara: es mejor negarla un momento que quedarse sin límite).
 */
@Injectable()
export class ImportRateLimiter {
  private readonly logger = new Logger(ImportRateLimiter.name);

  constructor(@Inject(IMPORT_RATE_STORE) private readonly store: WindowStore) {}

  /** Cuenta una petición de la persona que actúa (la del contexto). Lanza 429 si ya gastó su cupo y 503 si no se puede contar. */
  async hit(action: ImportAction): Promise<void> {
    const { accountId, userId } = TenantContext.current();
    let taken;
    try {
      taken = await this.store.take(`redzy:ratelimit:import:${action}:${accountId}:${userId}`, IMPORT_RATE_PER_MINUTE, WINDOW_MS);
    } catch (error) {
      this.logger.warn(`Contador de límites de la carga no disponible (${error instanceof Error ? error.name : 'error'}); se rechaza la petición`);
      throw new HttpException({ message: 'No se pueden cargar archivos en este momento. Inténtalo de nuevo en un minuto.', code: 'IMPORT_RATE_UNAVAILABLE' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    if (taken.allowed) return;
    const retryAfterSeconds = Math.max(1, Math.ceil(taken.resetMs / 1000));
    throw new HttpException({ message: `Hiciste muchas cargas seguidas. Espera ${retryAfterSeconds} segundos e inténtalo de nuevo.`, code: 'IMPORT_RATE_LIMITED', retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/** Antes de recibir el archivo: el ritmo y el tope de cargas sin terminar. Así un 429 no obliga al servidor a leer el cuerpo. */
@Injectable()
export class ImportReadGuard implements CanActivate {
  constructor(
    private readonly rate: ImportRateLimiter,
    private readonly imports: ImportsService,
  ) {}
  async canActivate(_context: ExecutionContext) {
    await this.rate.hit('read');
    await this.imports.assertRoomForNew();
    return true;
  }
}

/** Antes de leer el cuerpo de la confirmación: el ritmo. */
@Injectable()
export class ImportConfirmGuard implements CanActivate {
  constructor(private readonly rate: ImportRateLimiter) {}
  async canActivate(_context: ExecutionContext) {
    await this.rate.hit('confirm');
    return true;
  }
}
