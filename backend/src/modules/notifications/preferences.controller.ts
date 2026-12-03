import { Body, Controller, Get, Put } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { PreferencesService } from './preferences.service.js';

const setSchema = z.object({ key: z.string().min(1).max(40), value: z.string().min(1).max(10) });

/** Preferencias de avisos de la persona en la cuenta activa. Cualquier miembro las ve y cambia las suyas. */
@Controller('push/preferences')
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @AccountScoped()
  @Get()
  list() {
    return this.preferences.list();
  }

  @AccountScoped()
  @Put()
  set(@Body({ schema: setSchema }) body: z.infer<typeof setSchema>) {
    return this.preferences.set(body.key, body.value);
  }
}
