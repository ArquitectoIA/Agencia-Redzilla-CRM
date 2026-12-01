import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from './common/decorators/auth.decorators.js';
import { PrismaService } from './infrastructure/prisma/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 200 solo si la base responde y está migrada. Tras un `docker compose down -v`
   * la base queda vacía: se responde 503 con la instrucción para recuperarla.
   */
  @Public()
  @Get()
  async check() {
    const [row] = await this.prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public."User"') IS NOT NULL AS ok`;
    if (!row?.ok) {
      throw new ServiceUnavailableException('Base de datos sin migrar: ejecuta «pnpm db:setup» en backend/');
    }
    return { status: 'ok', service: 'redzy-api', time: new Date().toISOString() };
  }
}
