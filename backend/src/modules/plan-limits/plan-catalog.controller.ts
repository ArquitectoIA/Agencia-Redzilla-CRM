import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser, PlatformAdmin, type AuthUser } from '../../common/decorators/auth.decorators.js';
import { guardarPlanSchema, nombreDePlanSchema, type GuardarPlanInput } from './plan-catalog.schemas.js';
import { PlanCatalogService } from './plan-catalog.service.js';

/** A6 · Panel central: precio y topes de cada plan. Solo el equipo de la plataforma. */
@PlatformAdmin()
@Controller('admin/plans')
export class PlanCatalogAdminController {
  constructor(private readonly catalogo: PlanCatalogService) {}

  @Get()
  async planes() {
    return { items: await this.catalogo.planes() };
  }

  @Put(':plan')
  guardar(@CurrentUser() user: AuthUser, @Param('plan', { schema: nombreDePlanSchema }) plan: string, @Body({ schema: guardarPlanSchema }) body: GuardarPlanInput) {
    return this.catalogo.guardar(plan, body, user.id);
  }
}
