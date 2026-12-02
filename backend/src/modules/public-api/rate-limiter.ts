import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

/** Resultado de intentar tomar un cupo de la ventana. */
export interface WindowTake {
  allowed: boolean;
  /** Peticiones dentro de la ventana, contando esta si se aceptó. Nunca pasa del tope. */
  count: number;
  /** Milisegundos hasta que sale de la ventana la petición más antigua, es decir, hasta que se libera un cupo. */
  resetMs: number;
}

/** Almacén de la ventana deslizante: decide y anota en un solo paso atómico. */
export interface WindowStore {
  take(key: string, limit: number, windowMs: number): Promise<WindowTake>;
}

export const WINDOW_STORE = Symbol('WINDOW_STORE');
export const RATE_LIMIT_PER_MINUTE = Symbol('RATE_LIMIT_PER_MINUTE');

const WINDOW_MS = 60_000;

export interface RateStatus {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Segundos hasta que se libera el cupo más antiguo (mínimo 1). Es también el `Retry-After` de un 429. */
  resetSeconds: number;
}

/**
 * Límite de peticiones por llave en ventana deslizante: una llave nunca pasa del tope en ningún intervalo
 * de 60 s, sin la ráfaga doble de las ventanas fijas. Las peticiones rechazadas no se anotan, así que
 * seguir golpeando no extiende el bloqueo y la memoria por llave queda acotada por el tope.
 */
@Injectable()
export class RateLimiter {
  private readonly logger = new Logger(RateLimiter.name);

  constructor(
    @Inject(WINDOW_STORE) private readonly store: WindowStore,
    @Inject(RATE_LIMIT_PER_MINUTE) private readonly limit: number,
  ) {}

  /**
   * Cuenta una petición de la llave. Devuelve `null` si el contador no está disponible: falla abierta,
   * para que un problema de Redis no tumbe la API de los clientes.
   */
  async check(apiKeyId: string): Promise<RateStatus | null> {
    try {
      const { allowed, count, resetMs } = await this.store.take(`redzy:ratelimit:apikey:${apiKeyId}`, this.limit, WINDOW_MS);
      return {
        allowed,
        limit: this.limit,
        remaining: Math.max(0, this.limit - count),
        resetSeconds: Math.max(1, Math.ceil(resetMs / 1000)),
      };
    } catch (error) {
      // Solo el tipo de error: el mensaje de una conexión puede traer usuario y clave.
      this.logger.warn(`Contador de límites no disponible (${error instanceof Error ? error.name : 'error'}); se deja pasar la petición`);
      return null;
    }
  }
}

/**
 * Se ejecuta entero dentro de Redis para que sea atómico entre instancias de la API y use un solo reloj
 * (el de Redis), sin depender de que los relojes de las instancias coincidan.
 * Guarda cada petición aceptada en un conjunto ordenado por hora; las rechazadas no se anotan.
 */
const SLIDING_WINDOW_LUA = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local count = redis.call('ZCARD', KEYS[1])
local allowed = 0
if count < limit then
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
  count = count + 1
  allowed = 1
end
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
local resetMs = window
if oldest[2] then resetMs = tonumber(oldest[2]) + window - now end
if resetMs < 0 then resetMs = 0 end
return { allowed, count, resetMs }
`;

type SlidingTake = (key: string, windowMs: number, limit: number, member: string) => Promise<[number, number, number]>;

/** Ventana deslizante en Redis. */
export class RedisWindowStore implements WindowStore, OnModuleDestroy {
  private readonly redis: Redis;
  private readonly slidingTake: SlidingTake;

  constructor(url: string) {
    // Sin cola sin conexión y con un solo reintento: si Redis cae, se falla rápido y se deja pasar.
    this.redis = new Redis(url, { lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 1 });
    this.redis.on('error', () => undefined); // los errores llegan por cada comando; evita ruido en el proceso
    this.redis.defineCommand('slidingTake', { numberOfKeys: 1, lua: SLIDING_WINDOW_LUA });
    this.slidingTake = (this.redis as unknown as { slidingTake: SlidingTake }).slidingTake.bind(this.redis);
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

  async take(key: string, limit: number, windowMs: number): Promise<WindowTake> {
    // Tras la primera conexión, si Redis se cae ioredis reconecta solo y los comandos fallan rápido (falla abierta).
    if (this.redis.status === 'wait' || this.redis.status === 'connecting') await this.connect();
    // Miembro único por petición (dos con la misma hora no se pisan).
    const [allowed, count, resetMs] = await this.slidingTake(key, windowMs, limit, randomBytes(8).toString('hex'));
    if (![allowed, count, resetMs].every((n) => Number.isFinite(Number(n)))) throw new Error('Respuesta inesperada de Redis');
    return { allowed: Number(allowed) === 1, count: Number(count), resetMs: Number(resetMs) };
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }
}
