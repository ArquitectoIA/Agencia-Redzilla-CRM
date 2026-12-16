import { Module } from '@nestjs/common';
import { PlanLimitsService } from './plan-limits.service.js';

/** A5 · Topes del plan: cuenta el uso, impide pasar el tope y avisa al 80 %. Lo usan Canales, Usuarios, Identidad y Cobro. */
@Module({
  providers: [PlanLimitsService],
  exports: [PlanLimitsService],
})
export class PlanLimitsModule {}
