import { Module } from '@nestjs/common';
import { PlanCatalogAdminController } from './plan-catalog.controller.js';
import { PlanCatalogService } from './plan-catalog.service.js';
import { PlanLimitsService } from './plan-limits.service.js';

/** A5 · Topes del plan: cuenta el uso, impide pasar el tope y avisa al 80 %. Lo usan Canales, Usuarios, Identidad y Cobro. A6 · Catálogo de planes (precio y topes) que edita el equipo. */
@Module({
  controllers: [PlanCatalogAdminController],
  providers: [PlanLimitsService, PlanCatalogService],
  exports: [PlanLimitsService, PlanCatalogService],
})
export class PlanLimitsModule {}
