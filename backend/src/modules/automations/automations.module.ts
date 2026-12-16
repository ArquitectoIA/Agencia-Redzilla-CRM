import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IdentityModule } from '../identity/identity.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { SequencesModule } from '../sequences/sequences.module.js';
import { AutomationsController } from './automations.controller.js';
import { AutomationsProcessor, AutomationsService } from './automations.service.js';
import { AutomationsEngine } from './automations.engine.js';
import { AUTOMATIONS_QUEUE } from './automation.types.js';
import { PrimerContactoController } from './primer-contacto.controller.js';
import { PrimerContactoService } from './primer-contacto.service.js';

@Module({
  imports: [InboxModule, IdentityModule, TagsModule, PipelineModule, RoutingModule, SequencesModule, BullModule.registerQueue({ name: AUTOMATIONS_QUEUE })],
  controllers: [AutomationsController, PrimerContactoController],
  providers: [AutomationsService, AutomationsEngine, AutomationsProcessor, PrimerContactoService],
  exports: [AutomationsEngine],
})
export class AutomationsModule {}
