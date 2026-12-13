import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TasksService } from './tasks.service.js';

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueAt: z.string().datetime({ offset: true }),
  personId: z.string().optional(),
  conversationId: z.string().optional(),
  opportunityId: z.string().optional(),
  assigneeId: z.string().optional(),
  kind: z.enum(['CONTACTAR', 'CITA', 'SEGUIMIENTO', 'TAREA']).optional(),
  team: z.enum(['VENTAS', 'SOPORTE', 'OTROS']).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  priority: z.enum(['ALTA', 'MEDIA', 'BAJA']).nullable().optional(),
  repeat: z.enum(['SEMANAL', 'MENSUAL']).nullable().optional(),
  isNextAction: z.boolean().optional(),
  reason: z.string().max(300).optional(),
  /** Recordatorio personal: avisa a su hora. `onlyIfNoReply`: solo si el cliente no ha escrito para entonces. */
  isReminder: z.boolean().optional(),
  onlyIfNoReply: z.boolean().optional(),
});

const listQuery = z.object({
  bucket: z.enum(['overdue', 'today', 'upcoming', 'open', 'done', 'all']).optional(),
  mine: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  personId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @AccountScoped()
  @Get()
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.tasks.list(query);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get('compliance')
  compliance(@Query({ schema: z.object({ from: z.string().datetime({ offset: true }), to: z.string().datetime({ offset: true }) }) }) query: { from: string; to: string }) {
    return this.tasks.compliance(query.from, query.to);
  }

  @AccountScoped()
  @Get('counts')
  counts() {
    return this.tasks.counts();
  }

  @AccountScoped()
  @Get('next-action/:conversationId')
  nextAction(@Param('conversationId') conversationId: string) {
    return this.tasks.nextActionFor(conversationId);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post()
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.tasks.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post(':id/complete')
  complete(@Param('id') id: string, @Body({ schema: z.object({ status: z.enum(['DONE', 'DISMISSED']).default('DONE') }) }) body: { status: 'DONE' | 'DISMISSED' }) {
    return this.tasks.complete(id, body.status);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: createSchema.pick({ title: true, dueAt: true, assigneeId: true, kind: true, team: true, notes: true, priority: true, repeat: true }).partial() }) body: { title?: string; dueAt?: string; assigneeId?: string; kind?: string; team?: string | null; notes?: string | null; priority?: string | null; repeat?: string | null }) {
    return this.tasks.update(id, body);
  }
}
