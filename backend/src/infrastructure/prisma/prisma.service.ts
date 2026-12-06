import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { env } from '../../config/env.js';

/**
 * Cliente único de Prisma. Regla del monolito modular: cada módulo solo consulta
 * sus propias tablas; para datos de otro módulo usa el servicio que ese módulo exporta.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    // R35: tamaño del grupo de conexiones y esperas explícitos. Sin ellos, el grupo de `pg` (10 conexiones, espera sin fin)
    // deja al chat esperando detrás del motor de difusiones; con tope de espera falla rápido en vez de colgarse.
    super({ adapter: new PrismaPg({ connectionString: env().DATABASE_URL, max: env().DB_POOL_MAX, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 }) });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
