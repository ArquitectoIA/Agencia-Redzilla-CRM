import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

/** Contador con vencimiento: la ventana nace en el primer golpe y se borra sola. */
export interface CounterStore {
  hit(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }>;
}

export const COUNTER_STORE = Symbol('COUNTER_STORE');
export const RATE_LIMIT_PER_MINUTE = Symbol('RATE_LIMIT_PER_MINUTE');

const WINDOW_SECONDS = 60;

export interface RateStatus {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

/**
 * Límite de peticiones por llave, en ventana fija de 60 s. Permite una ráfaga de hasta el doble
 * en el cambio de ventana: se acepta en este corte (spec api-publica-limites, Q3).
 */
@Injectable()
export class RateLimiter {
  private readonly logger = new Logger(RateLimiter.name);

  constructor(
    @Inject(COUNTER_STORE) private readonly store: CounterStore,
    @Inject(RATE_LIMIT_PER_MINUTE) private readonly limit: number,
  ) {}

  /**
   * Cuenta una petición de la llave. Devuelve `null` si el contador no está disponible: falla abierta,
   * para que un problema de Redis no tumbe la API de los clientes.
   */
  async check(apiKeyId: string): Promise<RateStatus | null> {
    try {
      const { count, ttlSeconds } = await this.store.hit(`redzy:ratelimit:apikey:${apiKeyId}`, WINDOW_SECONDS);
      return {
        allowed: count <= this.limit,
        limit: this.limit,
        remaining: Math.max(0, this.limit - count),
        resetSeconds: ttlSeconds,
      };
    } catch (error) {
      // Solo el tipo de error: el mensaje de una conexión puede traer usuario y clave.
      this.logger.warn(`Contador de límites no disponible (${error instanceof Error ? error.name : 'error'}); se deja pasar la petición`);
      return null;
    }
  }
}

/** Contador en Redis: INCR y TTL en una sola ida y vuelta; el vencimiento se fija si la llave no lo tiene. */
export class RedisCounterStore implements CounterStore, OnModuleDestroy {
  private readonly redis: Redis;

  constructor(url: string) {
    // Sin cola sin conexión y con un solo reintento: si Redis cae, se falla rápido y se deja pasar.
    this.redis = new Redis(url, { lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 1 });
    this.redis.on('error', () => undefined); // los errores llegan por cada comando; evita ruido en el proceso
  }

  /** Conecta una sola vez aunque lleguen varias peticiones a la vez; si falla, la próxima lo reintenta. */
  private ready?: Promise<unknown>;
  private connect() {
    this.ready ??= this.redis.connect().catch((error: unknown) => {
      this.ready = undefined;
      throw error;
    });
    return this.ready;
  }

  async hit(key: string, windowSeconds: number) {
    // Tras la primera conexión, si Redis se cae ioredis reconecta solo y los comandos fallan rápido (falla abierta).
    if (this.redis.status === 'wait' || this.redis.status === 'connecting') await this.connect();
    const results = await this.redis.multi().incr(key).ttl(key).exec();
    const count = Number(results?.[0]?.[1]);
    let ttlSeconds = Number(results?.[1]?.[1]);
    if (!Number.isFinite(count) || !Number.isFinite(ttlSeconds)) throw new Error('Respuesta inesperada de Redis');
    // -1: la llave existe sin vencimiento (p. ej. se cayó entre INCR y EXPIRE); se repone para no bloquear para siempre.
    if (ttlSeconds < 0) {
      await this.redis.expire(key, windowSeconds);
      ttlSeconds = windowSeconds;
    }
    return { count, ttlSeconds };
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }
}
