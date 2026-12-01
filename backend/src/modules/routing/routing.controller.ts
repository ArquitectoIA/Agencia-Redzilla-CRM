import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { RoutingService } from './routing.service.js';

@Controller()
export class RoutingController {
  constructor(private readonly routing: RoutingService) {}

  /** Asignar a un asesor (gerente) o tomarla uno mismo (asesor). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch('conversations/:id/assignee')
  assign(@Param('id') id: string, @Body({ schema: z.object({ userId: z.string().nullable() }) }) body: { userId: string | null }) {
    const scope = TenantContext.current();
    const target = scope.role === 'ADVISOR' ? scope.userId : body.userId;
    return this.routing.assignManual(id, target);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('routing/log')
  log(@Query('conversationId') conversationId?: string) {
    return this.routing.assignmentLog(conversationId);
  }
}
