import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service.js';
import { CryptoService } from './crypto/crypto.service.js';
import { RealtimeGateway } from './realtime/realtime.gateway.js';
import { RealtimeService } from './realtime/realtime.service.js';

/** Infraestructura compartida (sin reglas de negocio), disponible en todos los módulos. */
@Global()
@Module({
  providers: [PrismaService, CryptoService, RealtimeGateway, RealtimeService],
  exports: [PrismaService, CryptoService, RealtimeService],
})
export class InfrastructureModule {}
