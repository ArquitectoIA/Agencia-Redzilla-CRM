import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { RemindersService } from './reminders.service.js';

const runAt = z
  .string()
  .datetime({ offset: true })
  .transform((v) => new Date(v));

export const createSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('FLOW'), runAt, automationId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal('TEMPLATE'), runAt, templateId: z.string().min(1).max(64) }),
]);

/** El «siguiente mensaje»: un texto libre que sale solo a la hora elegida. */
export const nextMessageSchema = z.object({ body: z.string().trim().min(1).max(4096), runAt });

@Controller()
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  /** Flujos activos para elegir. Lo pueden ver también los asesores (la lista de Automatizaciones es solo de gerencia). */
  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Get('reminders/flows')
  flows() {
    return this.reminders.activeFlows();
  }

  @AccountScoped()
  @Get('conversations/:id/reminders')
  list(@Param('id') id: string) {
    return this.reminders.list(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Post('conversations/:id/reminders')
  create(@Param('id') id: string, @Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.reminders.create(id, body);
  }

  @AccountScoped()
  @Get('conversations/:id/next-message')
  async nextMessage(@Param('id') id: string) {
    return (await this.reminders.activeText(id)) ?? null;
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Put('conversations/:id/next-message')
  scheduleNextMessage(@Param('id') id: string, @Body({ schema: nextMessageSchema }) body: z.infer<typeof nextMessageSchema>) {
    return this.reminders.scheduleText(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Delete('conversations/:id/next-message')
  @HttpCode(204)
  cancelNextMessage(@Param('id') id: string) {
    return this.reminders.cancelText(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER', 'ADVISOR')
  @Delete('conversations/:id/reminders/:reminderId')
  @HttpCode(204)
  cancel(@Param('id') id: string, @Param('reminderId') reminderId: string) {
    return this.reminders.cancel(id, reminderId);
  }
}
