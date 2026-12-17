import { Module } from '@nestjs/common';
import { AyudaController } from './ayuda.controller.js';
import { BienvenidaService } from './bienvenida.service.js';
import { VideosVistosService } from './videos-vistos.service.js';

/** Ayuda y soporte (M13): qué videos de capacitación ya vio cada persona (C5) y si ya vio la bienvenida (C1). La lista de videos es de A7. */
@Module({
  controllers: [AyudaController],
  providers: [VideosVistosService, BienvenidaService],
})
export class AyudaModule {}
