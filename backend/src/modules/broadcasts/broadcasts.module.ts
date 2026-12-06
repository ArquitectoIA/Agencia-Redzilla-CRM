import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ChannelsModule } from '../channels/channels.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { PipelineModule } from '../pipeline/pipeline.module.js';
import { TagsModule } from '../tags/tags.module.js';
import { UsersModule } from '../users/users.module.js';
import { AudienceService } from './audience.service.js';
import { BroadcastsAccessService } from './broadcasts-access.service.js';
import { BROADCASTS_QUEUE, BROADCAST_ENGINE_OPTIONS, DEFAULT_ENGINE_OPTIONS } from './engine.constants.js';
import { BroadcastCountersService } from './counters.service.js';
import { BroadcastClockService } from './clock.service.js';
import { BroadcastEngineProcessor } from './engine.processor.js';
import { BroadcastEngineService } from './engine.service.js';
import { BroadcastSenderService } from './sender.service.js';
import { BroadcastsMemberGuard } from './member-guard.service.js';
import { BroadcastsController } from './broadcasts.controller.js';
import { BroadcastsService } from './broadcasts.service.js';
import { BroadcastDefinitionService } from './definition.service.js';
import { BroadcastLifecycleService } from './lifecycle.service.js';
import { BROADCAST_NOTICE } from './live-notice.js';
import { VariablesService } from './variables.service.js';
import { env } from '../../config/env.js';
import { RedisWindowStore } from '../public-api/rate-limiter.js';
import { IMPORT_RATE_STORE, ImportConfirmGuard, ImportRateLimiter, ImportReadGuard } from './import-rate.js';
import { CanSendBroadcastsGuard, ImportsController } from './imports.controller.js';
import { ImportsService } from './imports.service.js';

/** Difusiones: va al final de la cadena de módulos; ninguno depende de él. */
@Module({
  imports: [UsersModule, IdentityModule, PipelineModule, InboxModule, ChannelsModule, TagsModule, BullModule.registerQueue({ name: BROADCASTS_QUEUE })],
  controllers: [BroadcastsController, ImportsController],
  providers: [BroadcastsService, BroadcastDefinitionService, BroadcastLifecycleService, BroadcastsAccessService, AudienceService, VariablesService, BroadcastEngineService, BroadcastSenderService, BroadcastEngineProcessor, BroadcastClockService, BroadcastCountersService, BroadcastsMemberGuard, ImportsService, ImportRateLimiter, ImportReadGuard, ImportConfirmGuard, CanSendBroadcastsGuard, { provide: IMPORT_RATE_STORE, useFactory: () => new RedisWindowStore(env().REDIS_URL) }, { provide: BROADCAST_ENGINE_OPTIONS, useValue: DEFAULT_ENGINE_OPTIONS }, { provide: BROADCAST_NOTICE, useExisting: BroadcastCountersService }],
  exports: [AudienceService, VariablesService, BroadcastEngineService],
})
export class BroadcastsModule {}
