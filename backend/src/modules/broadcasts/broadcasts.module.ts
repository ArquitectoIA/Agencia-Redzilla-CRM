import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { UsersModule } from '../users/users.module.js';
import { AudienceService } from './audience.service.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BroadcastsController } from './broadcasts.controller.js';
import { BroadcastsService } from './broadcasts.service.js';

/** Difusiones: va al final de la cadena de módulos; ninguno depende de él. */
@Module({
  imports: [UsersModule, IdentityModule, PipelineModule, InboxModule],
  controllers: [BroadcastsController],
  providers: [BroadcastsService, BroadcastsAccessService, AudienceService],
  exports: [AudienceService],
})
export class BroadcastsModule {}
