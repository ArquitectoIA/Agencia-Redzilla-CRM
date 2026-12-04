import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsController } from './broadcasts.controller.js';
import { BroadcastsService } from './broadcasts.service.js';
import { BroadcastSettingsService } from './broadcast-settings.service.js';

/** Difusiones: va al final de la cadena de módulos; ninguno depende de él. */
@Module({
  imports: [UsersModule],
  controllers: [BroadcastsController],
  providers: [BroadcastsService, BroadcastsAccessService, BroadcastSettingsService],
})
export class BroadcastsModule {}
