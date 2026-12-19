import { Controller, Get, Query } from '@nestjs/common';
import { PlatformAdmin } from '../../common/decorators/auth.decorators.js';
import { AdminAuditService } from './admin-audit.service.js';
import { consultaDeAuditoriaSchema, type ConsultaDeAuditoria } from './admin-audit.schemas.js';
import { TIPOS_DE_ACCION } from '../audit/acciones-del-equipo.js';

/** G3 · Auditoría del administrador: solo el equipo de la plataforma. No abre contexto de cuenta. */
@PlatformAdmin()
@Controller('admin/auditoria')
export class AdminAuditController {
  constructor(private readonly service: AdminAuditService) {}

  @Get()
  consultar(@Query({ schema: consultaDeAuditoriaSchema }) q: ConsultaDeAuditoria) {
    return this.service.consultar(q);
  }

  /** Las personas del equipo y los tipos de acción, para los filtros. */
  @Get('filtros')
  async filtros() {
    return { equipo: await this.service.equipo(), acciones: Object.entries(TIPOS_DE_ACCION).map(([codigo, etiqueta]) => ({ codigo, etiqueta })) };
  }
}
