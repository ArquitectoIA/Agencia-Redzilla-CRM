import { Module } from '@nestjs/common';
import { AyudaController } from './ayuda.controller.js';
import { VideosVistosService } from './videos-vistos.service.js';

/** Ayuda y soporte (M13): hoy guarda qué videos de capacitación ya vio cada persona. La lista de videos es de A7. */
@Module({
  controllers: [AyudaController],
  providers: [VideosVistosService],
})
export class AyudaModule {}
