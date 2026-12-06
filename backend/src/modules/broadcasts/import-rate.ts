import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import type { WindowStore } from '../public-api/rate-limiter.js';

/** Almacén de la ventana de los límites de la carga de archivos (en producción, Redis; compartido entre procesos). */
export const IMPORT_RATE_STORE = Symbol('IMPORT_RATE_STORE');
/** Cuántas veces por minuto puede cada persona leer un archivo y, aparte, confirmar una carga (R25). */
export const IMPORT_RATE_PER_MINUTE = 10;
const WINDOW_MS = 60_000;

export type ImportAction = 'read' | 'confirm';

/**
 * Límite de ritmo por persona de la carga de archivos (R25): leer y confirmar cuentan por separado. La petición número
 * N+1 dentro de un minuto se rechaza con 429. Si el contador no responde se deja pasar (igual que el de la API pública):
 * un fallo de Redis no tumba la pantalla.
 */
@Injectable()
export class ImportRateLimiter {
  private readonly logger = new Logger(ImportRateLimiter.name);

  constructor(@Inject(IMPORT_RATE_STORE) private readonly store: WindowStore) {}

  /** Cuenta una petición de la persona que actúa (la del contexto). Lanza 429 si ya gastó su cupo. */
  async hit(action: ImportAction): Promise<void> {
    const { accountId, userId } = TenantContext.current();
    try {
      const taken = await this.store.take(`redzy:ratelimit:import:${action}:${accountId}:${userId}`, IMPORT_RATE_PER_MINUTE, WINDOW_MS);
      if (taken.allowed) return;
      const retryAfterSeconds = Math.max(1, Math.ceil(taken.resetMs / 1000));
      throw new HttpException({ message: `Hiciste muchas cargas seguidas. Espera ${retryAfterSeconds} segundos e inténtalo de nuevo.`, code: 'IMPORT_RATE_LIMITED', retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(`Contador de límites de la carga no disponible (${error instanceof Error ? error.name : 'error'}); se deja pasar`);
    }
  }
}
