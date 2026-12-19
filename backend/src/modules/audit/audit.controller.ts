import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { CATEGORIAS } from './audit-describe.js';
import { AuditService } from './audit.service.js';

/** Fecha y hora con zona (ISO 8601): el navegador manda el inicio y el fin del día de quien mira. */
const fecha = z.iso.datetime({ offset: true });
export const auditQuery = z.object({
  /** Persona del equipo que actuó (o que aprobó, si lo hizo Redzy). */
  actorId: z.string().trim().min(1).max(64).optional(),
  kind: z.enum(['USER', 'AI', 'REDZY', 'AUTOMATION']).optional(),
  type: z.enum(CATEGORIAS.map((c) => c.id) as [string, ...string[]]).optional(),
  from: fecha.optional(),
  to: fecha.optional(),
  cursor: z.string().max(120).optional(),
  take: z.coerce.number().int().min(1).max(100).optional(),
});

/** G2 · Auditoría de la cuenta: quién hizo qué y cuándo. Solo propietario y administrador; no se edita ni se borra desde aquí. */
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @AccountScoped('OWNER', 'ADMIN')
  @Get()
  list(@Query({ schema: auditQuery }) query: z.infer<typeof auditQuery>) {
    const { accountId } = TenantContext.current();
    const { from, to, ...resto } = query;
    return this.audit.listForAccount(accountId, { ...resto, ...(from ? { from: new Date(from) } : {}), ...(to ? { to: new Date(to) } : {}) });
  }

  /** Los tipos de acción para el filtro. */
  @AccountScoped('OWNER', 'ADMIN')
  @Get('types')
  types() {
    return CATEGORIAS.map((c) => ({ id: c.id, label: c.etiqueta }));
  }
}
