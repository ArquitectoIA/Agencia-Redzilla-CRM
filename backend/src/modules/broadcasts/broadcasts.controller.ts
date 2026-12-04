import { Body, Controller, Get, Put } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsService } from './broadcasts.service.js';
import { BroadcastSettingsService } from './broadcast-settings.service.js';

const settingsSchema = z
  .object({ restDays: z.number().int().min(0).max(90).optional(), excludeAttended: z.boolean().optional() })
  .refine((v) => v.restDays !== undefined || v.excludeAttended !== undefined, { message: 'Indica al menos un ajuste' });

@Controller('broadcasts')
export class BroadcastsController {
  constructor(
    private readonly broadcasts: BroadcastsService,
    private readonly access: BroadcastsAccessService,
    private readonly settings: BroadcastSettingsService,
  ) {}

  /** Lo que la pantalla necesita para mostrar u ocultar la sección: cualquier miembro puede preguntarlo. */
  @AccountScoped()
  @Get('access')
  getAccess() {
    return this.access.access();
  }

  @AccountScoped()
  @Get('settings')
  async getSettings() {
    await this.access.assertCanSend();
    return this.settings.get();
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Put('settings')
  setSettings(@Body({ schema: settingsSchema }) body: z.infer<typeof settingsSchema>) {
    return this.settings.set(body);
  }

  @AccountScoped()
  @Get()
  async list() {
    await this.access.assertCanSend();
    return this.broadcasts.list();
  }
}
