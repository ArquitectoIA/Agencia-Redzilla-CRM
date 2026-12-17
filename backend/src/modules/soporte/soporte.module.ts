import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { SoporteAdminController, SoportePublicoController, VideosCapacitacionController } from './soporte.controller.js';
import { SoporteService } from './soporte.service.js';

/** Soporte dedicado (A7, M15): grupo de WhatsApp por cuenta, número de asistencia y videos de capacitación. Hoja: solo depende de Cuentas. */
@Module({
  imports: [TenancyModule],
  controllers: [SoporteAdminController, SoportePublicoController, VideosCapacitacionController],
  providers: [SoporteService],
  exports: [SoporteService],
})
export class SoporteModule {}
